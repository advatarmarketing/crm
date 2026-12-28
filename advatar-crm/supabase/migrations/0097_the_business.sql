-- 0097 - "The Business": the CEO's own page. The numbers, the one thing to fix, whether each client is worth it,
-- the decisions list, the CEO's week, the sizes and hiring. Safe to run twice. Nothing is deleted.
-- Run 0095 and 0096 first, then this, then the business words.

-- ---------------------------------------------------------------- words the CEO can change

create table if not exists public.business_words (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (char_length(key) <= 60),
  kind text not null check (kind in ('size', 'fix', 'hire')),
  position smallint not null default 0,
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 2000),
  meta jsonb not null default '{}'::jsonb check (pg_column_size(meta) <= 16000),
  updated_at timestamptz not null default now()
);

-- When each line about the next size last became true, checked once a day.
create table if not exists public.business_true (
  key text primary key check (char_length(key) <= 60),
  ok boolean not null default false,
  since date,
  checked_on date not null default current_date,
  by_hand boolean not null default false
);

-- ---------------------------------------------------------------- what only the CEO knows

create table if not exists public.business_costs (
  client_id uuid primary key references public.clients(id) on delete cascade,
  people numeric(10,2) check (people >= 0),
  tools numeric(10,2) check (tools >= 0),
  hours numeric(7,2) check (hours >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_spend (
  month date primary key check (extract(day from month) = 1),
  amount numeric(10,2) not null check (amount >= 0),
  note text check (char_length(note) <= 300),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_plans (
  quarter date primary key check (extract(day from quarter) = 1 and extract(month from quarter) in (1, 4, 7, 10)),
  goal text not null check (char_length(goal) between 1 and 300),
  things jsonb not null default '[]'::jsonb check (jsonb_typeof(things) = 'array' and jsonb_array_length(things) <= 3 and pg_column_size(things) <= 8000),
  stop text check (char_length(stop) <= 500),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_plan_checks (
  week date primary key check (extract(isodow from week) = 1),
  on_track boolean not null,
  note text check (char_length(note) <= 500),
  checked_at timestamptz not null default now()
);

create table if not exists public.ceo_time (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  hours numeric(4,2) not null check (hours > 0 and hours <= 24),
  what text not null check (char_length(what) between 1 and 200),
  only_me boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists ceo_time_day on public.ceo_time (day);

-- Did they turn up? Only for calls the CRM can't tell by itself.
create table if not exists public.call_shows (
  event_id uuid primary key references public.schedule_events(id) on delete cascade,
  came boolean not null,
  marked_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- real hours, from the people who do the work

create table if not exists public.work_hours (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null check (kind in ('filming', 'editing', 'other')),
  submission_id uuid references public.submissions(id) on delete cascade,
  event_id uuid references public.schedule_events(id) on delete cascade,
  day date not null default current_date,
  hours numeric(5,2) not null check (hours >= 0 and hours <= 60),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create unique index if not exists work_hours_video on public.work_hours (person_id, submission_id) where submission_id is not null;
create unique index if not exists work_hours_shoot on public.work_hours (person_id, event_id) where event_id is not null;
create index if not exists work_hours_client on public.work_hours (client_id, day);

-- ---------------------------------------------------------------- decisions

create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('price', 'partnership', 'refund', 'ending', 'hiring', 'level', 'other')),
  client_id uuid references public.clients(id) on delete cascade,
  problem text not null check (char_length(problem) between 3 and 600),
  suggestion text not null check (char_length(suggestion) between 3 and 600),
  reason text not null check (char_length(reason) between 3 and 600),
  needed_by timestamptz not null,
  asked_by uuid references public.profiles(id) on delete set null,
  asked_at timestamptz not null default now(),
  answer text check (answer in ('yes', 'no', 'talk')),
  answer_note text check (char_length(answer_note) <= 600),
  answered_at timestamptz,
  withdrawn_at timestamptz
);
create index if not exists decisions_open on public.decisions (needed_by) where answered_at is null and withdrawn_at is null;

-- ---------------------------------------------------------------- hiring

create table if not exists public.hires (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('sales', 'videographer', 'lead', 'other')),
  title text not null check (char_length(title) between 1 and 120),
  job text check (char_length(job) <= 2000),
  pay text check (char_length(pay) <= 300),
  suits text check (char_length(suits) <= 1000),
  not_for text check (char_length(not_for) <= 1000),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  seen integer,
  result text check (char_length(result) <= 300)
);

create table if not exists public.hire_people (
  id uuid primary key default gen_random_uuid(),
  hire_id uuid not null references public.hires(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  contact text check (char_length(contact) <= 200),
  video_url text check (char_length(video_url) <= 500),
  marks jsonb not null default '{}'::jsonb check (pg_column_size(marks) <= 8000),
  out_at timestamptz,
  added_at timestamptz not null default now()
);
create index if not exists hire_people_hire on public.hire_people (hire_id);

-- ---------------------------------------------------------------- who can see what

do $$ declare t text;
begin
  foreach t in array array['business_words', 'business_true', 'business_costs', 'business_spend', 'business_plans', 'business_plan_checks', 'ceo_time', 'call_shows', 'work_hours', 'decisions', 'hires', 'hire_people'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "ceo only" on public.%I', t);
  end loop;
  -- The CEO's own notes and figures: theirs to read and change, nobody else's.
  foreach t in array array['business_costs', 'business_spend', 'business_plans', 'business_plan_checks', 'ceo_time', 'call_shows', 'hires', 'hire_people'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "ceo only" on public.%I for all to authenticated using (public.is_ceo_role()) with check (public.is_ceo_role())', t);
  end loop;
end $$;

create policy "ceo only" on public.business_words for all to authenticated using (public.is_ceo_role()) with check (public.is_ceo_role());
grant update (title, body, meta, updated_at) on public.business_words to authenticated;
create policy "ceo only" on public.business_true for select to authenticated using (public.is_ceo_role());

drop policy if exists "own hours or ceo" on public.work_hours;
create policy "own hours or ceo" on public.work_hours for select to authenticated using (person_id = auth.uid() or public.is_ceo_role());
drop policy if exists "own ask or ceo" on public.decisions;
create policy "own ask or ceo" on public.decisions for select to authenticated using (asked_by = auth.uid() or public.is_ceo_role());

-- ---------------------------------------------------------------- decisions: asking and answering

create or replace function public.decision_ask(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_client uuid := nullif(p ->> 'client_id', '')::uuid; v_name text; v_by timestamptz := (p ->> 'needed_by')::timestamptz; w record;
begin
  if not public.is_team() then raise exception 'You can''t do that from this login.'; end if;
  if v_client is not null and not public.can_see_client(v_client) then raise exception 'You don''t work with that client.'; end if;
  if char_length(trim(coalesce(p ->> 'problem', ''))) < 3 then raise exception 'Say what the problem is.'; end if;
  if char_length(trim(coalesce(p ->> 'suggestion', ''))) < 3 then raise exception 'Say what you''d do.'; end if;
  if char_length(trim(coalesce(p ->> 'reason', ''))) < 3 then raise exception 'Say why.'; end if;
  if v_by is null then raise exception 'Say when you need the answer.'; end if;
  if v_by < now() - interval '1 hour' then raise exception 'That time has already gone.'; end if;
  insert into decisions (kind, client_id, problem, suggestion, reason, needed_by, asked_by)
    values (coalesce(nullif(p ->> 'kind', ''), 'other'), v_client, left(trim(p ->> 'problem'), 600), left(trim(p ->> 'suggestion'), 600), left(trim(p ->> 'reason'), 600), v_by, auth.uid()) returning id into v;
  select full_name into v_name from profiles where id = auth.uid();
  for w in select id from profiles where role = 'ceo' loop
    perform alert_add(w.id, 'decision:' || v, 'decision_ask', coalesce(v_name, 'Someone') || ' needs a decision', 'By ' || to_char(v_by at time zone 'Europe/London', 'FMDy FMDD Mon, HH24:MI'), '/app/business?tab=decide', true, null, v);
  end loop;
  return v;
end $$;

create or replace function public.decision_answer(p_id uuid, p_answer text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare d decisions;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO decides this.'; end if;
  if p_answer not in ('yes', 'no', 'talk') then raise exception 'Pick Yes, No or Talk to me.'; end if;
  select * into d from decisions where id = p_id for update;
  if not found or d.withdrawn_at is not null then raise exception 'They''ve taken that one back.'; end if;
  if p_answer = 'no' and nullif(trim(p_note), '') is null then raise exception 'Say why, so they know for next time.'; end if;
  update decisions set answer = p_answer, answer_note = nullif(left(trim(p_note), 600), ''), answered_at = now() where id = p_id;
  update notifications set read = true where user_id = auth.uid() and about = p_id and kind = 'decision_ask' and not read;
  perform alert_add(d.asked_by, 'decided:' || p_id || ':' || to_char(now(), 'YYYYMMDDHH24MISS'), 'decision_done', 'The CEO has answered you', case p_answer when 'yes' then 'It''s a yes.' when 'no' then 'It''s a no. They''ve said why.' else 'They''d like to talk it through.' end, '/app/ask', true, null, p_id);
end $$;

create or replace function public.decision_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update decisions set withdrawn_at = now() where id = p_id and asked_by = auth.uid() and answered_at is null;
  if not found then raise exception 'That one has already been answered.'; end if;
  update notifications set read = true where about = p_id and kind = 'decision_ask' and not read;
end $$;

-- ---------------------------------------------------------------- hours

-- What this person has finished and not put hours on: videos that are approved, and shoots that have been.
create or replace function public.hours_to_add() returns table (kind text, id uuid, client_id uuid, client text, what text, day date, hint numeric)
language sql stable security definer set search_path = public as $$
  select 'editing', s.id, s.client_id, c.name, s.title, (s.updated_at at time zone 'Europe/London')::date, null::numeric
    from submissions s join clients c on c.id = s.client_id
    where s.created_by = auth.uid() and s.kind = 'video' and s.status = 'approved' and s.updated_at > now() - interval '21 days' and c.internal_kind is null and public.is_team()
      and not exists (select 1 from work_hours h where h.submission_id = s.id and h.person_id = auth.uid())
  union all
  select 'filming', e.id, e.client_id, c.name, e.title, (e.starts_at at time zone 'Europe/London')::date, round((extract(epoch from e.ends_at - e.starts_at) / 3600)::numeric, 1)
    from schedule_events e join clients c on c.id = e.client_id join event_categories k on k.id = e.category_id
    where e.assigned_to = auth.uid() and k.name ilike '%shoot%' and not e.all_day and coalesce(e.ends_at, e.starts_at) < now() and e.starts_at > now() - interval '21 days' and c.internal_kind is null and public.is_team()
      and not exists (select 1 from work_hours h where h.event_id = e.id and h.person_id = auth.uid())
  order by 6, 5
$$;

create or replace function public.hours_add(p_kind text, p_id uuid, p_hours numeric) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.is_team() then raise exception 'You can''t do that from this login.'; end if;
  if p_hours is null or p_hours < 0 or p_hours > 60 then raise exception 'Put the hours as a number, like 1.5.'; end if;
  select * into r from hours_to_add() t where t.kind = p_kind and t.id = p_id;
  if not found then raise exception 'That one''s already done.'; end if;
  insert into work_hours (person_id, client_id, kind, submission_id, event_id, day, hours) values (auth.uid(), r.client_id, p_kind, case when p_kind = 'editing' then p_id end, case when p_kind = 'filming' then p_id end, r.day, p_hours);
end $$;

-- Anything else done for a client: calls, planning, messages.
create or replace function public.hours_other(p_client uuid, p_hours numeric, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() or not public.can_see_client(p_client) then raise exception 'You don''t work with that client.'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 24 then raise exception 'Put the hours as a number, like 1.5.'; end if;
  insert into work_hours (person_id, client_id, kind, day, hours, note) values (auth.uid(), p_client, 'other', (now() at time zone 'Europe/London')::date, p_hours, nullif(left(trim(p_note), 200), ''));
end $$;

create or replace function public.hours_undo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from work_hours where id = p_id and (person_id = auth.uid() or public.is_ceo_role()) and (created_at > now() - interval '7 days' or public.is_ceo_role());
  if not found then raise exception 'That one can''t be changed any more. Ask the CEO.'; end if;
end $$;

-- ---------------------------------------------------------------- the lines about the next size

-- Once a day, from the CRM's own timer: which lines are true today. A gap of over a week starts the count again.
create or replace function public.business_keep(p jsonb, p_day date) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v boolean;
begin
  for k, v in select key, value::boolean from jsonb_each_text(p) loop
    insert into business_true (key, ok, since, checked_on) values (left(k, 60), v, case when v then p_day end, p_day)
      on conflict (key) do update set ok = excluded.ok, checked_on = excluded.checked_on,
        since = case when not excluded.ok then null when business_true.ok and business_true.since is not null and business_true.checked_on >= excluded.checked_on - 7 then business_true.since else excluded.since end
      where not business_true.by_hand and business_true.checked_on <= excluded.checked_on;
  end loop;
end $$;

-- The one line nobody can work out for you: "I could take 2 weeks off and nothing would slip."
create or replace function public.business_say(p_key text, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/London')::date;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  if p_key not in ('away') then raise exception 'The CRM works that one out.'; end if;
  insert into business_true (key, ok, since, checked_on, by_hand) values (p_key, p_ok, case when p_ok then d end, d, true)
    on conflict (key) do update set ok = p_ok, since = case when p_ok then coalesce(business_true.since, d) end, checked_on = d, by_hand = true;
end $$;

-- ---------------------------------------------------------------- hiring

-- Done hiring: keep how many people applied and how it went, and delete everything about them.
create or replace function public.hire_finish(p_hire uuid, p_result text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can do this.'; end if;
  select count(*) into n from hire_people where hire_id = p_hire;
  update hires set closed_at = now(), seen = n, result = nullif(left(trim(p_result), 300), '') where id = p_hire and closed_at is null;
  if not found then raise exception 'That one''s already finished.'; end if;
  delete from hire_people where hire_id = p_hire;
end $$;

-- ---------------------------------------------------------------- only the CEO decides these

-- Moving someone up a level. An operations manager can still set someone's first level or move them down.
create or replace function public.journey_up_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a integer; b integer;
begin
  if auth.uid() is null or public.is_ceo_role() then return new; end if;
  select position into b from journey_levels where id = new.level_id;
  if tg_op = 'UPDATE' and new.path_id = old.path_id then select position into a from journey_levels where id = old.level_id; end if;
  if a is null then
    -- Taken off, left with no level or moved to another path, then put back higher, is still moving up.
    select max(l.position) into a from journey_reached r join journey_levels l on l.id = r.level_id where r.profile_id = new.profile_id and l.path_id = new.path_id and l.id <> new.level_id;
  end if;
  if a is not null and b > a then raise exception 'Only the CEO moves someone up a level. Use "Ask the CEO".'; end if;
  return new;
end $$;
drop trigger if exists journey_up_guard on public.journey_members;
create trigger journey_up_guard before insert or update of level_id, path_id on public.journey_members for each row execute function public.journey_up_guard();
-- The record of levels reached is written by the CRM. Only the CEO can correct it, or that check could be got round.
drop policy if exists "journey_reached: management writes" on public.journey_reached;
drop policy if exists "journey_reached: ceo writes" on public.journey_reached;
create policy "journey_reached: ceo writes" on public.journey_reached for all to authenticated using (public.is_ceo_role()) with check (public.is_ceo_role());

-- Ending a client is the CEO's call. A lead who said no can still be marked lost by the team.
create or replace function public.system_end_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ended = 'left' and old.ended is distinct from 'left' and auth.uid() is not null and not public.is_ceo_role() then
    raise exception 'Only the CEO ends a client. Use "Ask the CEO".';
  end if;
  return new;
end $$;
drop trigger if exists system_end_guard on public.client_systems;
create trigger system_end_guard before update of ended on public.client_systems for each row execute function public.system_end_guard();

-- ---------------------------------------------------------------- reminders

create or replace function public.business_due(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare r record; w record; l timestamp := p_now at time zone 'Europe/London';
begin
  if not pg_try_advisory_xact_lock(9700097) then return; end if;
  -- A decision that's nearly out of time.
  for r in select d.id, d.needed_by from decisions d where d.answered_at is null and d.withdrawn_at is null and d.needed_by between p_now and p_now + interval '2 hours' and d.asked_at < p_now - interval '1 hour' loop
    for w in select id from profiles where role = 'ceo' loop
      perform alert_add(w.id, 'decision-soon:' || r.id, 'decision_ask', 'A decision is needed by ' || to_char(r.needed_by at time zone 'Europe/London', 'HH24:MI'), 'Yes, No or Talk to me.', '/app/business?tab=decide', false, null, r.id);
    end loop;
  end loop;
  -- Monday morning: look at the plan.
  if extract(isodow from l) = 1 and l::time between '08:30' and '12:00' and exists (select 1 from business_plans where quarter = date_trunc('quarter', l)::date)
     and not exists (select 1 from business_plan_checks where week = l::date) then
    for w in select id from profiles where role = 'ceo' loop
      perform alert_add(w.id, 'plan:' || l::date, 'plan_check', 'Monday: check the plan', 'Are we on track for this quarter?', '/app/business', false, (l::date + time '20:00') at time zone 'Europe/London');
    end loop;
  end if;
  -- We finished hiring a month ago and forgot to say so: people's details shouldn't sit here.
  for r in select h.id, h.title from hires h where h.closed_at is null and h.opened_at < p_now - interval '60 days' and exists (select 1 from hire_people p where p.hire_id = h.id) and not exists (select 1 from hire_people p where p.hire_id = h.id and p.added_at > p_now - interval '30 days') loop
    for w in select id from profiles where role = 'ceo' loop
      perform alert_add(w.id, 'hire-old:' || r.id, 'hire_old', 'Still hiring?', 'If you''re done, finish it so people''s details are deleted.', '/app/business?tab=size', false);
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------- loads the starting words

create or replace function public.business_load(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare x jsonb; a integer := 0; n integer;
begin
  for x in select * from jsonb_array_elements(p) loop
    insert into business_words (key, kind, position, title, body, meta) values (x ->> 'k', x ->> 'kind', coalesce((x ->> 'i')::smallint, 0), x ->> 't', x ->> 'b', coalesce(x -> 'm', '{}'::jsonb)) on conflict (key) do nothing;
    get diagnostics n = row_count; a := a + n;
  end loop;
  return 'Added ' || a || ' lines.';
end $$;

do $$ declare f text;
begin
  foreach f in array array['decision_ask(jsonb)', 'decision_answer(uuid, text, text)', 'decision_withdraw(uuid)', 'hours_to_add()', 'hours_add(text, uuid, numeric)', 'hours_other(uuid, numeric, text)', 'hours_undo(uuid)', 'business_say(text, boolean)', 'hire_finish(uuid, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array['business_keep(jsonb, date)', 'business_due(timestamptz)', 'business_load(jsonb)', 'journey_up_guard()', 'system_end_guard()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['business_words', 'business_true', 'business_costs', 'business_spend', 'business_plans', 'business_plan_checks', 'ceo_time', 'call_shows', 'work_hours', 'decisions', 'hires', 'hire_people'] loop
    execute 'grant all on public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
