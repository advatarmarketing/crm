-- 0088: The System. One fixed list of stages every client goes through,
-- with a checklist for each stage.
--
-- NOTHING IS DELETED OR OVERWRITTEN BY THIS FILE, and it is safe to run
-- twice. The tables start EMPTY on purpose: this repository is public,
-- so the wording of the stages and steps is loaded separately.
--
-- system_settings     working hours, and when the System was switched on
-- system_stages       the stages (the CEO edits the words)
-- system_steps        the steps inside each stage (same)
-- client_systems      where each client is, who looks after them, what they bought
-- client_stage_runs   each time a client goes through a stage (monthly and
--                     weekly stages get a fresh one, and the old one is kept)
-- client_steps        the ticks
--
-- Clients never see any of it. The team sees only clients they are on, and
-- videographers see nothing from before the client signed. Ticking,
-- skipping and finishing go through the functions below, so a stage cannot
-- be finished with a "must" step open whatever the screen does.
--
-- It also stops the old 7-item Onboarding list being made for new clients.
-- The lists clients already have are kept.

create table if not exists public.system_settings (
  id boolean primary key default true check (id),
  day_start time not null default '09:00',
  day_end time not null default '18:00',
  days smallint[] not null default '{1,2,3,4,5}',
  started_at timestamptz not null default now(),
  constraint system_settings_hours check (day_end > day_start),
  constraint system_settings_days check (days <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(days) > 0)
);
insert into public.system_settings (id) values (true) on conflict do nothing;

create table if not exists public.system_stages (
  id smallint primary key check (id between 1 and 30),
  name text not null check (char_length(name) between 1 and 120),
  goal text check (char_length(goal) <= 600),
  done_when text check (char_length(done_when) <= 600),
  always text check (char_length(always) <= 1500),
  repeats text check (repeats in ('month', 'week')),
  opens_days smallint not null default 0 check (opens_days between 0 and 60),
  at_month_end boolean not null default false
);

create table if not exists public.system_steps (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  stage_id smallint not null references public.system_stages (id),
  position integer not null default 0,
  text text not null check (char_length(text) between 1 and 600),
  how text check (char_length(how) <= 4000),
  owner text not null default 'lead' check (owner in ('lead', 'videographer', 'ceo')),
  must boolean not null default false,
  due text check (due ~ '^(start|signed|call|meeting|shoot|end|week)[+-][0-9]{1,3}[hdw]$'),
  needs text[] not null default '{}',
  came text[] not null default '{}',
  auto_key text,
  link text check (link is null or (link like '/app/%' and char_length(link) <= 300)),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists system_steps_stage on public.system_steps (stage_id, position);

comment on column public.system_steps.due is 'When it is due: what it counts from, how many, and h (working hours), d (days) or w (working days). For example start+1h, shoot-3d, end+2w, week+5d (Friday).';

create table if not exists public.client_systems (
  client_id uuid primary key references public.clients (id) on delete cascade,
  stage_id smallint not null references public.system_stages (id),
  signed_on date,
  live_on date,
  joined_at timestamptz not null default now(),
  how_came text check (how_came in ('form', 'dm', 'referred', 'outreach', 'met', 'existing')),
  referred_by text check (char_length(referred_by) <= 200),
  services text[] not null default '{}',
  services_set boolean not null default false,
  lead_id uuid references public.profiles (id) on delete set null,
  videographer_id uuid references public.profiles (id) on delete set null,
  ended text check (ended in ('lost', 'left')),
  ended_reason text check (char_length(ended_reason) <= 1000),
  ended_at timestamptz,
  refreshed_at timestamptz,
  constraint client_systems_services check (services <@ array['filming', 'posting', 'approvals', 'ads', 'web', 'sales', 'partner'])
);

create table if not exists public.client_stage_runs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  stage_id smallint not null references public.system_stages (id),
  cycle text not null default '',
  label text,
  period_start date,
  period_end date,
  starts_at timestamptz not null default now(),
  state text not null default 'open' check (state in ('open', 'done', 'closed', 'before')),
  finished_at timestamptz,
  finished_by uuid references public.profiles (id) on delete set null,
  note text,
  unique (client_id, stage_id, cycle)
);
create index if not exists client_stage_runs_open on public.client_stage_runs (client_id) where state = 'open';

create table if not exists public.client_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.client_stage_runs (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  stage_id smallint not null,
  step_id uuid not null references public.system_steps (id),
  due_at timestamptz,
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  auto_why text,
  skipped_at timestamptz,
  skipped_by uuid references public.profiles (id) on delete set null,
  skip_reason text check (char_length(skip_reason) <= 500),
  unique (run_id, step_id)
);
create index if not exists client_steps_client on public.client_steps (client_id);
create index if not exists client_steps_due on public.client_steps (due_at) where done_at is null and skipped_at is null;

-- ---------------------------------------------------------------- who sees what

