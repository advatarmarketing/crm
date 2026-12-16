-- 0079 - Client sites, phase 2: proper CRM sync and visitor numbers
--
-- 1. client_leads: the client CRM's own stage name (e.g. "Viewing
--    booked") next to our standard status, and a few business fields
--    of its own (e.g. ring size, budget) in `extra`. Each site can also
--    say how to open a lead in its own CRM (build_sites.lead_link).
-- 2. site_events: what visitors do on a client's site, from the
--    cookieless tracker (/t.js): page views, time on page, scrolling,
--    clicks, goals, forms, pages not found and loading speed. Visitors
--    are counted with a code that changes every day, so nobody can be
--    followed from one day to the next. Kept 90 days.
-- 3. site_daily: each day's totals per site (by page, source, device,
--    country…), kept for good. Worked out from site_events.
-- 4. site_rate / tracker_salts: a per-site limit and the daily secret
--    behind the visitor code. Server only.
-- 5. Functions: track_hits() records a batch from the tracker,
--    site_rollup() / site_refresh() work out the daily totals,
--    site_upkeep() runs each morning, and portal_sites() now also gives
--    the client "visitors and leads this month" when that's switched on.
--
-- Who can see it: the CEO, and an operations manager on that client.
-- Safe to run twice. Needs 0078.

-- =================================================================
-- 1. CRM sync fields
-- =================================================================

alter table public.client_leads add column if not exists stage text;
alter table public.client_leads add column if not exists extra jsonb;
alter table public.client_leads drop constraint if exists client_leads_stage_check;
alter table public.client_leads add constraint client_leads_stage_check check (stage is null or char_length(stage) <= 100);
alter table public.client_leads drop constraint if exists client_leads_extra_check;
alter table public.client_leads add constraint client_leads_extra_check check (extra is null or (jsonb_typeof(extra) = 'object' and octet_length(extra::text) <= 4096));

alter table public.client_lead_events add column if not exists stage text;

alter table public.build_sites add column if not exists lead_link text;
alter table public.build_sites drop constraint if exists build_sites_lead_link_check;
alter table public.build_sites add constraint build_sites_lead_link_check check (lead_link is null or char_length(lead_link) <= 300);

-- =================================================================
-- 2. Visitor events (90 days)
-- =================================================================

create table if not exists public.site_events (
  id            bigserial primary key,
  site_id       uuid not null references public.build_sites(id) on delete cascade,
  at            timestamptz not null default now(),
  -- A code for the visitor that changes every day (not reversible).
  visitor       text not null check (char_length(visitor) <= 32),
  kind          text not null check (kind in ('pageview', 'engage', 'scroll', 'click', 'goal', 'form_start', 'form_submit', 'vital', 'notfound')),
  path          text check (path is null or char_length(path) <= 300),
  ref_host      text check (ref_host is null or char_length(ref_host) <= 255),
  source        text check (source is null or char_length(source) <= 40),
  utm_source    text check (utm_source is null or char_length(utm_source) <= 100),
  utm_medium    text check (utm_medium is null or char_length(utm_medium) <= 100),
  utm_campaign  text check (utm_campaign is null or char_length(utm_campaign) <= 100),
  device        text check (device is null or char_length(device) <= 20),
  browser       text check (browser is null or char_length(browser) <= 30),
  country       text check (country is null or char_length(country) <= 2),
  label         text check (label is null or char_length(label) <= 120),
  value         numeric
);

create index if not exists site_events_site_at on public.site_events (site_id, at);

-- =================================================================
-- 3. Daily totals (kept)
-- =================================================================
-- dim / key:
--   total ''         visitors, sessions, pageviews, bounces, engaged_ms, conversions
--   page <path>      pageviews, visitors, engaged_ms, extra = views read to 75%
--   entry <path>     sessions that started there, bounces
--   exit <path>      sessions that ended there
--   source <channel> sessions, visitors, pageviews, bounces, conversions
--   campaign <utm>   sessions, conversions
--   ref <host>       sessions
--   device / browser / country <name>   sessions, visitors
--   goal / click <label>   events
--   form <label>     events = sent, extra = started
--   notfound <path>  events
--   vital LCP|INP|CLS  extra = 75th percentile, events = samples

create table if not exists public.site_daily (
  site_id      uuid not null references public.build_sites(id) on delete cascade,
  day          date not null,
  dim          text not null,
  key          text not null default '',
  visitors     integer not null default 0,
  sessions     integer not null default 0,
  pageviews    integer not null default 0,
  bounces      integer not null default 0,
  engaged_ms   bigint not null default 0,
  conversions  integer not null default 0,
  events       integer not null default 0,
  extra        numeric,
  primary key (site_id, day, dim, key)
);

