-- 0082: Google search, the SEO score and site health (Phase 3).
--
-- For every client website the CRM now keeps:
--   * what Google Search shows for it (from Search Console): clicks,
--     impressions, click rate and average position per day, and the top
--     search terms, pages, countries and devices;
--   * a weekly SEO audit: Google's PageSpeed scores plus Advatar's own
--     check of up to 50 pages, turned into a score out of 100 and a list
--     of ways to raise it;
--   * a daily health check: is the site up, when its security
--     certificate and domain run out.
--
-- Only the server writes any of it. The CEO, and operations managers on
-- that client, can read it.

alter table public.build_sites add column if not exists gsc_property text;
alter table public.build_sites add column if not exists gsc_status text;
alter table public.build_sites add column if not exists gsc_checked_at timestamptz;
alter table public.build_sites add column if not exists gsc_backfilled_at timestamptz;
alter table public.build_sites add column if not exists gsc_synced_at timestamptz;
-- Sitemaps as Google sees them, and key pages' index status.
alter table public.build_sites add column if not exists gsc_extra jsonb;
alter table public.build_sites add column if not exists seo_next_at timestamptz;
alter table public.build_sites add column if not exists seo_ai boolean not null default false;
alter table public.build_sites add column if not exists health jsonb;
alter table public.build_sites add column if not exists health_checked_at timestamptz;
-- Which alerts have already gone to the CEO, so each goes once.
alter table public.build_sites add column if not exists seo_alerts jsonb not null default '{}'::jsonb;

alter table public.build_sites drop constraint if exists build_sites_gsc_status_check;
alter table public.build_sites add constraint build_sites_gsc_status_check
  check (gsc_status is null or gsc_status in ('ok', 'no_access', 'no_key', 'error'));

-- Google search numbers. dim 'total' is one row a day (kept 16 months);
-- 'query', 'page', 'country' and 'device' are the top rows a day (kept
-- about 100 days).
create table if not exists public.search_daily (
  site_id uuid not null references public.build_sites (id) on delete cascade,
  day date not null,
  dim text not null check (dim in ('total', 'query', 'page', 'country', 'device')),
  key text not null default '' check (char_length(key) <= 600),
  clicks integer not null default 0 check (clicks >= 0),
  impressions integer not null default 0 check (impressions >= 0),
  position numeric(8, 2),
  primary key (site_id, day, dim, key)
);
create index if not exists search_daily_dims on public.search_daily (site_id, dim, day);

-- One row per audit. checks: every check with its points; pages: what
-- was found on each page (so one page can be re-checked later).
create table if not exists public.seo_audits (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.build_sites (id) on delete cascade,
  ran_at timestamptz not null default now(),
  trigger text not null default 'schedule' check (trigger in ('schedule', 'manual', 'recheck')),
  score integer check (score is null or score between 0 and 100),
  parts jsonb not null default '[]'::jsonb,
  checks jsonb not null default '[]'::jsonb,
  psi jsonb,
  facts jsonb,
  pages_crawled integer not null default 0,
  error text,
  ai_summary jsonb,
  ai_at timestamptz
);
create index if not exists seo_audits_site on public.seo_audits (site_id, ran_at desc);

alter table public.search_daily enable row level security;
alter table public.seo_audits enable row level security;

-- May the person asking manage this website's client? (The CEO, or an
-- operations manager on that client.) Websites themselves are CEO-only,
-- so this looks them up with the definer's rights.
create or replace function public.can_manage_site(target_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_manage_client(p.client_id)
    from public.build_sites s join public.build_projects p on p.id = s.project_id
    where s.id = target_site_id and p.client_id is not null
  ), false);
$$;
revoke all on function public.can_manage_site(uuid) from public, anon;
grant execute on function public.can_manage_site(uuid) to authenticated, service_role;

drop policy if exists "search_daily: management reads" on public.search_daily;
create policy "search_daily: management reads" on public.search_daily
  for select using (public.can_manage_site(site_id));

drop policy if exists "seo_audits: management reads" on public.seo_audits;
create policy "seo_audits: management reads" on public.seo_audits
  for select using (public.can_manage_site(site_id));

-- The same fix for the Website tab's visitor numbers (0079): operations
-- managers on the client couldn't see them.
do $$
begin
  if to_regclass('public.site_daily') is not null then
    drop policy if exists "site_daily: management reads" on public.site_daily;
    create policy "site_daily: management reads" on public.site_daily
      for select using (public.can_manage_site(site_id));
  end if;
end $$;

-- The top search terms (or pages, countries, devices) over a period,
-- added up. Runs with the reader's own access, so the rules above apply.
create or replace function public.search_top(p_site uuid, p_dim text, p_from date, p_to date, p_limit integer default 50)
returns table (key text, clicks bigint, impressions bigint, avg_position numeric)
language sql stable security invoker set search_path = public
as $$
  select d.key, sum(d.clicks)::bigint, sum(d.impressions)::bigint,
         case when sum(d.impressions) > 0 then round(sum(coalesce(d.position, 0) * d.impressions) / sum(d.impressions), 2) end
  from public.search_daily d
  where d.site_id = p_site and d.dim = p_dim and d.day between p_from and p_to
  group by d.key
  order by sum(d.clicks) desc, sum(d.impressions) desc, d.key
  limit least(greatest(coalesce(p_limit, 50), 1), 2000)
$$;
revoke all on function public.search_top(uuid, text, date, date, integer) from public, anon;
grant execute on function public.search_top(uuid, text, date, date, integer) to authenticated, service_role;

-- No insert, update or delete policies: only the server writes.
revoke all on public.search_daily, public.seo_audits from anon;
grant select on public.search_daily, public.seo_audits to authenticated;