create or replace function public.is_team()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role() in ('ceo', 'operations_manager', 'staff', 'videographer'), false);
$$;

create or replace function public.system_sees(p_client uuid, p_stage integer)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.can_see_client(p_client) and (public.current_role() <> 'videographer' or p_stage >= 5), false);
$$;

alter table public.system_settings enable row level security;
alter table public.system_stages enable row level security;
alter table public.system_steps enable row level security;
alter table public.client_systems enable row level security;
alter table public.client_stage_runs enable row level security;
alter table public.client_steps enable row level security;

drop policy if exists "system_settings: team reads" on public.system_settings;
create policy "system_settings: team reads" on public.system_settings for select using (public.is_team());
drop policy if exists "system_settings: ceo changes" on public.system_settings;
create policy "system_settings: ceo changes" on public.system_settings for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "system_stages: team reads" on public.system_stages;
create policy "system_stages: team reads" on public.system_stages for select using (public.is_team());
drop policy if exists "system_stages: ceo changes" on public.system_stages;
create policy "system_stages: ceo changes" on public.system_stages for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "system_steps: team reads" on public.system_steps;
create policy "system_steps: team reads" on public.system_steps for select using (public.is_team());
drop policy if exists "system_steps: ceo adds" on public.system_steps;
create policy "system_steps: ceo adds" on public.system_steps for insert with check (public.is_ceo_role());
drop policy if exists "system_steps: ceo changes" on public.system_steps;
create policy "system_steps: ceo changes" on public.system_steps for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "client_systems: team on the client reads" on public.client_systems;
create policy "client_systems: team on the client reads" on public.client_systems for select using (public.system_sees(client_id, stage_id));
drop policy if exists "client_stage_runs: team on the client reads" on public.client_stage_runs;
create policy "client_stage_runs: team on the client reads" on public.client_stage_runs for select using (public.system_sees(client_id, stage_id));
drop policy if exists "client_steps: team on the client reads" on public.client_steps;
create policy "client_steps: team on the client reads" on public.client_steps for select using (public.system_sees(client_id, stage_id));

revoke all on public.system_settings, public.system_stages, public.system_steps, public.client_systems, public.client_stage_runs, public.client_steps from anon, authenticated;
grant select on public.system_settings, public.system_stages, public.system_steps, public.client_systems, public.client_stage_runs, public.client_steps to authenticated;
grant update on public.system_settings, public.system_stages to authenticated;
grant insert, update on public.system_steps to authenticated;
grant all on public.system_settings, public.system_stages, public.system_steps, public.client_systems, public.client_stage_runs, public.client_steps to service_role;

-- ---------------------------------------------------------------- when things are due

create or replace function public.system_workday(p_day date, p_forward boolean)
returns date language plpgsql stable security definer set search_path = public as $$
declare d date := p_day; w smallint[]; i integer := 0;
begin
  select days into w from system_settings limit 1;
  while w is not null and not (extract(isodow from d)::smallint = any (w)) and i < 7 loop
    d := d + case when p_forward then 1 else -1 end;
    i := i + 1;
  end loop;
  return d;
end $$;

create or replace function public.system_day_end(p_day date)
returns timestamptz language sql stable security definer set search_path = public as $$
  select (p_day + coalesce((select day_end from system_settings limit 1), '18:00'::time)) at time zone 'Europe/London';
$$;

create or replace function public.system_add_hours(p_from timestamptz, p_hours numeric)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare s record; t timestamp; left_h numeric := p_hours; room numeric; i integer := 0;
begin
  select day_start, day_end, days into s from system_settings limit 1;
  if not found or p_hours < 0 then return p_from + p_hours * interval '1 hour'; end if;
  t := p_from at time zone 'Europe/London';
  while i < 500 loop
    i := i + 1;
    if not (extract(isodow from t)::smallint = any (s.days)) or t::time >= s.day_end then
      t := (t::date + 1) + s.day_start;
      continue;
    end if;
    if t::time < s.day_start then t := t::date + s.day_start; end if;
    room := extract(epoch from ((t::date + s.day_end) - t)) / 3600;
    if left_h <= room then return (t + left_h * interval '1 hour') at time zone 'Europe/London'; end if;
    left_h := left_h - room;
    t := (t::date + 1) + s.day_start;
  end loop;
  return p_from + p_hours * interval '1 hour';
end $$;

create or replace function public.system_event(p_client uuid, p_kind text, p_from timestamptz, p_to timestamptz)
returns timestamptz language sql stable security definer set search_path = public as $$
  select min(e.starts_at) from schedule_events e join event_categories k on k.id = e.category_id
  where e.client_id = p_client and e.starts_at >= p_from and (p_to is null or e.starts_at < p_to)
    and case p_kind when 'shoot' then k.name ilike '%shoot%' when 'call' then k.name ilike 'call%' else k.name ilike 'meeting%' end;
$$;

