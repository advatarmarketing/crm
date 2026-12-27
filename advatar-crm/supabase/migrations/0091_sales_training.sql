-- 0091: Sales training. The 14 days, learning the script, practice calls
-- with an AI client, one 10-point score for practice and real calls, who's
-- ready for real leads, and the scoreboard.
--
-- NOTHING IS DELETED, and it is safe to run twice. The words start EMPTY on
-- purpose: this repository is public, so they are loaded separately.
--
-- training_items     the days, the steps to better leads and the 10 points
-- practice_clients   who the AI plays. The hidden notes are CEO only
-- sales_people       who is training or trained, and which leads they can have
-- training_progress  the days each person has done
-- script_learned     how well each person knows each part of the script
-- practice_runs      practice calls and their scores
--
-- A person sees their own progress and scores. The CEO sees everyone's.
-- Nobody can write their own score. Clients and videographers see nothing.
-- Journey levels, earnings and sign-offs are not touched.

do $$ begin
  if to_regclass('public.call_reviews') is null then raise exception 'Run database update 0090 first.'; end if;
end $$;

alter table public.system_settings add column if not exists training_video_url text check (training_video_url ~ '^https://' and char_length(training_video_url) <= 500);

create table if not exists public.training_items (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  kind text not null check (kind in ('day', 'step', 'point')),
  position smallint not null default 0,
  title text not null check (char_length(title) between 1 and 200),
  watch text check (char_length(watch) <= 1000),
  learn text check (char_length(learn) <= 3000),
  practise text check (char_length(practise) <= 2000),
  done_when text check (char_length(done_when) <= 500),
  video_at integer check (video_at between 0 and 36000),
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array'),
  parts text[] not null default '{}',
  needs_note boolean not null default false,
  test text check (test in ('discovery', 'full')),
  passes smallint not null default 1 check (passes between 1 and 5),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists training_items_order on public.training_items (kind, position);
comment on column public.training_items.video_at is 'Seconds into the training video. Empty until someone sets the moment.';
comment on column public.training_items.parts is 'Keys in sales_script to know by heart before this day can be done.';

create table if not exists public.practice_clients (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  position smallint not null default 0,
  name text not null check (char_length(name) between 1 and 80),
  who text not null check (char_length(who) between 1 and 300),
  brief text not null check (char_length(brief) <= 5000),
  opener text not null check (char_length(opener) between 1 and 300),
  hard boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
comment on column public.practice_clients.brief is 'What the AI knows about them. Never shown to the person practising.';

create table if not exists public.sales_people (
  person_id uuid primary key references public.profiles (id) on delete cascade,
  started_on date not null default current_date,
  step smallint not null default 0 check (step between 0 and 5),
  passed_at timestamptz,
  passed_by uuid references public.profiles (id) on delete set null,
  tries_from timestamptz not null default now(),
  focus text check (char_length(focus) <= 300),
  updated_at timestamptz not null default now()
);
comment on column public.sales_people.step is '0 = still training, no real leads. 1 to 5 = the steps to better leads.';

create table if not exists public.training_progress (
  person_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null references public.training_items (id) on delete cascade,
  done_at timestamptz not null default now(),
  note text check (char_length(note) <= 4000),
  primary key (person_id, item_id)
);

create table if not exists public.script_learned (
  person_id uuid not null references public.profiles (id) on delete cascade,
  script_id uuid not null references public.sales_script (id) on delete cascade,
  streak smallint not null default 0,
  best smallint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (person_id, script_id)
);

create table if not exists public.practice_runs (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.profiles (id) on delete cascade,
  practice_client_id uuid references public.practice_clients (id) on delete set null,
  client_name text not null,
  kind text not null check (kind in ('discovery', 'full')),
  test_item uuid references public.training_items (id) on delete set null,
  lines jsonb not null default '[]',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  points jsonb,
  score smallint check (score between 0 and 10),
  good text,
  good_quote text,
  fix text,
  fix_quote text
);
create index if not exists practice_runs_person on public.practice_runs (person_id, started_at desc);

-- Real calls: the same 10 points, on the review we already have.
alter table public.call_reviews add column if not exists points jsonb;
alter table public.call_reviews add column if not exists score smallint check (score between 0 and 10);
alter table public.call_reviews add column if not exists checked_by uuid references public.profiles (id) on delete set null;
alter table public.call_reviews add column if not exists checked_at timestamptz;

-- ---------------------------------------------------------------- who sees what

alter table public.training_items enable row level security;
alter table public.practice_clients enable row level security;
alter table public.sales_people enable row level security;
alter table public.training_progress enable row level security;
alter table public.script_learned enable row level security;
alter table public.practice_runs enable row level security;

drop policy if exists "training_items: sales team reads" on public.training_items;
create policy "training_items: sales team reads" on public.training_items for select using (public.is_sales_team());
drop policy if exists "training_items: ceo adds" on public.training_items;
create policy "training_items: ceo adds" on public.training_items for insert with check (public.is_ceo_role());
drop policy if exists "training_items: ceo changes" on public.training_items;
create policy "training_items: ceo changes" on public.training_items for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "practice_clients: ceo reads" on public.practice_clients;
create policy "practice_clients: ceo reads" on public.practice_clients for select using (public.is_ceo_role());
drop policy if exists "practice_clients: ceo adds" on public.practice_clients;
create policy "practice_clients: ceo adds" on public.practice_clients for insert with check (public.is_ceo_role());
drop policy if exists "practice_clients: ceo changes" on public.practice_clients;
create policy "practice_clients: ceo changes" on public.practice_clients for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "sales_people: own or ceo" on public.sales_people;
create policy "sales_people: own or ceo" on public.sales_people for select using (public.is_ceo_role() or (person_id = auth.uid() and public.is_sales_team()));
drop policy if exists "training_progress: own or ceo" on public.training_progress;
create policy "training_progress: own or ceo" on public.training_progress for select using (public.is_ceo_role() or (person_id = auth.uid() and public.is_sales_team()));
drop policy if exists "script_learned: own or ceo" on public.script_learned;
create policy "script_learned: own or ceo" on public.script_learned for select using (public.is_ceo_role() or (person_id = auth.uid() and public.is_sales_team()));
drop policy if exists "practice_runs: own or ceo" on public.practice_runs;
create policy "practice_runs: own or ceo" on public.practice_runs for select using (public.is_ceo_role() or (person_id = auth.uid() and public.is_sales_team()));

revoke all on public.training_items, public.practice_clients, public.sales_people, public.training_progress, public.script_learned, public.practice_runs from anon, authenticated;
grant select on public.training_items, public.practice_clients, public.sales_people, public.training_progress, public.script_learned, public.practice_runs to authenticated;
grant insert, update on public.training_items, public.practice_clients to authenticated;
grant all on public.training_items, public.practice_clients, public.sales_people, public.training_progress, public.script_learned, public.practice_runs to service_role;

-- ---------------------------------------------------------------- training

-- Who there is to practise with, without what's hidden about them.
create or replace function public.practice_list()
returns table (id uuid, name text, who text, hard boolean) language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.who, c.hard from practice_clients c where c.active and public.is_sales_team() order by c.position, c.name;
$$;

-- What's in the way of doing this day, or null when nothing is.
create or replace function public.training_blocked(p_person uuid, p_item uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare i training_items; v text;
begin
  select * into i from training_items where id = p_item and kind = 'day' and active;
  if not found then return 'That day isn''t there any more.'; end if;
  select d.title into v from training_items d where d.kind = 'day' and d.active and d.position < i.position
    and not exists (select 1 from training_progress g where g.person_id = p_person and g.item_id = d.id) order by d.position limit 1;
  if v is not null then return 'Do "' || v || '" first.'; end if;
  select s.title into v from unnest(i.parts) k join sales_script s on s.key = k and s.active
    where not exists (select 1 from script_learned l where l.person_id = p_person and l.script_id = s.id and l.best >= 5) order by s.position limit 1;
  if v is not null then return 'Say "' || v || '" 5 times in a row with no mistakes first.'; end if;
  return null;
end $$;

create or replace function public.training_done(p_item uuid, p_on boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare i training_items; v text; n text := nullif(left(trim(coalesce(p_note, '')), 4000), '');
begin
  if not public.is_sales_team() or not exists (select 1 from sales_people where person_id = auth.uid()) then raise exception 'Your training hasn''t been started yet. Ask the CEO.'; end if;
  select * into i from training_items where id = p_item and kind = 'day' and active;
  if not found then raise exception 'That day isn''t there any more.'; end if;
  if i.test is not null then raise exception 'A test is done by passing it.'; end if;
  if not p_on then
    delete from training_progress where person_id = auth.uid() and item_id = p_item;
    return;
  end if;
  v := public.training_blocked(auth.uid(), p_item);
  if v is not null then raise exception '%', v; end if;
  if i.needs_note and char_length(coalesce(n, '')) < 20 then raise exception 'Write your notes for this one first.'; end if;
  insert into training_progress (person_id, item_id, note) values (auth.uid(), p_item, n) on conflict (person_id, item_id) do update set note = excluded.note;
end $$;

-- One go at saying a part from memory. A mistake starts the count again.
create or replace function public.training_said(p_script uuid, p_ok boolean)
returns smallint language plpgsql security definer set search_path = public as $$
declare v smallint;
begin
  if not public.is_sales_team() then raise exception 'You can''t do that from this login.'; end if;
  if not exists (select 1 from sales_script where id = p_script and active) then raise exception 'That part isn''t there any more.'; end if;
  insert into script_learned as l (person_id, script_id, streak, best) values (auth.uid(), p_script, p_ok::int, p_ok::int)
    on conflict (person_id, script_id) do update set streak = case when p_ok then least(l.streak + 1, 99) else 0 end, best = greatest(l.best, case when p_ok then least(l.streak + 1, 99) else 0 end), updated_at = now()
    returning streak into v;
  return v;
end $$;

create or replace function public.practice_start(p_client uuid, p_kind text, p_item uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c practice_clients; i training_items; s sales_people; v uuid; t text; me uuid := auth.uid();
begin
  if not public.is_sales_team() then raise exception 'You can''t do that from this login.'; end if;
  select * into c from practice_clients where id = p_client and active;
  if not found then raise exception 'Pick who to practise with.'; end if;
  if p_kind is null or p_kind not in ('discovery', 'full') then raise exception 'Pick a call.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 91));
  if p_item is not null then
    select * into i from training_items where id = p_item and test is not null and active;
    if not found then raise exception 'That test isn''t there any more.'; end if;
    select * into s from sales_people where person_id = me;
    if not found then raise exception 'Your training hasn''t been started yet. Ask the CEO.'; end if;
    if exists (select 1 from training_progress where person_id = me and item_id = p_item) then raise exception 'You''ve already passed this one.'; end if;
    -- A test that was left is carried on with, so nobody can walk away from a bad one.
    select id into v from practice_runs where person_id = me and test_item = p_item and finished_at is null order by started_at desc limit 1;
    if v is not null then return v; end if;
    t := public.training_blocked(me, p_item);
    if t is not null then raise exception '%', t; end if;
    if (select count(*) from practice_runs where person_id = me and test_item = p_item and score < 8 and started_at > s.tries_from) >= 3 then raise exception 'That was your third try. The CEO decides what''s next.'; end if;
    if i.test = 'full' and not c.hard then raise exception 'This test is with a hard client. Pick one marked hard.'; end if;
    p_kind := i.test;
  end if;
  if (select count(*) from practice_runs where person_id = me and started_at > now() - interval '24 hours') >= 12 then raise exception 'That''s 12 practice calls in a day. Come back tomorrow.'; end if;
  insert into practice_runs (person_id, practice_client_id, client_name, kind, test_item, lines)
    values (me, c.id, c.name, p_kind, p_item, jsonb_build_array(jsonb_build_object('us', false, 't', c.opener))) returning id into v;
  return v;
end $$;

-- The server scores a practice call. Nobody can score their own.
create or replace function public.practice_finish(p_run uuid, p_points jsonb, p_good text, p_good_quote text, p_fix text, p_fix_quote text)
returns smallint language plpgsql security definer set search_path = public as $$
declare r practice_runs; i training_items; s sales_people; v smallint; n integer; v_name text; v_first boolean;
begin
  select * into r from practice_runs where id = p_run for update;
  if not found or r.finished_at is not null then return r.score; end if;
  select count(*) into v from jsonb_array_elements(p_points) x where (x ->> 'got')::boolean;
  update practice_runs set finished_at = now(), points = p_points, score = v, good = p_good, good_quote = p_good_quote, fix = p_fix, fix_quote = p_fix_quote where id = p_run;
  if r.test_item is null then return v; end if;
  select * into i from training_items where id = r.test_item;
  select * into s from sales_people where person_id = r.person_id for update;
  if not found or i.id is null then return v; end if;
  select coalesce(nullif(trim(full_name), ''), 'Someone') into v_name from profiles where id = r.person_id;
  if v >= 8 then
    select count(*) into n from practice_runs where person_id = r.person_id and test_item = i.id and score >= 8;
    if n >= i.passes then
      insert into training_progress (person_id, item_id) values (r.person_id, i.id) on conflict do nothing;
      if i.test = 'full' and s.passed_at is null then
        update sales_people set passed_at = now(), step = greatest(step, 1), updated_at = now() where person_id = r.person_id;
        insert into notifications (user_id, kind, title, body, href) values (r.person_id, 'training', 'You passed your sales training', 'You''re ready for real leads. Older ones come first.', '/app/journey/sales');
        insert into notifications (user_id, kind, title, body, href) select id, 'training', v_name || ' passed the sales training', 'They can have older leads now.', '/app/journey/sales?tab=scores' from profiles where role = 'ceo';
      end if;
    end if;
  elsif (select count(*) from practice_runs where person_id = r.person_id and test_item = i.id and score < 8 and started_at > s.tries_from) = 3 then
    insert into notifications (user_id, kind, title, body, href) select id, 'training', v_name || ': third try at ' || i.title, 'They haven''t passed yet. You decide: more tries, or something else.', '/app/journey/sales?tab=scores' from profiles where role = 'ceo';
  end if;
  return v;
end $$;

-- The CEO's side of it.
create or replace function public.sales_person_set(p_person uuid, p_what text, p_value text)
returns void language plpgsql security definer set search_path = public as $$
declare n smallint;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  if not exists (select 1 from profiles where id = p_person and role in ('operations_manager', 'staff')) then raise exception 'That person isn''t on the sales side.'; end if;
  if p_what = 'start' then
    insert into sales_people (person_id) values (p_person) on conflict do nothing;
  elsif p_what = 'step' then
    n := p_value::smallint;
    insert into sales_people (person_id, step, passed_at, passed_by) values (p_person, n, case when n > 0 then now() end, case when n > 0 then auth.uid() end)
      on conflict (person_id) do update set step = n, updated_at = now(),
        passed_at = case when n = 0 then null else coalesce(sales_people.passed_at, now()) end, passed_by = case when n = 0 then null when sales_people.passed_at is null then auth.uid() else sales_people.passed_by end;
  elsif p_what = 'tries' then
    update sales_people set tries_from = now(), updated_at = now() where person_id = p_person;
  elsif p_what = 'focus' then
    update sales_people set focus = nullif(left(trim(coalesce(p_value, '')), 300), ''), updated_at = now() where person_id = p_person;
  else
    raise exception 'Pick what to change.';
  end if;
end $$;

-- A person checks the score of a real call before it counts.
create or replace function public.call_score_check(p_call uuid, p_got boolean[])
returns smallint language plpgsql security definer set search_path = public as $$
declare r call_reviews; v smallint; v_pts jsonb;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO checks the scores.'; end if;
  select * into r from call_reviews where call_id = p_call for update;
  if not found or r.points is null then raise exception 'That score isn''t there any more.'; end if;
  if cardinality(p_got) <> jsonb_array_length(r.points) or array_position(p_got, null) is not null then raise exception 'Tick or untick every point.'; end if;
  select jsonb_agg(x.e || jsonb_build_object('got', p_got[x.n]) order by x.n), count(*) filter (where p_got[x.n]) into v_pts, v from jsonb_array_elements(r.points) with ordinality x(e, n);
  update call_reviews set points = v_pts, score = v, checked_by = auth.uid(), checked_at = now() where call_id = p_call;
  return v;
end $$;

-- ---------------------------------------------------------------- the gate

-- Someone in training can't be given a real lead. Newly trained people get
-- older ones first. Anyone who isn't in the sales training is not affected,
-- and nor is a lead they found and added themselves.
create or replace function public.sales_lead_gate(p_person uuid, p_client uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare s sales_people; v_name text; c clients;
begin
  select * into s from sales_people where person_id = p_person;
  if not found or s.step >= 2 then return null; end if;
  select * into c from clients where id = p_client;
  -- A made-up lead for day 12 is named "Practice…".
  if not found or c.stage not in ('lead', 'proposal') or c.internal_kind is not null or c.name ilike 'practice%' then return null; end if;
  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'They') into v_name from profiles where id = p_person;
  if s.step = 0 then return v_name || ' hasn''t passed the sales training yet, so can''t have real leads. See Your Journey, Sales training.'; end if;
  if c.created_at > now() - interval '14 days' and not exists (select 1 from sales_calls q where q.client_id = p_client and q.outcome = 'notyet') then
    return v_name || ' is on older and "not yet" leads for now. New ones come at the next step. See Your Journey, Sales training.';
  end if;
  return null;
end $$;

create or replace function public.client_staff_sales_gate()
returns trigger language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;
  v := public.sales_lead_gate(new.staff_id, new.client_id);
  if v is not null then raise exception '%', v; end if;
  return new;
end $$;
drop trigger if exists client_staff_sales_gate on public.client_staff;
create trigger client_staff_sales_gate before insert on public.client_staff for each row execute function public.client_staff_sales_gate();

-- ---------------------------------------------------------------- the numbers

-- Every number is counted from what's in the CRM, for the leads each person was given in the last p_days days.
create or replace function public.sales_scoreboard(p_days integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_all boolean := public.is_ceo_role(); v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 3650)); v jsonb;
begin
  if not public.is_sales_team() then raise exception 'You can''t see this.'; end if;
  with who as (
    select p.id, coalesce(nullif(trim(p.full_name), ''), 'Name not set') as name, s.step, s.started_on, s.passed_at, s.focus, s.tries_from
      from profiles p left join sales_people s on s.person_id = p.id
      where (v_all or p.id = auth.uid()) and p.role in ('ceo', 'operations_manager', 'staff')
        and (s.person_id is not null or p.id = auth.uid() and not v_all or exists (select 1 from client_systems x where x.lead_id = p.id and coalesce(x.how_came, '') <> 'existing' and x.joined_at > v_from))
  ), leads as (
    select x.lead_id as id, x.client_id, x.joined_at, x.ended,
      coalesce(x.signed_on, case when c.stage = 'active' then x.joined_at::date end) as signed,
      least((select min(m.sent_at) from client_messages m where m.client_id = x.client_id),
            (select min(t.done_at) from client_steps t join system_steps y on y.id = t.step_id where t.client_id = x.client_id and y.auto_key = 'contacted'),
            (select min(k.started_at) from sales_calls k where k.client_id = x.client_id)) as first_reply,
      exists (select 1 from schedule_events e join event_categories g on g.id = e.category_id where e.client_id = x.client_id and g.name in ('Call', 'Meeting') and e.starts_at >= x.joined_at - interval '1 day') as booked,
      exists (select 1 from schedule_events e join event_categories g on g.id = e.category_id where e.client_id = x.client_id and g.name in ('Call', 'Meeting') and e.starts_at between x.joined_at - interval '1 day' and now()) as due,
      exists (select 1 from sales_calls k where k.client_id = x.client_id and k.finished_at is not null) or exists (select 1 from fathom_calls f where f.client_id = x.client_id) as came,
      exists (select 1 from sales_calls k where k.client_id = x.client_id and k.outcome in ('good', 'yes', 'thinking')) as good,
      exists (select 1 from proposals r join proposal_deals d on d.id = r.deal_id where d.client_id = x.client_id and r.sent_at is not null) as proposal
      from client_systems x join clients c on c.id = x.client_id
      where x.lead_id in (select id from who) and coalesce(x.how_came, '') <> 'existing' and x.joined_at > v_from and c.internal_kind is null and c.name not ilike 'practice%'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id, 'name', w.name, 'step', w.step, 'started_on', w.started_on, 'passed_at', w.passed_at, 'focus', w.focus,
    'days_done', (select count(*) from training_progress g join training_items i on i.id = g.item_id and i.active and i.kind = 'day' where g.person_id = w.id),
    'stuck', (select min(i.title) from training_items i where i.test is not null and i.active and not exists (select 1 from training_progress g where g.person_id = w.id and g.item_id = i.id)
              and (select count(*) from practice_runs q where q.person_id = w.id and q.test_item = i.id and q.score < 8 and q.started_at > w.tries_from) >= 3),
    'leads', (select count(*) from leads l where l.id = w.id),
    'reached', (select count(*) from leads l where l.id = w.id and (l.first_reply is not null or l.came)),
    'booked', (select count(*) from leads l where l.id = w.id and l.booked),
    'due', (select count(*) from leads l where l.id = w.id and l.due),
    'turned_up', (select count(*) from leads l where l.id = w.id and l.came),
    'came_of_due', (select count(*) from leads l where l.id = w.id and l.due and l.came),
    'good', (select count(*) from leads l where l.id = w.id and l.good),
    'proposals', (select count(*) from leads l where l.id = w.id and l.proposal),
    'closed', (select count(*) from leads l where l.id = w.id and l.signed is not null),
    'old_enough', (select count(*) from leads l where l.id = w.id and l.signed <= current_date - 90),
    'stayed', (select count(*) from leads l where l.id = w.id and l.signed <= current_date - 90 and l.ended is null),
    'reply_minutes', (select round(percentile_cont(0.5) within group (order by greatest(extract(epoch from l.first_reply - l.joined_at) / 60, 0)))::int from leads l where l.id = w.id and l.first_reply is not null),
    'talks', (select count(*) from sales_calls k where k.started_by = w.id and k.finished_at is not null) + (select count(*) from fathom_calls f where f.person_id = w.id and f.sales_call_id is null and f.client_id is not null),
    'practice', (select jsonb_build_object('n', count(*), 'best', max(q.score), 'last', (array_agg(q.score order by q.finished_at desc))[1]) from practice_runs q where q.person_id = w.id and q.finished_at is not null),
    'calls', (select jsonb_build_object('n', count(*), 'avg', round(avg(q.score), 1), 'n14', count(*) filter (where f.received_at > now() - interval '14 days'), 'avg14', round(avg(q.score) filter (where f.received_at > now() - interval '14 days'), 1))
              from call_reviews q join fathom_calls f on f.id = q.call_id where q.person_id = w.id and q.checked_at is not null)
  ) order by w.name), '[]') into v from who w;
  return v;
end $$;

-- The huddle: yesterday's team totals, and first names for who practises. No scores.
create or replace function public.sales_huddle(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_sales_team() then raise exception 'You can''t see this.'; end if;
  if p_from is null or p_to is null or p_to - p_from > interval '5 days' then raise exception 'Pick a day.'; end if;
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(split_part(trim(p.full_name), ' ', 1) order by s.started_on, p.full_name), '[]') from sales_people s join profiles p on p.id = s.person_id where trim(coalesce(p.full_name, '')) <> ''),
    'new_leads', (select count(*) from client_systems x where x.joined_at >= p_from and x.joined_at < p_to and coalesce(x.how_came, '') <> 'existing'),
    'messages', (select count(*) from client_messages m where m.sent_at >= p_from and m.sent_at < p_to and m.stage_id <= 4 and not m.money),
    'booked', (select count(*) from schedule_events e join event_categories g on g.id = e.category_id join clients c on c.id = e.client_id where g.name in ('Call', 'Meeting') and c.stage in ('lead', 'proposal') and e.created_at >= p_from and e.created_at < p_to),
    'calls', (select count(*) from sales_calls k where k.finished_at >= p_from and k.finished_at < p_to),
    'proposals', (select count(*) from proposals r where r.sent_at >= p_from and r.sent_at < p_to));