-- =================================================================
-- 4. Limits and the daily secret (server only)
-- =================================================================

create table if not exists public.site_rate (
  site_id  uuid not null references public.build_sites(id) on delete cascade,
  minute   timestamptz not null,
  n        integer not null default 0,
  primary key (site_id, minute)
);

create table if not exists public.tracker_salts (
  day   date primary key,
  salt  text not null
);

-- =================================================================
-- 5. Functions
-- =================================================================

-- Records a batch of tracker events for a site (called by the server
-- with everything already cleaned). Returns how many were kept: 0 for an
-- unknown site, -1 for a page on another site's address, -2 over the limit.
create or replace function public.track_hits(p_public_id text, p_host text, p_check_host boolean, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site uuid;
  v_live text;
  v_domain text;
  v_seen timestamptz;
  v_n integer;
  v_host text := lower(split_part(coalesce(p_host, ''), ':', 1));
  v_live_host text;
  v_count integer := jsonb_array_length(coalesce(p_rows, '[]'::jsonb));
begin
  if v_count = 0 or v_count > 25 then return 0; end if;
  select id, live_url, custom_domain, tracker_seen_at into v_site, v_live, v_domain, v_seen
  from public.build_sites where public_id = p_public_id;
  if v_site is null then return 0; end if;

  if p_check_host and v_live is not null then
    v_live_host := lower(split_part(regexp_replace(v_live, '^https?://([^/]+).*$', '\1'), ':', 1));
    if not (
      v_host = v_live_host or v_host = 'www.' || v_live_host or 'www.' || v_host = v_live_host
      or (v_domain is not null and (v_host = lower(v_domain) or v_host = 'www.' || lower(v_domain) or 'www.' || v_host = lower(v_domain)))
      or v_host like '%.vercel.app'
    ) then
      return -1;
    end if;
  end if;

  insert into public.site_rate (site_id, minute, n) values (v_site, date_trunc('minute', now()), v_count)
  on conflict (site_id, minute) do update set n = public.site_rate.n + excluded.n
  returning n into v_n;
  if v_n > 3000 then return -2; end if;

  -- Events in one batch are spaced a millisecond apart so they keep their order.
  insert into public.site_events (site_id, at, visitor, kind, path, ref_host, source, utm_source, utm_medium, utm_campaign, device, browser, country, label, value)
  select v_site,
         now() + (ord - 1) * interval '1 millisecond',
         left(r->>'visitor', 32),
         r->>'kind',
         left(r->>'path', 300),
         left(r->>'ref_host', 255),
         left(r->>'source', 40),
         left(r->>'utm_source', 100),
         left(r->>'utm_medium', 100),
         left(r->>'utm_campaign', 100),
         left(r->>'device', 20),
         left(r->>'browser', 30),
         left(r->>'country', 2),
         left(r->>'label', 120),
         case when (r->>'value') ~ '^-?[0-9]+(\.[0-9]+)?$' then (r->>'value')::numeric end
  from jsonb_array_elements(p_rows) with ordinality as x(r, ord)
  where r->>'kind' in ('pageview', 'engage', 'scroll', 'click', 'goal', 'form_start', 'form_submit', 'vital', 'notfound')
    and coalesce(r->>'visitor', '') <> '';
  get diagnostics v_n = row_count;

  if v_seen is null or v_seen < now() - interval '1 minute' then
    update public.build_sites set tracker_seen_at = now(), tracker_host = left(nullif(p_host, ''), 255) where id = v_site;
  end if;
  return v_n;
end;
$$;

-- Works out one site's totals for one day (UK days).
create or replace function public.site_rollup(p_site uuid, p_day date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from timestamptz := (p_day::timestamp at time zone 'Europe/London');
  v_to timestamptz := ((p_day + 1)::timestamp at time zone 'Europe/London');
begin
  delete from public.site_daily where site_id = p_site and day = p_day;

  insert into public.site_daily (site_id, day, dim, key, visitors, sessions, pageviews, bounces, engaged_ms, conversions, events, extra)
  with ev as (
    select * from public.site_events where site_id = p_site and at >= v_from and at < v_to
  ),
  pv as (
    select id, visitor, at, path, source, utm_campaign, ref_host, device, browser, country,
           case when lag(at) over w is null or at - lag(at) over w > interval '30 minutes' then 1 else 0 end as starts
    from ev where kind = 'pageview'
    window w as (partition by visitor order by at, id)
  ),
  pv2 as (
    select *, sum(starts) over (partition by visitor order by at, id rows unbounded preceding) as sn from pv
  ),
  sess as (
    select visitor, sn, min(at) as start_at, max(at) as end_at, count(*) as pages,
           (array_agg(path order by at, id))[1] as entry,
           (array_agg(path order by at desc, id desc))[1] as exit_path,
           (array_agg(coalesce(source, 'Direct') order by at, id))[1] as source,
           (array_agg(utm_campaign order by at, id))[1] as campaign,
           (array_agg(ref_host order by at, id))[1] as ref_host,
           (array_agg(coalesce(device, 'Unknown') order by at, id))[1] as device,
           (array_agg(coalesce(browser, 'Other') order by at, id))[1] as browser,
           (array_agg(coalesce(country, '??') order by at, id))[1] as country
    from pv2 group by visitor, sn
  ),
  s2 as (
    select s.*,
           exists (select 1 from ev e where e.visitor = s.visitor and e.kind in ('goal', 'form_submit') and e.at >= s.start_at and e.at <= s.end_at + interval '30 minutes') as converted,
           (s.pages = 1 and not exists (select 1 from ev e where e.visitor = s.visitor and e.kind in ('click', 'goal', 'form_start', 'form_submit') and e.at >= s.start_at and e.at <= s.end_at + interval '30 minutes')) as bounced
    from sess s
  ),
  eng as (
    select coalesce(path, '/') as p, sum(least(greatest(value, 0), 1800000))::bigint as ms from ev where kind = 'engage' group by 1
  ),
  rd as (
    select coalesce(path, '/') as p, count(*) as n from ev where kind = 'scroll' and value = 75 group by 1
  ),
  pg as (
    select coalesce(path, '/') as p, count(distinct visitor) as visitors, count(*) as views from pv group by 1
  )
  select p_site, p_day, 'total', '',
         (select count(distinct visitor) from ev)::int,
         (select count(*) from s2)::int,
         (select count(*) from ev where kind = 'pageview')::int,
         (select count(*) from s2 where bounced)::int,
         coalesce((select sum(ms) from eng), 0)::bigint,
         (select count(*) from s2 where converted)::int,
         0, null
  where exists (select 1 from ev)
  union all
  select p_site, p_day, 'page', left(pg.p, 300), pg.visitors::int, 0, pg.views::int, 0,
         coalesce(eng.ms, 0)::bigint, 0, 0, coalesce(rd.n, 0)
  from pg left join eng on eng.p = pg.p left join rd on rd.p = pg.p
  union all
  select p_site, p_day, 'entry', left(coalesce(entry, '/'), 300), 0, count(*)::int, 0, count(*) filter (where bounced)::int, 0, 0, 0, null from s2 group by coalesce(entry, '/')
  union all
  select p_site, p_day, 'exit', left(coalesce(exit_path, '/'), 300), 0, count(*)::int, 0, 0, 0, 0, 0, null from s2 group by coalesce(exit_path, '/')
  union all
  select p_site, p_day, 'source', source, count(distinct visitor)::int, count(*)::int, sum(pages)::int, count(*) filter (where bounced)::int, 0,
         count(*) filter (where converted)::int, 0, null
  from s2 group by source
  union all
  select p_site, p_day, 'campaign', campaign, 0, count(*)::int, 0, 0, 0, count(*) filter (where converted)::int, 0, null from s2 where campaign is not null group by campaign
  union all
  select p_site, p_day, 'ref', ref_host, 0, count(*)::int, 0, 0, 0, 0, 0, null from s2 where ref_host is not null group by ref_host
  union all
  select p_site, p_day, 'device', device, count(distinct visitor)::int, count(*)::int, 0, 0, 0, count(*) filter (where converted)::int, 0, null from s2 group by device
  union all
  select p_site, p_day, 'browser', browser, count(distinct visitor)::int, count(*)::int, 0, 0, 0, 0, 0, null from s2 group by browser
  union all
  select p_site, p_day, 'country', country, count(distinct visitor)::int, count(*)::int, 0, 0, 0, 0, 0, null from s2 group by country
  union all
  select p_site, p_day, kind, left(coalesce(label, '(unnamed)'), 120), count(distinct visitor)::int, 0, 0, 0, 0, 0, count(*)::int, null
  from ev where kind in ('goal', 'click') group by kind, coalesce(label, '(unnamed)')
  union all
  select p_site, p_day, 'form', left(coalesce(label, '(form)'), 120), 0, 0, 0, 0, 0, 0,
         count(*) filter (where kind = 'form_submit')::int, count(*) filter (where kind = 'form_start')
  from ev where kind in ('form_start', 'form_submit') group by coalesce(label, '(form)')
  union all
  select p_site, p_day, 'notfound', left(coalesce(path, '/'), 300), 0, 0, 0, 0, 0, 0, count(*)::int, null from ev where kind = 'notfound' group by coalesce(path, '/')
  union all
  select p_site, p_day, 'vital', label, 0, 0, 0, 0, 0, 0, count(*)::int, percentile_cont(0.75) within group (order by value)::numeric
  from ev where kind = 'vital' and label in ('LCP', 'INP', 'CLS') and value is not null group by label;
end;
$$;

-- Brings a site's totals up to date for a range of UK days: today and
-- yesterday always, older days only when they've never been worked out.
create or replace function public.site_refresh(p_site uuid, p_from date, p_to date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d date;
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  if p_to - p_from > 400 then p_from := p_to - 400; end if;
  for d in select generate_series(greatest(p_from, v_today - 90), least(p_to, v_today), interval '1 day')::date loop
    if d >= v_today - 1
       or (not exists (select 1 from public.site_daily where site_id = p_site and day = d and dim = 'total')
           and exists (select 1 from public.site_events where site_id = p_site
                       and at >= (d::timestamp at time zone 'Europe/London') and at < ((d + 1)::timestamp at time zone 'Europe/London'))) then
      perform public.site_rollup(p_site, d);
    end if;
  end loop;
end;
$$;

-- Each morning: finish yesterday for every site, and tidy up.
create or replace function public.site_upkeep()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n integer := 0;
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  for r in select distinct site_id from public.site_events where at >= now() - interval '3 days' loop
    perform public.site_refresh(r.site_id, v_today - 2, v_today);
    n := n + 1;
  end loop;
  delete from public.site_events where at < now() - interval '90 days';
  delete from public.site_rate where minute < now() - interval '1 hour';
  delete from public.tracker_salts where day < v_today - 1;
  return n;
end;
$$;

-- The client's own live sites for their portal, now with this month's
-- visitors and leads when the CEO has switched that on for the site.
drop function if exists public.portal_sites();
create function public.portal_sites()
returns table (id uuid, role text, name text, url text, visitors_month integer, leads_month integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.role,
         p.name,
         case when s.custom_domain is not null and s.domain_verified then 'https://' || s.custom_domain else s.live_url end,
         case when s.portal_stats then
           (select coalesce(sum(d.visitors), 0)::int from public.site_daily d
            where d.site_id = s.id and d.dim = 'total'
              and d.day >= date_trunc('month', now() at time zone 'Europe/London')::date)
         end,
         case when s.portal_stats then
           (select count(*)::int from public.client_leads l
            where l.site_id = s.id and l.lead_at >= (date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London'))
         end
  from public.build_sites s
  join public.build_projects p on p.id = s.project_id
  where public.current_client_id() is not null
    and p.client_id = public.current_client_id()
    and p.status <> 'archived'
    and s.portal_button
    and s.live_url is not null
  order by s.role desc, p.name;
$$;

-- =================================================================
-- Access
-- =================================================================

alter table public.site_events enable row level security;
alter table public.site_daily enable row level security;
alter table public.site_rate enable row level security;
alter table public.tracker_salts enable row level security;

drop policy if exists "site_daily: management reads" on public.site_daily;
create policy "site_daily: management reads" on public.site_daily
  for select using (exists (
    select 1 from public.build_sites s join public.build_projects p on p.id = s.project_id
    where s.id = site_id and p.client_id is not null and public.can_manage_client(p.client_id)
  ));

-- No policies on site_events, site_rate or tracker_salts: only the server uses them.

revoke all on public.site_events, public.site_daily, public.site_rate, public.tracker_salts from anon;
revoke all on public.site_events, public.site_rate, public.tracker_salts from authenticated;
grant select on public.site_daily to authenticated;
grant all on public.site_events, public.site_daily, public.site_rate, public.tracker_salts to service_role;
grant usage on sequence public.site_events_id_seq to service_role;

revoke all on function public.track_hits(text, text, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.site_rollup(uuid, date) from public, anon, authenticated;
revoke all on function public.site_refresh(uuid, date, date) from public, anon, authenticated;
revoke all on function public.site_upkeep() from public, anon, authenticated;
grant execute on function public.track_hits(text, text, boolean, jsonb) to service_role;
grant execute on function public.site_rollup(uuid, date) to service_role;
grant execute on function public.site_refresh(uuid, date, date) to service_role;
grant execute on function public.site_upkeep() to service_role;

revoke all on function public.portal_sites() from public, anon;
grant execute on function public.portal_sites() to authenticated;