create or replace function public.system_due(p_due text, r public.client_stage_runs, cs public.client_systems)
returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare m text[]; n integer; base timestamptz; d date; i integer; today_end timestamptz;
begin
  if p_due is null then return null; end if;
  m := regexp_match(p_due, '^([a-z]+)([+-][0-9]+)([hdw])$');
  if m is null then return null; end if;
  n := m[2]::integer;
  base := case m[1]
    when 'start' then r.starts_at
    when 'signed' then cs.signed_on::timestamp at time zone 'Europe/London'
    when 'end' then r.period_end::timestamp at time zone 'Europe/London'
    when 'week' then r.period_start::timestamp at time zone 'Europe/London'
    when 'shoot' then system_event(r.client_id, 'shoot', least(r.starts_at, coalesce(r.period_start::timestamptz, r.starts_at)), (r.period_end + 1)::timestamptz)
    else system_event(r.client_id, m[1], r.starts_at, null)
  end;
  if base is null then return null; end if;
  if m[3] = 'h' then
    base := system_add_hours(base, n);
  else
    d := (base at time zone 'Europe/London')::date;
    if m[1] = 'week' then
      d := d + greatest(n, 1) - 1;
    elsif m[3] = 'w' then
      for i in 1..abs(n) loop
        d := system_workday(d + sign(n)::integer, n > 0);
      end loop;
    else
      d := system_workday(d + n, n >= 0);
    end if;
    base := system_day_end(d);
  end if;
  -- A client who joined the System part-way is never late on day one.
  if base < cs.joined_at then
    today_end := system_day_end(system_workday((cs.joined_at at time zone 'Europe/London')::date + 3, true));
    return today_end;
  end if;
  return base;
end $$;

-- ---------------------------------------------------------------- a client's video months

create or replace function public.system_periods(p_client uuid, p_signed date)
returns table (cycle text, label text, starts date, ends date)
language plpgsql stable security definer set search_path = public as $$
declare v_last record; k integer; v_from date;
begin
  select c.number, c.ends_on into v_last from content_cycles c where c.client_id = p_client order by c.number desc limit 1;
  if found then
    return query select 'm' || c.number, 'Month ' || c.number, c.starts_on, c.ends_on from content_cycles c where c.client_id = p_client;
    -- The next one, before anybody has set it up. Same name, so it carries on once they do.
    v_from := v_last.ends_on + 1;
    return query select 'm' || (v_last.number + 1), 'Month ' || (v_last.number + 1), v_from, (v_from + interval '1 month')::date - 1;
    return;
  end if;
  v_from := coalesce(p_signed, current_date);
  k := greatest(0, (extract(year from age(current_date, v_from)) * 12 + extract(month from age(current_date, v_from)))::integer);
  return query
    select 'm' || (g + 1), 'Month ' || (g + 1), (v_from + g * interval '1 month')::date, (v_from + (g + 1) * interval '1 month')::date - 1
    from generate_series(greatest(k - 1, 0), k + 1) g;
end $$;

-- ---------------------------------------------------------------- what the CRM already knows