end $$;

-- ---------------------------------------------------------------- the starting words

create or replace function public.training_load(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare a jsonb; n integer := 0; m integer;
begin
  for a in select * from jsonb_array_elements(p -> 'items') loop
    insert into training_items (key, kind, position, title, watch, learn, practise, done_when, links, parts, needs_note, test, passes)
      values (a ->> 'k', a ->> 'c', (a ->> 'n')::smallint, a ->> 't', a ->> 'watch', a ->> 'learn', a ->> 'do', a ->> 'done', coalesce(a -> 'links', '[]'),
        coalesce((select array_agg(x) from jsonb_array_elements_text(a -> 'parts') x), '{}'), coalesce((a ->> 'note')::boolean, false), a ->> 'test', coalesce((a ->> 'passes')::smallint, 1)) on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  for a in select * from jsonb_array_elements(p -> 'clients') loop
    insert into practice_clients (key, position, name, who, brief, opener, hard)
      values (a ->> 'k', (a ->> 'n')::smallint, a ->> 't', a ->> 'who', a ->> 'brief', a ->> 'open', coalesce((a ->> 'hard')::boolean, false)) on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  insert into system_settings default values on conflict do nothing;
  update system_settings set training_video_url = p ->> 'video' where training_video_url is null;
  return 'Added ' || n || ' training lines. ' || (select count(*) from training_items) + (select count(*) from practice_clients) || ' in total.';
end $$;

revoke all on function public.training_blocked(uuid, uuid), public.practice_finish(uuid, jsonb, text, text, text, text), public.sales_lead_gate(uuid, uuid), public.client_staff_sales_gate(), public.training_load(jsonb) from public, anon, authenticated;
grant execute on function public.practice_finish(uuid, jsonb, text, text, text, text) to service_role;
revoke all on function public.practice_list(), public.training_done(uuid, boolean, text), public.training_said(uuid, boolean), public.practice_start(uuid, text, uuid), public.sales_person_set(uuid, text, text), public.call_score_check(uuid, boolean[]), public.sales_scoreboard(integer), public.sales_huddle(timestamptz, timestamptz) from public, anon;
grant execute on function public.practice_list(), public.training_done(uuid, boolean, text), public.training_said(uuid, boolean), public.practice_start(uuid, text, uuid), public.sales_person_set(uuid, text, text), public.call_score_check(uuid, boolean[]), public.sales_scoreboard(integer), public.sales_huddle(timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