create or replace function public.system_auto(p_key text, r public.client_stage_runs, cs public.client_systems)
returns table (why text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare c record; n integer; k integer; t timestamptz; v_num integer;
begin
  select * into c from clients where id = r.client_id;

  if p_key = 'lead_saved' then
    if nullif(trim(c.contact_name), '') is not null and nullif(trim(c.contact_phone), '') is not null and cs.how_came is not null then
      return query select 'Their name, phone and how they came to us are filled in'::text, now();
    end if;
  elsif p_key = 'contacted' then
    if c.last_contacted_at is not null then
      return query select 'Marked as contacted'::text, c.last_contacted_at;
    end if;
  elsif p_key in ('call_booked', 'meeting_booked') then
    t := system_event(r.client_id, split_part(p_key, '_', 1), r.starts_at, null);
    if t is not null then
      return query select 'In the calendar for ' || to_char(t at time zone 'Europe/London', 'FMDD Mon, HH24:MI'), now();
    end if;
  elsif p_key = 'call_recorded' then
    select min(f.created_at) into t from fathom_calls f where f.client_id = r.client_id and f.created_at >= r.starts_at - interval '1 day';
    if t is not null then return query select 'The recording is on this client'::text, t; end if;
  elsif p_key in ('proposal_made', 'proposal_sent', 'accepted', 'paid') then
    select case p_key when 'proposal_made' then min(p.created_at) when 'proposal_sent' then min(p.sent_at) when 'accepted' then min(p.accepted_at) else min(p.paid_at) end
      into t from proposals p join proposal_deals d on d.id = p.deal_id
      where p.client_id = r.client_id or d.client_id = r.client_id or p.id = c.from_proposal_id;
    if t is not null then
      return query select case p_key when 'proposal_made' then 'A proposal has been made' when 'proposal_sent' then 'The proposal was sent' when 'accepted' then 'They accepted the proposal' else 'Their first payment is in' end, t;
    end if;
  elsif p_key = 'team_set' then
    if cs.lead_id is not null and cs.videographer_id is not null then
      return query select 'Both people are named at the top of this page'::text, now();
    end if;
  elsif p_key = 'package_set' then
    select min(p.created_at) into t from client_packages p where p.client_id = r.client_id;
    if t is not null then return query select 'Their package is set'::text, t; end if;
  elsif p_key in ('shoot_booked', 'next_shoot') then
    t := system_event(r.client_id, 'shoot', now(), null);
    if t is not null then
      return query select 'Shoot booked for ' || to_char(t at time zone 'Europe/London', 'FMDD Mon'), now();
    end if;
  elsif p_key = 'plan_published' then
    select max(p.updated_at) into t from planners p where p.client_id = r.client_id and p.status = 'published';
    if t is not null then return query select 'The content plan is published'::text, t; end if;
  elsif p_key in ('login_made', 'logged_in') then
    select count(*), min(u.last_sign_in_at) into n, t from profiles p join auth.users u on u.id = p.id where p.role = 'client' and p.client_id = r.client_id;
    if p_key = 'login_made' and n > 0 then return query select 'They have a login'::text, now(); end if;
    if p_key = 'logged_in' and t is not null then return query select 'They have logged in'::text, t; end if;
  elsif p_key in ('videos_in', 'videos_checked', 'videos_thumbs', 'videos_posted') and r.period_start is not null then
    v_num := nullif(regexp_replace(r.cycle, '\D', '', 'g'), '')::integer;
    select count(*), count(*) filter (where case p_key
        when 'videos_in' then v.submission_id is not null or v.posted_at is not null
        when 'videos_checked' then s.visibility = 'team_and_client' or s.status = 'approved' or v.posted_at is not null
        when 'videos_thumbs' then v.thumbnail_path is not null
        else v.posted_at is not null and exists (select 1 from video_posts vp where vp.video_id = v.id) end)
      into n, k
      from content_videos v
      left join content_cycles cy on cy.id = v.cycle_id
      left join submissions s on s.id = v.submission_id
      where v.client_id = r.client_id
        and case when cy.id is not null then cy.number = v_num else v.publish_on between r.period_start and r.period_end end;
    if n > 0 and n = k then
      return query select case p_key when 'videos_in' then 'All ' || n || ' videos have a cut uploaded' when 'videos_checked' then 'All ' || n || ' videos were checked and shared' when 'videos_thumbs' then 'All ' || n || ' videos have a thumbnail' else 'All ' || n || ' videos are posted, with their links' end, now();
    end if;
  elsif p_key in ('report_made', 'report_sent') and r.period_end is not null then
    select min(case when p_key = 'report_made' then p.created_at else p.sent_at end) into t
      from performance_reports p where p.client_id = r.client_id and p.created_at::date >= r.period_end - 3;
    if t is not null then return query select case p_key when 'report_made' then 'The report is made' else 'The report was sent' end, t; end if;
  elsif p_key = 'month_meeting' and r.period_end is not null then
    t := system_event(r.client_id, 'meeting', (r.period_end - 5)::timestamptz, now());
    if t is not null then return query select 'The meeting on ' || to_char(t at time zone 'Europe/London', 'FMDD Mon') || ' has happened', t; end if;
  elsif p_key like 'old:%' then
    select min(coalesce(i.done_at, i.created_at)) into t from client_checklist_items i where i.client_id = r.client_id and i.done and i.label = substr(p_key, 5);
    if t is not null then return query select 'Already ticked on the old Onboarding list'::text, t; end if;
  end if;
end $$;

-- ---------------------------------------------------------------- keeping one client up to date

create or replace function public.system_sync(p_client uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c record; cs client_systems; st record; p record; r client_stage_runs; s record; a record; k text;
  v_today date := (now() at time zone 'Europe/London')::date;
  v_mon date; v_flags text[]; v_services text[]; v_n integer; v_id uuid;
begin
  if not exists (select 1 from system_stages) then return; end if;
  perform pg_advisory_xact_lock(hashtext('system:' || p_client));
  select * into c from clients where id = p_client;
  if not found or c.internal_kind is not null then return; end if;

  select * into cs from client_systems where client_id = p_client;
  if not found then
    -- Only people added since the System was switched on start by themselves.
    if c.created_at < (select started_at from system_settings limit 1) then return; end if;
    insert into client_systems (client_id, stage_id, joined_at, how_came)
    values (p_client, case c.stage when 'active' then 5 when 'proposal' then 3 else 1 end, c.created_at,
      case when c.lead_source ilike 'website%' or c.lead_source ilike '%form%' then 'form'
           when c.lead_source ilike '%instagram%' or c.lead_source ilike '%tiktok%' or c.lead_source ilike '%dm%' then 'dm'
           when c.lead_source ilike '%refer%' then 'referred'
           when c.lead_source ilike '%outreach%' or c.lead_source ilike '%cold%' then 'outreach'
           when c.lead_source ilike '%met%' or c.lead_source ilike '%person%' then 'met' end)
    on conflict do nothing;
    select * into cs from client_systems where client_id = p_client;
  end if;
  if cs.ended is not null then
    update client_systems set refreshed_at = now() where client_id = p_client;
    return;
  end if;

  -- They paid, or were made a client by hand: on to the first client stage.
  if c.stage = 'active' and cs.stage_id < 5 then
    update client_stage_runs cr set
      state = case when exists (select 1 from client_steps x join system_steps y on y.id = x.step_id where x.run_id = cr.id and y.must and x.done_at is null and x.skipped_at is null) then 'closed' else 'done' end,
      finished_at = now(), note = 'They became a client'
      where cr.client_id = p_client and cr.stage_id < 5 and cr.state = 'open';
    update client_systems set stage_id = 5 where client_id = p_client;
  end if;
  if cs.signed_on is null and c.stage = 'active' then
    update client_systems set signed_on = coalesce((select min(q.paid_at)::date from proposals q where q.client_id = p_client or q.id = c.from_proposal_id), v_today) where client_id = p_client;
  end if;

  -- Named people must be on the client's team. If there's only one it can be, use them.
  update client_systems x set
    lead_id = coalesce(
      (select q.id from profiles q where q.id = x.lead_id and (q.role = 'ceo' or exists (select 1 from client_staff f where f.client_id = p_client and f.staff_id = q.id))),
      (select min(q.id::text)::uuid from client_staff f join profiles q on q.id = f.staff_id where f.client_id = p_client and q.role = 'staff' having count(*) = 1)),
    videographer_id = coalesce(
      (select q.id from profiles q where q.id = x.videographer_id and (q.role = 'ceo' or exists (select 1 from client_staff f where f.client_id = p_client and f.staff_id = q.id))),
      (select min(q.id::text)::uuid from client_staff f join profiles q on q.id = f.staff_id where f.client_id = p_client and q.role = 'videographer' having count(*) = 1))
    where x.client_id = p_client;

  if not cs.services_set then
    v_services := array['filming', 'posting'];
    if exists (select 1 from client_packages q where q.client_id = p_client and q.revisions <> 'none') then v_services := v_services || 'approvals'::text; end if;
    if exists (select 1 from build_projects q where q.client_id = p_client) then v_services := v_services || 'web'::text; end if;
    update client_systems set services = v_services where client_id = p_client;
  end if;
  select * into cs from client_systems where client_id = p_client;

  -- Open what should be open.
  if cs.stage_id <= 6 then
    insert into client_stage_runs (client_id, stage_id, starts_at) values (p_client, cs.stage_id, case when cs.stage_id = 1 then cs.joined_at else now() end) on conflict do nothing;
  else
    if cs.live_on is null then
      update client_systems set live_on = v_today where client_id = p_client returning * into cs;
    end if;
    -- Back from being moved by hand: carry on with the same checklists.
    update client_stage_runs set state = 'open', finished_at = null, note = null where client_id = p_client and stage_id >= 7 and state = 'closed' and note = 'Moved by hand';
    -- Somebody changed the dates of a video month.
    update client_stage_runs cr set period_start = q.starts, period_end = q.ends, label = q.label from system_periods(p_client, cs.signed_on) q
      where cr.client_id = p_client and cr.stage_id >= 7 and cr.state = 'open' and cr.cycle = q.cycle and (cr.period_start, cr.period_end) is distinct from (q.starts, q.ends);
    v_mon := v_today - (extract(isodow from v_today)::integer - 1);
    for st in select * from system_stages where id >= 7 order by id loop
      if st.repeats = 'week' then
        -- Joined after Tuesday? Their first weekly checklist is next week's.
        continue when (cs.joined_at at time zone 'Europe/London')::date > v_mon + 1 and not exists (select 1 from client_stage_runs q where q.client_id = p_client and q.stage_id = st.id and q.state <> 'before');
        insert into client_stage_runs (client_id, stage_id, cycle, label, period_start, period_end, starts_at)
        values (p_client, st.id, to_char(v_mon, 'IYYY"-W"IW'), 'Week of ' || to_char(v_mon, 'FMDD Mon'), v_mon, v_mon + 6, greatest(v_mon::timestamptz, cs.joined_at)) on conflict do nothing;
      elsif st.repeats = 'month' then
        for p in select * from system_periods(p_client, cs.signed_on) loop
          if (st.at_month_end and v_today >= p.ends and v_today <= p.ends + 25 and p.ends >= cs.live_on)
             or (not st.at_month_end and v_today >= p.starts - st.opens_days and v_today <= p.ends) then
            insert into client_stage_runs (client_id, stage_id, cycle, label, period_start, period_end, starts_at)
            values (p_client, st.id, p.cycle, p.label, p.starts, p.ends, now())
            on conflict do nothing;
          end if;
        end loop;
      else
        insert into client_stage_runs (client_id, stage_id, starts_at) values (p_client, st.id, now()) on conflict do nothing;
      end if;
    end loop;
    -- Close the ones whose time is over. What wasn't done stays on record.
    update client_stage_runs cr set state = 'closed', finished_at = now(), note = 'Time ran out'
      from system_stages g where g.id = cr.stage_id and cr.client_id = p_client and cr.state = 'open' and cr.period_end is not null
        and v_today > cr.period_end + case when g.at_month_end then 25 else 0 end;
  end if;

  -- Put the right steps in, take out untouched ones that no longer apply, and tick what the CRM knows.
  for r in select * from client_stage_runs where client_id = p_client and state = 'open' loop
    v_flags := cs.services;
    if r.period_start is not null and cs.signed_on is not null then
      if cs.signed_on + 14 between r.period_start and r.period_end then v_flags := v_flags || 'day14'::text; end if;
      if cs.signed_on + 30 between r.period_start and r.period_end then v_flags := v_flags || 'day30'::text; end if;
    end if;
    insert into client_steps (run_id, client_id, stage_id, step_id)
      select r.id, p_client, r.stage_id, y.id from system_steps y
      where y.stage_id = r.stage_id and y.active and y.needs <@ v_flags and (cardinality(y.came) = 0 or coalesce(cs.how_came, '') = any (y.came))
      on conflict do nothing;
    delete from client_steps x using system_steps y
      where x.run_id = r.id and y.id = x.step_id and x.done_at is null and x.skipped_at is null
        and not (y.active and y.needs <@ v_flags and (cardinality(y.came) = 0 or coalesce(cs.how_came, '') = any (y.came)));
    for s in select x.id, x.due_at, y.due, y.auto_key from client_steps x join system_steps y on y.id = x.step_id where x.run_id = r.id and x.done_at is null and x.skipped_at is null loop
      v_id := null;
      if s.auto_key is not null then
        foreach k in array string_to_array(s.auto_key, '|') loop
          for a in select * from system_auto(k, r, cs) loop
            update client_steps set done_at = least(coalesce(a.at, now()), now()), auto_why = a.why, done_by = null where id = s.id returning id into v_id;
          end loop;
          exit when v_id is not null;
        end loop;
      end if;
      if v_id is null then
        update client_steps set due_at = system_due(s.due, r, cs) where id = s.id and due_at is distinct from system_due(s.due, r, cs);
      end if;
    end loop;
    -- Monthly and weekly stages finish themselves once everything is ticked.
    if r.stage_id >= 7 then
      select count(*) into v_n from client_steps where run_id = r.id and done_at is null and skipped_at is null;
      if v_n = 0 and exists (select 1 from client_steps where run_id = r.id) then
        update client_stage_runs set state = 'done', finished_at = now() where id = r.id;
      end if;
    end if;
  end loop;
  update client_systems set refreshed_at = now() where client_id = p_client;
end $$;

-- What the app calls. The first is one client, the second everyone this person can see.
create or replace function public.system_refresh(p_client uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_client(p_client) then raise exception 'You can''t open this client.'; end if;
  perform system_sync(p_client);
end $$;

create or replace function public.system_refresh_all()
returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  if not public.is_team() then raise exception 'Team only.'; end if;
  for x in select c.id from clients c left join client_systems s on s.client_id = c.id
    where public.can_see_client(c.id) and c.internal_kind is null and (s.refreshed_at is null or s.refreshed_at < now() - interval '2 minutes') and s.ended is null
    order by c.id
  loop
    perform system_sync(x.id);
  end loop;
end $$;

-- ---------------------------------------------------------------- what people press

create or replace function public.system_tick(p_step uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
declare x client_steps; v_owner text; v_state text; v_role text := public.current_role();
begin
  select * into x from client_steps where id = p_step for update;
  if not found or not public.system_sees(x.client_id, x.stage_id) then raise exception 'That step isn''t there any more.'; end if;
  select owner into v_owner from system_steps where id = x.step_id;
  select state into v_state from client_stage_runs where id = x.run_id;
  if v_state <> 'open' then raise exception 'This stage is finished, so its steps can''t change.'; end if;
  if v_owner = 'ceo' and v_role <> 'ceo' then raise exception 'Only the CEO can tick this one.'; end if;
  if v_role = 'videographer' and v_owner <> 'videographer' then raise exception 'This one is for the client lead.'; end if;
  if not p_done and x.auto_why is not null then raise exception 'The CRM ticked this itself: %.', x.auto_why; end if;
  update client_steps set done_at = case when p_done then coalesce(done_at, now()) end, done_by = case when p_done then coalesce(done_by, auth.uid()) end,
    skipped_at = null, skipped_by = null, skip_reason = null where id = p_step;
end $$;

create or replace function public.system_skip(p_step uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare x client_steps;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can skip a step.'; end if;
  select * into x from client_steps where id = p_step for update;
  if not found then raise exception 'That step isn''t there any more.'; end if;
  if (select state from client_stage_runs where id = x.run_id) <> 'open' then raise exception 'This stage is finished, so its steps can''t change.'; end if;
  if p_reason is null then
    update client_steps set skipped_at = null, skipped_by = null, skip_reason = null where id = p_step;
    return;
  end if;
  if char_length(trim(p_reason)) < 3 then raise exception 'Write why it''s being skipped.'; end if;
  update client_steps set skipped_at = now(), skipped_by = auth.uid(), skip_reason = left(trim(p_reason), 500), done_at = null, done_by = null, auto_why = null where id = p_step;
end $$;

create or replace function public.system_finish(p_run uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r client_stage_runs; n integer; v_name text;
begin
  select * into r from client_stage_runs where id = p_run for update;
  if not found or not public.system_sees(r.client_id, r.stage_id) then raise exception 'That stage isn''t there any more.'; end if;
  if public.current_role() = 'videographer' and r.stage_id not in (7, 8) then raise exception 'The client lead finishes this stage.'; end if;
  if r.state <> 'open' then raise exception 'This stage is already finished.'; end if;
  perform system_sync(r.client_id);
  select count(*) into n from client_steps x join system_steps y on y.id = x.step_id where x.run_id = p_run and y.must and x.done_at is null and x.skipped_at is null;
  if n > 0 then raise exception '% must-do step% still open.', n, case when n = 1 then ' is' else 's are' end; end if;
  update client_stage_runs set state = 'done', finished_at = now(), finished_by = auth.uid() where id = p_run;
  if r.stage_id <= 6 then
    update client_systems set stage_id = r.stage_id + 1 where client_id = r.client_id and stage_id = r.stage_id;
  end if;
  select name into v_name from system_stages where id = r.stage_id;
  insert into client_activity (client_id, kind, summary, actor_id) values (r.client_id, 'system_stage', 'Finished stage ' || r.stage_id || ': ' || v_name || coalesce(' (' || r.label || ')', ''), auth.uid());
  perform system_sync(r.client_id);
end $$;

-- Put a client at a stage by hand. 7 means "up and running": stages 7 to 12.
create or replace function public.system_set_stage(p_client uuid, p_stage integer, p_signed date default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager on this client can do that.'; end if;
  if p_stage not between 1 and 7 then raise exception 'Pick a stage from the list.'; end if;
  if exists (select 1 from clients where id = p_client and stage = 'active') and p_stage < 5 then raise exception 'They''re already a client, so start from stage 5 or later.'; end if;
  if p_signed > current_date then raise exception 'The date they signed can''t be in the future.'; end if;
  insert into client_systems (client_id, stage_id, signed_on) values (p_client, p_stage, p_signed)
    on conflict (client_id) do update set stage_id = excluded.stage_id, signed_on = coalesce(excluded.signed_on, client_systems.signed_on), joined_at = now(),
      live_on = case when excluded.stage_id < 7 then null else client_systems.live_on end, ended = null, ended_reason = null, ended_at = null;
  insert into client_stage_runs (client_id, stage_id, state) select p_client, g.id, 'before' from system_stages g where g.id < p_stage and g.id <= 6 on conflict do nothing;
  update client_stage_runs set state = 'closed', finished_at = now(), note = 'Moved by hand' where client_id = p_client and stage_id <= 6 and stage_id <> p_stage and state = 'open';
  update client_stage_runs set state = 'open', starts_at = now(), finished_at = null, finished_by = null, note = null where client_id = p_client and stage_id = p_stage and p_stage <= 6 and state <> 'open';
  if p_stage < 7 then
    update client_stage_runs set state = 'closed', finished_at = now(), note = 'Moved by hand' where client_id = p_client and stage_id >= 7 and state = 'open';
  end if;
  perform system_sync(p_client);
end $$;

create or replace function public.system_save_client(p_client uuid, p_how text, p_referred text, p_services text[], p_lead uuid, p_videographer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cs client_systems; x uuid;
begin
  if not public.can_see_client(p_client) or public.current_role() = 'videographer' then raise exception 'You can''t change this.'; end if;
  select * into cs from client_systems where client_id = p_client;
  if not found then raise exception 'Set their stage first.'; end if;
  if (p_lead is distinct from cs.lead_id or p_videographer is distinct from cs.videographer_id) and not public.can_manage_client(p_client) then
    raise exception 'Only the CEO or an operations manager can change who looks after them.';
  end if;
  foreach x in array array_remove(array[p_lead, p_videographer], null) loop
    if not exists (select 1 from profiles where id = x and role = 'ceo') and not exists (select 1 from client_staff where client_id = p_client and staff_id = x) then
      raise exception 'Add them to this client''s team first (Info tab, Assigned Team).';
    end if;
  end loop;
  update client_systems set how_came = nullif(p_how, ''), referred_by = nullif(left(trim(p_referred), 200), ''),
    services_set = services_set or not (coalesce(p_services, '{}') <@ services and services <@ coalesce(p_services, '{}')),
    services = coalesce(p_services, '{}'), lead_id = p_lead, videographer_id = p_videographer where client_id = p_client;
  perform system_sync(p_client);
end $$;

-- Lost before signing, or left after. Empty reason puts them back.
create or replace function public.system_end(p_client uuid, p_kind text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind is null then
    if not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager on this client can do that.'; end if;
    update client_systems set ended = null, ended_reason = null, ended_at = null, joined_at = now() where client_id = p_client;
    update client_stage_runs set state = 'open', finished_at = null, note = null where client_id = p_client and state = 'closed' and note in ('Lost', 'They left');
    perform system_sync(p_client);
    return;
  end if;
  if p_kind = 'left' and not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager on this client can do that.'; end if;
  if not public.can_see_client(p_client) or public.current_role() = 'videographer' then raise exception 'You can''t change this.'; end if;
  if p_kind not in ('lost', 'left') then raise exception 'Pick lost or left.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the real reason.'; end if;
  update client_systems set ended = p_kind, ended_reason = left(trim(p_reason), 1000), ended_at = now() where client_id = p_client;
  if not found then raise exception 'Set their stage first.'; end if;
  update client_stage_runs set state = 'closed', finished_at = now(), note = case p_kind when 'lost' then 'Lost' else 'They left' end where client_id = p_client and state = 'open';
end $$;

-- Loads the starting words. Fills what's missing and never changes what's there.
create or replace function public.system_load(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare g jsonb; s jsonb; i integer; a integer := 0; b integer := 0; n integer;
begin
  for g in select * from jsonb_array_elements(p) loop
    insert into system_stages (id, name, goal, done_when, always, repeats, opens_days, at_month_end)
      values ((g ->> 'id')::smallint, g ->> 'name', g ->> 'goal', g ->> 'done', g ->> 'always', g ->> 'repeats', coalesce((g ->> 'opens')::smallint, 0), coalesce((g ->> 'at_end')::boolean, false))
      on conflict do nothing;
    get diagnostics n = row_count;
    a := a + n;
    i := 0;
    for s in select * from jsonb_array_elements(g -> 'steps') loop
      i := i + 10;
      insert into system_steps (key, stage_id, position, text, how, owner, must, due, needs, came, auto_key, link)
        values (s ->> 'k', (g ->> 'id')::smallint, i, s ->> 't', s ->> 'how', coalesce(s ->> 'o', 'lead'), coalesce((s ->> 'm')::boolean, false), s ->> 'due',
          coalesce((select array_agg(z) from jsonb_array_elements_text(s -> 'needs') z), '{}'), coalesce((select array_agg(z) from jsonb_array_elements_text(s -> 'came') z), '{}'), s ->> 'auto', s ->> 'link')
        on conflict do nothing;
      get diagnostics n = row_count;
      b := b + n;
    end loop;
  end loop;
  return 'Added ' || a || ' stages and ' || b || ' steps. ' || (select count(*) from system_stages) || ' stages and ' || (select count(*) from system_steps) || ' steps in total.';
end $$;

-- Only what the app needs can be called by people. The rest are internal.
revoke all on function public.is_team(), public.system_sees(uuid, integer) from public, anon;
grant execute on function public.is_team(), public.system_sees(uuid, integer) to authenticated, service_role;
revoke all on function public.system_workday(date, boolean), public.system_day_end(date), public.system_add_hours(timestamptz, numeric),
  public.system_event(uuid, text, timestamptz, timestamptz), public.system_due(text, public.client_stage_runs, public.client_systems),
  public.system_periods(uuid, date), public.system_auto(text, public.client_stage_runs, public.client_systems), public.system_sync(uuid), public.system_load(jsonb)
  from public, anon, authenticated;
revoke all on function public.system_refresh(uuid), public.system_refresh_all(), public.system_tick(uuid, boolean), public.system_skip(uuid, text), public.system_finish(uuid),
  public.system_set_stage(uuid, integer, date), public.system_save_client(uuid, text, text, text[], uuid, uuid), public.system_end(uuid, text, text)
  from public, anon;
grant execute on function public.system_refresh(uuid), public.system_refresh_all(), public.system_tick(uuid, boolean), public.system_skip(uuid, text), public.system_finish(uuid),
  public.system_set_stage(uuid, integer, date), public.system_save_client(uuid, text, text, text[], uuid, uuid), public.system_end(uuid, text, text)
  to authenticated;

-- The old 7-item list is replaced by the steps above. Existing lists are kept.
drop trigger if exists create_onboarding_checklist on public.clients;
