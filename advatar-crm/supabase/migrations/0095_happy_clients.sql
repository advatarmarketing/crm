-- 0095: happy clients (Prompt 8).
--
-- Stages 11 and 12 run every month without anyone remembering: the month-end report
-- drafts itself, the monthly meeting has its own call mode, happiness scores are kept,
-- a client who needs us is spotted early and gets a rescue plan, everyone is asked for
-- a review, referrals are thanked, and renewals and case studies start from real numbers.
--
-- Needs 0088 to 0093 first. Safe to run twice. Nothing is sent to a client by this.
-- The wording (rescue steps, the meeting, messages) is loaded separately.

do $$ begin
  if to_regclass('public.system_checks') is null or to_regclass('public.push_devices') is null then raise exception 'Run database updates 0092 and 0093 first.'; end if;
end $$;

-- ---------------------------------------------------------------- tables

alter table public.system_settings add column if not exists happy_since timestamptz not null default now();
alter table public.system_settings add column if not exists referral_gift text check (char_length(referral_gift) <= 200);
comment on column public.system_settings.happy_since is 'When the early warnings were switched on. Nothing from before counts against anyone.';
comment on column public.system_settings.referral_gift is 'The thank-you for a referral that joins. Never for a review: Google does not allow it.';

alter table public.client_systems add column if not exists referred_by_client uuid references public.clients (id) on delete set null;
alter table public.client_systems add column if not exists refer_code text unique;

alter table public.performance_reports add column if not exists auto boolean not null default false;
alter table public.performance_reports add column if not exists checked_at timestamptz;
alter table public.performance_reports add column if not exists checked_by uuid references public.profiles (id) on delete set null;
comment on column public.performance_reports.auto is 'Drafted by the CRM at the end of the month. Counts as made once a person has checked it.';

alter table public.system_checks drop constraint if exists system_checks_list_check;
alter table public.system_checks add constraint system_checks_list_check check (list in ('kit', 'shoot', 'second', 'before_post', 'after_post', 'ads_before', 'handover', 'walkthrough', 'quality', 'rescue', 'win', 'referral'));
alter table public.sales_script drop constraint if exists sales_script_call_check;
alter table public.sales_script add constraint sales_script_call_check check (call in ('discovery', 'meeting', 'worry', 'fit', 'kickoff', 'monthly'));
alter table public.sales_calls drop constraint if exists sales_calls_call_check;
alter table public.sales_calls add constraint sales_calls_call_check check (call in ('discovery', 'meeting', 'kickoff', 'monthly'));

create table if not exists public.app_opens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  opened_at timestamptz not null default now()
);

create table if not exists public.client_scores (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  score smallint not null check (score between 0 and 10),
  words text check (char_length(words) <= 2000),
  kind text not null default 'other' check (kind in ('day14', 'day30', 'monthly', 'rescue', 'other')),
  asked_on date not null default (now() at time zone 'Europe/London')::date,
  call_id uuid references public.sales_calls (id) on delete set null,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_scores_client on public.client_scores (client_id, created_at desc);

create table if not exists public.client_rescues (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  reason text not null check (char_length(reason) <= 500),
  started_at timestamptz not null default now(),
  started_by uuid references public.profiles (id) on delete set null,
  their_words text check (char_length(their_words) <= 4000),
  wrong text check (char_length(wrong) <= 1000),
  fix text check (char_length(fix) <= 1000),
  fix_by date,
  what text check (char_length(what) <= 500),
  doing text check (char_length(doing) <= 500),
  need text check (char_length(need) <= 500),
  ceo_call text check (ceo_call in ('refund', 'leaving', 'unhappy')),
  score_after smallint check (score_after between 0 and 10),
  change text check (char_length(change) <= 1000),
  finished_at timestamptz,
  finished_by uuid references public.profiles (id) on delete set null,
  stopped_why text check (char_length(stopped_why) <= 500)
);
create unique index if not exists client_rescues_one_open on public.client_rescues (client_id) where finished_at is null;

create table if not exists public.client_flags (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('score', 'waiting', 'quiet', 'unopened', 'behind', 'pay', 'unhappy')),
  key text not null check (char_length(key) <= 120),
  reason text not null check (char_length(reason) <= 500),
  raised_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  closed_why text check (char_length(closed_why) <= 300),
  unique (client_id, key)
);
create index if not exists client_flags_open on public.client_flags (client_id) where closed_at is null;

-- Things somebody has to do for one client that aren't one of the 12 stages' steps.
create table if not exists public.client_actions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null default 'agreed' check (kind in ('agreed', 'rescue', 'win', 'referral', 'ceo')),
  key text check (char_length(key) <= 60),
  rescue_id uuid references public.client_rescues (id) on delete cascade,
  call_id uuid references public.sales_calls (id) on delete set null,
  position smallint not null default 0,
  text text not null check (char_length(text) between 1 and 300),
  how text check (char_length(how) <= 1000),
  owner text not null default 'lead' check (owner in ('lead', 'videographer', 'ceo')),
  message_key text,
  due_at timestamptz,
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_actions_client on public.client_actions (client_id, created_at desc);
create index if not exists client_actions_open on public.client_actions (due_at) where done_at is null;
create unique index if not exists client_actions_referral_once on public.client_actions (client_id, key) where kind = 'referral';
create unique index if not exists client_actions_rescue_once on public.client_actions (rescue_id, key) where kind in ('rescue', 'ceo');

create table if not exists public.client_wins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  what text not null check (char_length(what) between 3 and 300),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_wins_client on public.client_wins (client_id, created_at desc);

create table if not exists public.client_reviews (
  client_id uuid primary key references public.clients (id) on delete cascade,
  asked_at timestamptz,
  reminded_at timestamptz,
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null
);

create table if not exists public.client_stories (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('renewal', 'case')),
  content jsonb not null default '{}' check (jsonb_typeof(content) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  shared_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'asked', 'yes', 'no')),
  permitted jsonb,
  permit_name text check (char_length(permit_name) <= 120),
  permit_at timestamptz,
  permit_words text check (char_length(permit_words) <= 2000),
  published_at timestamptz,
  published_id text check (char_length(published_id) <= 60),
  unique (client_id, kind)
);
comment on column public.client_stories.permitted is 'The exact words they said yes to. Change a word and we have to ask again.';

create table if not exists public.month_packs (
  client_id uuid not null references public.clients (id) on delete cascade,
  period_end date not null,
  report_id uuid references public.performance_reports (id) on delete set null,
  tries smallint not null default 0,
  tried_at timestamptz,
  problem text check (char_length(problem) <= 300),
  primary key (client_id, period_end)
);

create table if not exists public.message_moods (
  message_id uuid primary key references public.messages (id) on delete cascade,
  unhappy boolean not null default false,
  needs_answer boolean,
  by_ai boolean not null default false,
  checked_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- who sees what

do $$
declare t text;
begin
  foreach t in array array['app_opens', 'client_scores', 'client_rescues', 'client_flags', 'client_actions', 'client_wins', 'client_reviews', 'client_stories', 'month_packs', 'message_moods'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t not in ('app_opens', 'message_moods') then execute format('grant select on public.%I to authenticated', t); end if;
  end loop;
end $$;

drop policy if exists "client_scores: their team reads" on public.client_scores;
create policy "client_scores: their team reads" on public.client_scores for select using (public.can_see_client(client_id));
drop policy if exists "client_rescues: their lead reads" on public.client_rescues;
create policy "client_rescues: their lead reads" on public.client_rescues for select using (public.sales_sees(client_id));
-- Late payments are for the CEO only.
drop policy if exists "client_flags: their lead reads" on public.client_flags;
create policy "client_flags: their lead reads" on public.client_flags for select using (public.sales_sees(client_id) and (kind <> 'pay' or public.is_ceo_role()));
drop policy if exists "client_actions: their team reads" on public.client_actions;
create policy "client_actions: their team reads" on public.client_actions for select using (public.sales_sees(client_id) or (owner = 'videographer' and public.can_see_client(client_id)));
drop policy if exists "client_wins: their team reads" on public.client_wins;
create policy "client_wins: their team reads" on public.client_wins for select using (public.can_see_client(client_id));
drop policy if exists "client_reviews: their lead reads" on public.client_reviews;
create policy "client_reviews: their lead reads" on public.client_reviews for select using (public.sales_sees(client_id));
drop policy if exists "client_stories: their lead reads" on public.client_stories;
create policy "client_stories: their lead reads" on public.client_stories for select using (public.sales_sees(client_id));
drop policy if exists "month_packs: their lead reads" on public.month_packs;
create policy "month_packs: their lead reads" on public.month_packs for select using (public.sales_sees(client_id));

-- ---------------------------------------------------------------- small helpers

-- The end of today, or of the next working day when today is nearly over.
create or replace function public.happy_today(p_now timestamptz default now()) returns timestamptz
language sql stable security definer set search_path = public as $$
  select system_day_end(system_workday(case when p_now > system_day_end(d) - interval '2 hours' then d + 1 else d end, true)) from (select (p_now at time zone 'Europe/London')::date as d) x;
$$;

create or replace function public.happy_workdays(p_from date, p_n integer) returns date
language plpgsql stable security definer set search_path = public as $$
declare d date := p_from; i integer;
begin
  for i in 1..p_n loop d := system_workday(d + 1, true); end loop;
  return d;
end $$;

create or replace function public.happy_ceos(p_client uuid, p_key text, p_title text, p_body text) returns void
language sql security definer set search_path = public as $$
  select alert_add(p.id, p_key, 'client_at_risk', p_title, p_body, '/app/clients/' || p_client || '?tab=steps', true, null, p_client) from profiles p where p.role = 'ceo';
$$;

-- ---------------------------------------------------------------- the rescue plan

create or replace function public.rescue_fill(p_rescue uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r client_rescues; v_day timestamptz; v_d date;
begin
  select * into r from client_rescues where id = p_rescue and finished_at is null;
  if not found then return; end if;
  v_day := happy_today(r.started_at);
  v_d := (v_day at time zone 'Europe/London')::date;
  insert into client_actions (client_id, kind, key, rescue_id, position, text, how, owner, message_key, due_at)
    select r.client_id, 'rescue', c.key, r.id, c.position, c.text, c.hint, 'lead', case c.key when 'rs-3' then 'm32' when 'rs-5' then 'm33' end,
      case c.key when 'rs-5' then system_day_end(happy_workdays(v_d, 3)) when 'rs-6' then system_day_end(system_workday(v_d + 10, true)) when 'rs-7' then system_day_end(system_workday(v_d + 12, true)) else v_day end
    from system_checks c where c.list = 'rescue' and c.active and c.key in ('rs-1', 'rs-2', 'rs-3', 'rs-4', 'rs-5', 'rs-6', 'rs-7')
    on conflict do nothing;
end $$;

create or replace function public.rescue_begin(p_client uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_name text; w record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_client::text, 95));
  select name into v_name from clients where id = p_client;
  select id into v from client_rescues where client_id = p_client and finished_at is null;
  if v is not null then
    for w in select id from client_lead(p_client) id loop
      perform alert_add(w.id, 'risk-more:' || v || ':' || md5(p_reason), 'client_at_risk', v_name || ' needs you', 'Something else has come up. Open their rescue plan to see it.', '/app/clients/' || p_client || '?tab=steps', true, null, p_client);
    end loop;
    return v;
  end if;
  insert into client_rescues (client_id, reason, started_by) values (p_client, left(p_reason, 500), auth.uid()) returning id into v;
  perform rescue_fill(v);
  insert into client_activity (client_id, kind, summary, meta, actor_id) values (p_client, 'rescue', 'Rescue plan started', jsonb_build_object('rescue_id', v), auth.uid());
  for w in select id from client_lead(p_client) id union select id from profiles where role = 'ceo' loop
    perform alert_add(w.id, 'risk:' || v, 'client_at_risk', v_name || ' needs you', 'Their rescue plan has started. Open it to see why and what to do.', '/app/clients/' || p_client || '?tab=steps', true, null, p_client);
  end loop;
  return v;
end $$;

-- A warning. Each one is only ever raised once, so closing it is final.
create or replace function public.flag_raise(p_client uuid, p_kind text, p_key text, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into client_flags (client_id, kind, key, reason) values (p_client, p_kind, left(p_key, 120), left(p_reason, 500)) on conflict do nothing returning id into v;
  if v is null then return false; end if;
  if p_kind = 'pay' then
    perform happy_ceos(p_client, 'pay:' || v, (select name from clients where id = p_client) || ' needs you', 'Open their page to see why.');
  else
    perform rescue_begin(p_client, p_reason);
  end if;
  return true;
end $$;

-- What caused it has gone away by itself.
create or replace function public.flag_clear(p_client uuid, p_kind text, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  update client_flags set closed_at = now(), closed_why = p_why where client_id = p_client and kind = p_kind and closed_at is null;
  if not found or p_kind = 'pay' then return; end if;
  if exists (select 1 from client_flags where client_id = p_client and closed_at is null and kind <> 'pay') then return; end if;
  -- Nobody has started on it, and there's nothing left to fix.
  select r.id into v from client_rescues r where r.client_id = p_client and r.finished_at is null and r.started_by is null and r.ceo_call is null
    and not exists (select 1 from client_actions a where a.rescue_id = r.id and a.done_at is not null);
  if v is not null then
    update client_rescues set finished_at = now(), stopped_why = 'It sorted itself: ' || p_why where id = v;
    delete from client_actions where rescue_id = v and done_at is null;
  end if;
end $$;

create or replace function public.rescue_ceo_needed(p_rescue uuid, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare r client_rescues; c system_checks;
begin
  update client_rescues set ceo_call = p_why where id = p_rescue and finished_at is null returning * into r;
  if not found then return; end if;
  select * into c from system_checks where key = 'rs-ceo';
  insert into client_actions (client_id, kind, key, rescue_id, position, text, how, owner, due_at)
    values (r.client_id, 'ceo', 'rs-ceo', r.id, 99, coalesce(c.text, 'Call them.'), c.hint, 'ceo', happy_today()) on conflict do nothing;
  perform happy_ceos(r.client_id, 'risk-ceo:' || p_rescue, (select name from clients where id = r.client_id) || ': please call them', 'Their client lead has done what they can. This one needs you.');
end $$;

create or replace function public.rescue_mine(p_rescue uuid) returns public.client_rescues
language plpgsql security definer set search_path = public as $$
declare r client_rescues;
begin
  select * into r from client_rescues where id = p_rescue for update;
  if not found or not public.sales_sees(r.client_id) then raise exception 'That rescue plan isn''t there any more.'; end if;
  if r.finished_at is not null then raise exception 'That rescue plan is already finished.'; end if;
  return r;
end $$;

create or replace function public.rescue_start(p_client uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say what''s wrong in a few words.'; end if;
  return rescue_begin(p_client, trim(p_reason));
end $$;

create or replace function public.rescue_ask_ceo(p_rescue uuid, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare r client_rescues;
begin
  r := rescue_mine(p_rescue);
  if p_why not in ('refund', 'leaving', 'unhappy') then raise exception 'Pick a reason.'; end if;
  perform rescue_ceo_needed(p_rescue, p_why);
end $$;

create or replace function public.rescue_stop(p_rescue uuid, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare r client_rescues;
begin
  r := rescue_mine(p_rescue);
  if char_length(trim(coalesce(p_why, ''))) < 3 then raise exception 'Say why it isn''t needed.'; end if;
  update client_rescues set finished_at = now(), finished_by = auth.uid(), stopped_why = left(trim(p_why), 500) where id = p_rescue;
  delete from client_actions where rescue_id = p_rescue and done_at is null;
  update client_flags set closed_at = now(), closed_by = auth.uid(), closed_why = left(trim(p_why), 300) where client_id = r.client_id and closed_at is null and kind <> 'pay';
  insert into client_activity (client_id, kind, summary, meta, actor_id) values (r.client_id, 'rescue', 'Rescue plan stopped: ' || left(trim(p_why), 200), jsonb_build_object('rescue_id', p_rescue), auth.uid());
  update client_steps x set due_at = due_at from system_steps y where y.id = x.step_id and y.key in ('s12-review', 's12-review2') and x.client_id = r.client_id and x.done_at is null;
  if not public.is_ceo_role() then
    perform happy_ceos(r.client_id, 'risk-stop:' || p_rescue, (select name from clients where id = r.client_id) || ': rescue plan stopped', 'Open their page to see why.');
  end if;
end $$;

-- One step of the plan, with what that step has to write down.
create or replace function public.rescue_save(p_step uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare a client_actions; r client_rescues; v text; n integer; d date; t date := (now() at time zone 'Europe/London')::date; v_name text;
begin
  select * into a from client_actions where id = p_step and kind = 'rescue';
  if not found then raise exception 'That step isn''t there any more.'; end if;
  r := rescue_mine(a.rescue_id);
  if a.key = 'rs-1' then
    v := left(trim(coalesce(p ->> 'words', '')), 4000);
    if char_length(v) < 3 then raise exception 'Write what they said, in their words.'; end if;
    update client_rescues set their_words = v where id = r.id;
  elsif a.key = 'rs-2' then
    v := left(trim(coalesce(p ->> 'wrong', '')), 1000);
    if char_length(v) < 3 then raise exception 'Write what we got wrong.'; end if;
    update client_rescues set wrong = v where id = r.id;
  elsif a.key = 'rs-3' then
    v := left(trim(coalesce(p ->> 'fix', '')), 1000);
    d := nullif(p ->> 'by', '')::date;
    if char_length(v) < 3 then raise exception 'Write the one fix.'; end if;
    if d is null or d < t or d > happy_workdays(t, 3) then raise exception 'Pick a day within 3 working days: by % at the latest.', to_char(happy_workdays(t, 3), 'FMDay FMDD Mon'); end if;
    update client_rescues set fix = v, fix_by = d where id = r.id;
    update client_actions set due_at = system_day_end(d) where rescue_id = r.id and key = 'rs-5' and done_at is null;
  elsif a.key = 'rs-4' then
    if char_length(trim(coalesce(p ->> 'what', ''))) < 3 or char_length(trim(coalesce(p ->> 'doing', ''))) < 3 or char_length(trim(coalesce(p ->> 'need', ''))) < 2 then raise exception 'Fill in all three lines.'; end if;
    update client_rescues set what = left(trim(p ->> 'what'), 500), doing = left(trim(p ->> 'doing'), 500), need = left(trim(p ->> 'need'), 500) where id = r.id;
    select name into v_name from clients where id = r.client_id;
    perform happy_ceos(r.client_id, 'risk-lines:' || r.id, v_name || ': what happened, in three lines', 'Open their page to read it.');
  elsif a.key = 'rs-5' then
    if r.fix is null then raise exception 'Agree the fix first (step 3).'; end if;
    if coalesce(p ->> 'right', '') = 'no' then
      perform rescue_ceo_needed(r.id, 'unhappy');
    elsif coalesce(p ->> 'right', '') <> 'yes' then
      raise exception 'Check with them first: is it right now?';
    end if;
    update client_actions set due_at = system_day_end(system_workday(t + 7, true)) where rescue_id = r.id and key = 'rs-6' and done_at is null;
    update client_actions set due_at = system_day_end(system_workday(t + 9, true)) where rescue_id = r.id and key = 'rs-7' and done_at is null;
  elsif a.key = 'rs-6' then
    if coalesce(p ->> 'score', '') !~ '^(\d|10)$' then raise exception 'Pick their score.'; end if;
    n := (p ->> 'score')::integer;
    insert into client_scores (client_id, score, words, kind, added_by) values (r.client_id, n, nullif(left(trim(p ->> 'words'), 2000), ''), 'rescue', auth.uid());
    update client_rescues set score_after = n where id = r.id;
    if n <= 6 then perform rescue_ceo_needed(r.id, 'unhappy'); end if;
  elsif a.key = 'rs-7' then
    v := left(trim(coalesce(p ->> 'change', '')), 1000);
    if char_length(v) < 3 then raise exception 'Write what we''ll change.'; end if;
    update client_rescues set change = v where id = r.id;
  end if;
  update client_actions set done_at = coalesce(done_at, now()), done_by = coalesce(done_by, auth.uid()) where id = p_step;
  if not exists (select 1 from client_actions where rescue_id = r.id and done_at is null) then perform rescue_done(r.id); end if;
end $$;

create or replace function public.rescue_done(p_rescue uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r client_rescues;
begin
  update client_rescues set finished_at = now(), finished_by = auth.uid() where id = p_rescue and finished_at is null returning * into r;
  if not found then return; end if;
  update client_flags set closed_at = now(), closed_by = auth.uid(), closed_why = 'The rescue plan was finished' where client_id = r.client_id and closed_at is null and kind <> 'pay';
  insert into client_activity (client_id, kind, summary, meta, actor_id) values (r.client_id, 'rescue', 'Rescue plan finished', jsonb_build_object('rescue_id', p_rescue), auth.uid());
  -- The review ask was waiting for this.
  update client_steps x set due_at = due_at from system_steps y where y.id = x.step_id and y.key in ('s12-review', 's12-review2') and x.client_id = r.client_id and x.done_at is null;
end $$;

-- ---------------------------------------------------------------- agreed actions

create or replace function public.action_tick(p_action uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a client_actions; v_role text := public.current_role();
begin
  select * into a from client_actions where id = p_action for update;
  if not found or not (public.sales_sees(a.client_id) or (a.owner = 'videographer' and public.can_see_client(a.client_id))) then raise exception 'That isn''t there any more.'; end if;
  if a.kind = 'rescue' then raise exception 'Fill this one in on their page.'; end if;
  if a.owner = 'ceo' and v_role <> 'ceo' then raise exception 'Only the CEO can tick this one.'; end if;
  update client_actions set done_at = case when p_done then coalesce(done_at, now()) end, done_by = case when p_done then coalesce(done_by, auth.uid()) end where id = p_action;
  if p_done and a.rescue_id is not null and not exists (select 1 from client_actions where rescue_id = a.rescue_id and done_at is null) then perform rescue_done(a.rescue_id); end if;
end $$;

create or replace function public.action_put(p_client uuid, p_text text, p_owner text, p_due date, p_call uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_text text := left(trim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')), 300); w record;
begin
  if char_length(v_text) < 3 then raise exception 'Write what''s been agreed.'; end if;
  if p_owner not in ('lead', 'videographer', 'ceo') then raise exception 'Say who does it.'; end if;
  if p_due is null then raise exception 'Every action needs a date: %', v_text; end if;
  insert into client_actions (client_id, kind, text, owner, due_at, call_id, created_by) values (p_client, 'agreed', v_text, p_owner, system_day_end(p_due), p_call, auth.uid()) returning id into v;
  for w in select id from profiles where role = 'ceo' and p_owner = 'ceo' union select videographer_id from client_systems where client_id = p_client and p_owner = 'videographer' and videographer_id is not null union select id from client_lead(p_client) id where p_owner = 'lead' loop
    perform alert_add(w.id, 'action:' || v, 'action_new', 'For you: ' || v_text, (select name from clients where id = p_client), case when p_owner = 'videographer' then '/app/my-clients/' || p_client else '/app/clients/' || p_client || '?tab=steps' end, true, null, p_client);
  end loop;
  return v;
end $$;

create or replace function public.action_add(p_client uuid, p_text text, p_owner text, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  return action_put(p_client, p_text, p_owner, p_due, null);
end $$;

create or replace function public.action_remove(p_action uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from client_actions where id = p_action and kind <> 'rescue' and kind <> 'ceo' and done_at is null and public.sales_sees(client_id);
  if not found then raise exception 'That can''t be taken off.'; end if;
end $$;

-- ---------------------------------------------------------------- scores and wins

create or replace function public.win_ask(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c system_checks;
begin
  -- One ask at a time, and not again within two months.
  if exists (select 1 from client_actions where client_id = p_client and key = 'win-ask' and (done_at is null or done_at > now() - interval '60 days'))
    or exists (select 1 from client_messages m join system_messages s on s.id = m.message_id where m.client_id = p_client and s.key = 'm37' and m.sent_at > now() - interval '60 days')
    or exists (select 1 from client_rescues where client_id = p_client and finished_at is null) then return; end if;
  select * into c from system_checks where key = 'win-ask' and active;
  if not found then return; end if;
  insert into client_actions (client_id, kind, key, position, text, how, message_key, due_at) values (p_client, 'win', 'win-ask', 2, c.text, c.hint, 'm37', system_day_end(happy_workdays((now() at time zone 'Europe/London')::date, 2)));
end $$;

create or replace function public.client_scores_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_last smallint;
begin
  perform system_tell(new.client_id, case new.kind when 'day14' then 's10-day14' when 'day30' then 's10-day30' when 'monthly' then 's11-score' else '-' end, 'They said ' || new.score || ' out of 10');
  select score into v_last from client_scores where client_id = new.client_id and id <> new.id and (asked_on, created_at) <= (new.asked_on, new.created_at) order by asked_on desc, created_at desc limit 1;
  insert into client_activity (client_id, kind, summary, meta, actor_id) values (new.client_id, 'score', 'Happiness score: ' || new.score || ' out of 10', jsonb_build_object('score_id', new.id), new.added_by);
  if new.score <= 6 then
    perform flag_raise(new.client_id, 'score', 'score:' || new.id, 'They gave us ' || new.score || ' out of 10.');
  elsif v_last is not null and v_last - new.score >= 2 then
    perform flag_raise(new.client_id, 'score', 'score:' || new.id, 'Their score dropped from ' || v_last || ' to ' || new.score || '.');
  elsif new.score >= 9 then
    perform win_ask(new.client_id);
  end if;
  return new;
end $$;
drop trigger if exists client_scores_added on public.client_scores;
create trigger client_scores_added after insert on public.client_scores for each row execute function public.client_scores_added();

create or replace function public.score_add(p_client uuid, p_score integer, p_words text, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if p_score is null or p_score not between 0 and 10 then raise exception 'Pick a score out of 10.'; end if;
  if p_kind not in ('day14', 'day30', 'monthly', 'other') then raise exception 'Say when you asked.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text, 951));
  select id into v from client_scores where client_id = p_client and score = p_score and kind = p_kind and added_by = auth.uid() and created_at > now() - interval '1 minute';
  if v is not null then return v; end if;
  insert into client_scores (client_id, score, words, kind, added_by) values (p_client, p_score, nullif(left(trim(p_words), 2000), ''), p_kind, auth.uid()) returning id into v;
  update clients set last_contacted_at = now() where id = p_client;
  return v;
end $$;

-- Typed the wrong number: takes the score off, with the warning it caused.
create or replace function public.score_remove(p_score uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s client_scores;
begin
  select * into s from client_scores where id = p_score;
  if not found or not public.sales_sees(s.client_id) then raise exception 'That score isn''t there any more.'; end if;
  if not public.is_ceo_role() and (s.added_by is distinct from auth.uid() or s.created_at < now() - interval '1 day') then raise exception 'Only the CEO can take off an older score.'; end if;
  delete from client_scores where id = p_score;
  delete from client_activity where client_id = s.client_id and kind = 'score' and meta ->> 'score_id' = p_score::text;
  if exists (select 1 from client_flags where client_id = s.client_id and key = 'score:' || p_score and closed_at is null) then
    update client_flags set closed_at = now(), closed_by = auth.uid(), closed_why = 'The score was typed wrong' where client_id = s.client_id and key = 'score:' || p_score;
    if not exists (select 1 from client_flags where client_id = s.client_id and closed_at is null and kind <> 'pay') then
      update client_rescues r set finished_at = now(), finished_by = auth.uid(), stopped_why = 'The score was typed wrong' where r.client_id = s.client_id and r.finished_at is null and not exists (select 1 from client_actions a where a.rescue_id = r.id and a.done_at is not null);
      delete from client_actions a using client_rescues r where a.rescue_id = r.id and r.client_id = s.client_id and r.stopped_why = 'The score was typed wrong' and a.done_at is null;
    end if;
  end if;
end $$;

create or replace function public.win_add(p_client uuid, p_what text) returns void
language plpgsql security definer set search_path = public as $$
declare c system_checks;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if char_length(trim(coalesce(p_what, ''))) < 3 then raise exception 'Say what went well.'; end if;
  insert into client_wins (client_id, what, added_by) values (p_client, left(trim(p_what), 300), auth.uid());
  insert into client_activity (client_id, kind, summary, actor_id) values (p_client, 'win', 'Win: ' || left(trim(p_what), 250), auth.uid());
  select * into c from system_checks where key = 'win-call' and active;
  if found and not exists (select 1 from client_actions where client_id = p_client and key = 'win-call' and done_at is null) then
    insert into client_actions (client_id, kind, key, position, text, how, due_at) values (p_client, 'win', 'win-call', 1, c.text, c.hint, happy_today());
  end if;
  perform win_ask(p_client);
end $$;

-- ---------------------------------------------------------------- reviews: everyone, once, with nothing in return

create or replace function public.review_words_ok(p_text text) returns boolean
language sql immutable as $$
  select coalesce(p_text, '') !~* '(discount|voucher|gift|reward|prize|freebie|money off|% ?off|£|in return|(5|five)[ -]?stars?|thank_you_gift)';
$$;

create or replace function public.review_message(p_message uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from system_messages m where m.id = p_message and (m.key in ('m34', 'm35', 'm36') or exists (select 1 from system_steps y where y.id = any (m.steps) and y.key in ('s12-review', 's12-review2'))));
$$;

create or replace function public.review_words_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.key in ('m34', 'm35', 'm36') or exists (select 1 from system_steps y where y.id = any (new.steps) and y.key in ('s12-review', 's12-review2'))) and not review_words_ok(coalesce(new.subject, '') || ' ' || new.body) then
    raise exception 'A review message can''t offer anything or ask for 5 stars. Google removes reviews for that.';
  end if;
  return new;
end $$;
drop trigger if exists review_words_guard on public.system_messages;
create trigger review_words_guard before insert or update on public.system_messages for each row execute function public.review_words_guard();

-- Why a review message can't go to this client right now, or nothing if it can. Asked before an email leaves, and again when it's saved.
create or replace function public.message_check(p_client uuid, p_message uuid, p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_key text; r client_reviews;
begin
  if p_message is null or not review_message(p_message) then return null; end if;
  if auth.uid() is not null and not public.can_see_client(p_client) then return 'You can''t open this client.'; end if;
  if public.current_role()::text = 'videographer' then return 'Their client lead sends this one.'; end if;
  select key into v_key from system_messages where id = p_message;
  if not review_words_ok(p_text) then return 'A review message can''t offer anything or ask for 5 stars. Google removes reviews for that.'; end if;
  if v_key = 'm36' then return null; end if;
  select * into r from client_reviews where client_id = p_client;
  if r.done_at is not null then return 'They''ve already left a review.'; end if;
  if exists (select 1 from client_rescues where client_id = p_client and finished_at is null) then return 'Put things right first. Finish their rescue plan, then ask.'; end if;
  if v_key = 'm35' and r.reminded_at is not null then return 'They''ve had their one reminder. Leave it there.'; end if;
  if v_key = 'm35' and r.asked_at is null then return 'Ask them first. This is the reminder.'; end if;
  if v_key = 'm34' and r.asked_at is not null and r.asked_at < now() - interval '1 minute' then return 'They''ve already been asked. There''s one reminder, a week later.'; end if;
  return null;
end $$;

create or replace function public.review_send_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := message_check(new.client_id, new.message_id, coalesce(new.subject, '') || ' ' || new.body);
begin
  if v is not null then raise exception '%', v; end if;
  return new;
end $$;
drop trigger if exists review_send_guard on public.client_messages;
create trigger review_send_guard before insert on public.client_messages for each row execute function public.review_send_guard();

-- Keeps the two review steps in line: paused while we're putting something right, the reminder a week after the ask.
create or replace function public.review_steps() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_key text; r client_reviews; v_open boolean; v_fixed timestamptz;
begin
  select key into v_key from system_steps where id = new.step_id;
  if v_key is null or v_key not in ('s12-review', 's12-review2') then return new; end if;
  select * into r from client_reviews where client_id = new.client_id;
  v_open := exists (select 1 from client_rescues where client_id = new.client_id and finished_at is null);
  if tg_op = 'UPDATE' and new.done_at is not null and old.done_at is null and new.auto_why is null and auth.uid() is not null then
    if v_open then raise exception 'Put things right first. Finish their rescue plan, then ask.'; end if;
    if v_key = 's12-review2' and r.asked_at is null then raise exception 'Ask them first. This is the reminder.'; end if;
  end if;
  if new.done_at is not null or new.skipped_at is not null then return new; end if;
  if v_open then
    new.due_at := null;
  elsif v_key = 's12-review2' then
    new.due_at := case when r.asked_at is null or r.done_at is not null then null else system_day_end(system_workday((r.asked_at at time zone 'Europe/London')::date + 7, true)) end;
  else
    -- Fixed something? Give them two working days before asking.
    select max(finished_at) into v_fixed from client_rescues where client_id = new.client_id and stopped_why is null;
    if new.due_at is null then
      select system_due(y.due, g, cs) into new.due_at from system_steps y, client_stage_runs g, client_systems cs where y.id = new.step_id and g.id = new.run_id and cs.client_id = new.client_id;
    end if;
    if v_fixed is not null then new.due_at := greatest(new.due_at, system_day_end(happy_workdays((v_fixed at time zone 'Europe/London')::date, 2))); end if;
  end if;
  return new;
end $$;
drop trigger if exists review_steps on public.client_steps;
create trigger review_steps before insert or update on public.client_steps for each row execute function public.review_steps();

create or replace function public.review_steps_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  if (new.done_at is null) = (old.done_at is null) then return new; end if;
  select key into v_key from system_steps where id = new.step_id;
  if v_key = 's12-review' then
    if new.done_at is not null then
      insert into client_reviews (client_id, asked_at) values (new.client_id, new.done_at) on conflict (client_id) do update set asked_at = coalesce(client_reviews.asked_at, excluded.asked_at);
    else
      update client_reviews set asked_at = null where client_id = new.client_id and done_at is null and reminded_at is null;
    end if;
    update client_steps x set due_at = due_at from system_steps y where y.id = x.step_id and y.key = 's12-review2' and x.client_id = new.client_id and x.done_at is null;
  elsif v_key = 's12-review2' and new.auto_why is null then
    update client_reviews set reminded_at = new.done_at where client_id = new.client_id;
  end if;
  return new;
end $$;
drop trigger if exists review_steps_after on public.client_steps;
create trigger review_steps_after after update of done_at on public.client_steps for each row execute function public.review_steps_after();

-- The message went out from the messages list rather than the step.
create or replace function public.review_sent() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  select key into v_key from system_messages where id = new.message_id;
  if v_key = 'm34' then
    insert into client_reviews (client_id, asked_at) values (new.client_id, new.sent_at) on conflict (client_id) do update set asked_at = coalesce(client_reviews.asked_at, excluded.asked_at);
    if new.step_id is null then perform system_tell(new.client_id, 's12-review', 'The message was sent'); end if;
  elsif v_key = 'm35' then
    insert into client_reviews (client_id, reminded_at) values (new.client_id, new.sent_at) on conflict (client_id) do update set reminded_at = excluded.reminded_at;
    if new.step_id is null then perform system_tell(new.client_id, 's12-review2', 'The message was sent'); end if;
  end if;
  -- An action that was waiting for this message.
  if v_key is not null then
    update client_actions set done_at = now(), done_by = new.sent_by where client_id = new.client_id and message_key = v_key and done_at is null and kind in ('win', 'referral');
  end if;
  return new;
end $$;
drop trigger if exists review_sent on public.client_messages;
create trigger review_sent after insert on public.client_messages for each row execute function public.review_sent();

create or replace function public.review_done(p_client uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  insert into client_reviews (client_id, done_at, done_by) values (p_client, case when p_done then now() end, auth.uid())
    on conflict (client_id) do update set done_at = case when p_done then coalesce(client_reviews.done_at, now()) end, done_by = auth.uid();
  if p_done then
    perform system_tell(p_client, 's12-review', 'They left a review');
    perform system_tell(p_client, 's12-review2', 'They left a review');
    insert into client_activity (client_id, kind, summary, actor_id) values (p_client, 'review', 'They left a Google review', auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------- referrals

create or replace function public.referral_code(p_client uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not public.sales_sees(p_client) then return null; end if;
  select refer_code into v from client_systems where client_id = p_client;
  if v is null then
    v := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    update client_systems set refer_code = v where client_id = p_client and refer_code is null returning refer_code into v;
    if v is null then select refer_code into v from client_systems where client_id = p_client; end if;
  end if;
  return v;
end $$;

-- The enquiry form was opened from a client's own link.
create or replace function public.referral_arrived(p_lead uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid; v_who text;
begin
  select cs.client_id, coalesce(nullif(trim(c.contact_name), ''), c.name) into v, v_who from client_systems cs join clients c on c.id = cs.client_id where cs.refer_code = p_code and p_code is not null;
  if v is null or v = p_lead then return; end if;
  perform system_sync(p_lead);
  update client_systems set how_came = 'referred', referred_by = coalesce(referred_by, left(v_who, 200)), referred_by_client = v where client_id = p_lead;
  perform system_sync(p_lead);
end $$;

create or replace function public.referral_set(p_client uuid, p_from uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t change this.'; end if;
  if p_from = p_client then raise exception 'They can''t refer themselves.'; end if;
  if p_from is not null and not public.can_see_client(p_from) then raise exception 'You can''t open that client.'; end if;
  update client_systems set referred_by_client = p_from,
    how_came = case when p_from is not null then 'referred' else how_came end,
    referred_by = case when p_from is not null then coalesce(nullif(trim(referred_by), ''), (select left(coalesce(nullif(trim(contact_name), ''), name), 200) from clients where id = p_from)) else referred_by end
    where client_id = p_client;
  perform system_sync(p_client);
end $$;

-- ---------------------------------------------------------------- the monthly meeting

create or replace function public.sales_call_start(p_client uuid, p_call text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if p_call not in ('discovery', 'meeting', 'kickoff', 'monthly') then raise exception 'Pick a call.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text || auth.uid()::text, 90));
  select id into v_id from sales_calls where client_id = p_client and call = p_call and started_by = auth.uid() and finished_at is null and started_at > now() - interval '3 hours' order by started_at desc limit 1;
  if v_id is null then
    insert into sales_calls (client_id, call, started_by) values (p_client, p_call, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.monthly_finish(p_call uuid, p_score integer, p_words text, p_actions jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare c sales_calls; a jsonb; n integer := 0;
begin
  select * into c from sales_calls where id = p_call for update;
  if not found or c.call <> 'monthly' or not public.sales_sees(c.client_id) then raise exception 'That meeting isn''t there any more.'; end if;
  if c.finished_at is not null then return 'done'; end if;
  if p_score is not null and p_score not between 0 and 10 then raise exception 'Pick a score out of 10.'; end if;
  if jsonb_array_length(coalesce(p_actions, '[]')) > 20 then raise exception 'That''s a lot of actions. Keep it to 20.'; end if;
  for a in select * from jsonb_array_elements(coalesce(p_actions, '[]')) loop
    perform action_put(c.client_id, a ->> 'text', a ->> 'owner', nullif(a ->> 'due', '')::date, p_call);
    n := n + 1;
  end loop;
  update sales_calls set finished_at = now(), outcome = 'done' where id = p_call;
  insert into client_activity (client_id, kind, summary, meta, actor_id) values (c.client_id, 'sales_call', 'Monthly meeting finished' || case when n > 0 then ', ' || n || case n when 1 then ' thing agreed' else ' things agreed' end else '' end, jsonb_build_object('sales_call_id', p_call), auth.uid());
  update clients set last_contacted_at = now() where id = c.client_id;
  perform system_tell(c.client_id, 's11-meeting', 'The meeting was run in call mode');
  perform system_tell(c.client_id, 's11-promised', 'It''s part of the meeting');
  if p_score is not null then
    insert into client_scores (client_id, score, words, kind, call_id, added_by) values (c.client_id, p_score, nullif(left(trim(p_words), 2000), ''), 'monthly', p_call, auth.uid());
  end if;
  return 'done';
end $$;

-- ---------------------------------------------------------------- the renewal story and the case study

create or replace function public.story_save(p_client uuid, p_kind text, p_content jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s client_stories;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if p_kind not in ('renewal', 'case') or jsonb_typeof(p_content) <> 'object' or length(p_content::text) > 30000 then raise exception 'That couldn''t be saved.'; end if;
  select * into s from client_stories where client_id = p_client and kind = p_kind for update;
  if found and s.content = p_content then return; end if;
  if s.published_at is not null then raise exception 'It''s on the enquiry page. Take it off first, then change it.'; end if;
  insert into client_stories (client_id, kind, content, updated_by) values (p_client, p_kind, p_content, auth.uid())
    -- Their yes was to the old words, so changing any means asking again.
    on conflict (client_id, kind) do update set content = excluded.content, updated_at = now(), updated_by = auth.uid(), status = 'draft', permitted = null, permit_name = null, permit_at = null, permit_words = null,
      shared_at = case when p_kind = 'renewal' then client_stories.shared_at end;
end $$;

create or replace function public.story_share(p_client uuid, p_kind text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s client_stories; w record;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  select * into s from client_stories where client_id = p_client and kind = p_kind for update;
  if not found then raise exception 'Save it first.'; end if;
  if s.published_at is not null then raise exception 'It''s already on the enquiry page.'; end if;
  if p_kind = 'case' and s.status = 'yes' then raise exception 'They''ve already said yes.'; end if;
  update client_stories set shared_at = case when p_on then now() end, status = case when p_kind = 'case' then case when p_on then 'asked' else 'draft' end else status end where id = s.id;
  if p_on then
    for w in select id from profiles where role = 'client' and client_id = p_client loop
      perform alert_add(w.id, 'story:' || s.id || ':' || md5(s.content::text), case p_kind when 'case' then 'case_ask' else 'story_ready' end, case p_kind when 'case' then 'Can we share your story?' else 'Your story so far' end, case p_kind when 'case' then 'Have a read. Nobody sees it unless you say yes.' else 'Where you started and what''s changed.' end, '/app/portal/story/' || p_kind, false, null, p_client);
    end loop;
  end if;
end $$;

-- What the client is allowed to read: only what's been shared with them, and never our notes on it.
create or replace function public.my_story(p_kind text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('content', s.content, 'status', s.status, 'name', s.permit_name, 'at', s.permit_at, 'live', s.published_at is not null)
    from client_stories s where s.client_id = public.current_client_id() and public.current_role() = 'client' and s.kind = p_kind and s.shared_at is not null;
$$;

create or replace function public.case_answer(p_yes boolean, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare s client_stories; w record; v_name text; v_live text;
begin
  if public.current_role() is distinct from 'client' then raise exception 'Only the client can answer this.'; end if;
  select * into s from client_stories where client_id = public.current_client_id() and kind = 'case' and shared_at is not null for update;
  if not found then raise exception 'That isn''t there any more.'; end if;
  if p_yes and char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Type your name so we have your permission in writing.'; end if;
  v_live := s.published_id;
  update client_stories set status = case when p_yes then 'yes' else 'no' end, permitted = case when p_yes then content end, permit_name = case when p_yes then left(trim(p_name), 120) end,
    permit_at = case when p_yes then now() end, permit_words = null, published_at = case when p_yes then published_at end, published_id = case when p_yes then published_id end where id = s.id;
  select name into v_name from clients where id = s.client_id;
  insert into client_activity (client_id, kind, summary, actor_id) values (s.client_id, 'case', case when p_yes then 'They gave written permission for the case study' else 'They said no to the case study' end, auth.uid());
  if p_yes then perform system_tell(s.client_id, 's12-case', 'They gave written permission'); end if;
  for w in select id from client_lead(s.client_id) id union select id from profiles where role = 'ceo' loop
    perform alert_add(w.id, 'case:' || s.id || ':' || p_yes || ':' || md5(s.content::text), 'case_answer', case when p_yes then v_name || ' said yes to the case study' else v_name || ' would rather not do the case study' end, null, '/app/clients/' || s.client_id || '/story/case', true, null, s.client_id);
  end loop;
  -- The app takes it off the enquiry page with this.
  return case when p_yes then null else v_live end;
end $$;

-- They said yes by email or message instead: their exact words are kept.
create or replace function public.case_written(p_client uuid, p_name text, p_words text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 or char_length(trim(coalesce(p_words, ''))) < 10 then raise exception 'Paste the message where they said yes, and who sent it.'; end if;
  update client_stories set status = 'yes', permitted = content, permit_name = left(trim(p_name), 120), permit_at = now(), permit_words = left(trim(p_words), 2000) where client_id = p_client and kind = 'case' and content ->> 'title' is not null;
  if not found then raise exception 'Save the case study first.'; end if;
  insert into client_activity (client_id, kind, summary, actor_id) values (p_client, 'case', 'Written permission for the case study was added', auth.uid());
  perform system_tell(p_client, 's12-case', 'We have their written permission');
end $$;

-- Only what they said yes to, word for word.
create or replace function public.case_publish(p_client uuid, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s client_stories;
begin
  if not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager can put it on the page.'; end if;
  select * into s from client_stories where client_id = p_client and kind = 'case' for update;
  if not found or (p_id is not null and (s.status <> 'yes' or s.permitted is distinct from s.content)) then raise exception 'We need their written permission first.'; end if;
  update client_stories set published_at = case when p_id is not null then now() end, published_id = p_id where id = s.id;
  return s.content || jsonb_build_object('was', s.published_id);
end $$;

-- ---------------------------------------------------------------- what the CRM watches

create or replace function public.app_opened() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.current_role() is distinct from 'client' then return; end if;
  insert into app_opens (user_id) values (auth.uid()) on conflict (user_id) do update set opened_at = now() where app_opens.opened_at < now() - interval '30 minutes';
end $$;

-- Every few minutes. Raises a warning when something's wrong and clears it when it isn't.
create or replace function public.happy_due(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare c record; m record; w record; s system_settings; k system_checks; l timestamp := p_now at time zone 'Europe/London'; d date := l::date; v_last timestamptz; v_known timestamptz; n integer; v_first record;
begin
  if not pg_try_advisory_xact_lock(9500095) then return; end if;
  select * into s from system_settings limit 1;
  if not found then return; end if;

  for c in select x.id, x.name, x.stage, cs.ended from clients x left join client_systems cs on cs.client_id = x.id where x.stage = 'active' and x.internal_kind is null and cs.ended is null loop
    -- They've written twice or more and nobody has answered.
    select max(t) into v_last from (
      select max(q.created_at) as t from messages q join message_threads h on h.id = q.thread_id where h.client_id = c.id and q.sender_role is distinct from 'client' and q.created_at <= p_now
      union all select max(q.sent_at) from client_messages q join system_messages y on y.id = q.message_id where q.client_id = c.id and not y.other_person and q.sent_at <= p_now) z;
    select count(*) as n, min(q.created_at) as at into v_first from messages q join message_threads h on h.id = q.thread_id left join message_moods mm on mm.message_id = q.id
      where h.client_id = c.id and q.sender_role = 'client' and q.created_at > greatest(coalesce(v_last, '-infinity'), s.happy_since) and q.created_at <= p_now and mm.needs_answer is distinct from false;
    if v_first.n >= 2 and system_add_hours(v_first.at, 1) <= p_now then
      perform flag_raise(c.id, 'waiting', 'waiting:' || to_char(v_first.at, 'YYYYMMDDHH24MISS'), 'They''ve sent ' || v_first.n || ' messages and nobody has answered.');
    elsif v_first.n = 0 then
      perform flag_clear(c.id, 'waiting', 'we answered them.');
    end if;

    -- We've asked them two things, on different days, and heard nothing for two days.
    select max(q.created_at) into v_last from messages q join message_threads h on h.id = q.thread_id where h.client_id = c.id and q.sender_role = 'client' and q.created_at <= p_now;
    select count(distinct (q.created_at at time zone 'Europe/London')::date) as n, min(q.created_at) as at, max(q.created_at) as recent into v_first from messages q join message_threads h on h.id = q.thread_id
      where h.client_id = c.id and q.sender_role is distinct from 'client' and q.body like '%?%' and q.created_at > greatest(coalesce(v_last, '-infinity'), s.happy_since) and q.created_at <= p_now;
    if v_first.n >= 2 and v_first.recent < p_now - interval '2 days' then
      perform flag_raise(c.id, 'quiet', 'quiet:' || to_char(v_first.at, 'YYYYMMDDHH24MISS'), 'They haven''t answered our last ' || v_first.n || ' questions.');
    elsif v_first.n = 0 then
      perform flag_clear(c.id, 'quiet', 'they answered us.');
    end if;

    -- Three weeks without opening the app.
    select count(*), max(greatest(o.opened_at, u.last_sign_in_at)), max(greatest(o.opened_at, u.last_sign_in_at, p.created_at, s.happy_since)) into n, v_known, v_last
      from profiles p join auth.users u on u.id = p.id left join app_opens o on o.user_id = p.id where p.role = 'client' and p.client_id = c.id;
    if n > 0 and v_last < p_now - interval '21 days' then
      perform flag_raise(c.id, 'unopened', 'unopened:' || to_char(v_last, 'YYYYMMDD'), case when v_known is null then 'They''ve never opened their app.' else 'They haven''t opened their app for over 3 weeks.' end);
    elsif n > 0 then
      perform flag_clear(c.id, 'unopened', 'they opened the app.');
    end if;

    -- A payment past its date. The CEO only.
    for m in select i.id, i.due_date from invoices i where i.client_id = c.id and i.status = 'sent' and i.paid_at is null and i.due_date < d loop
      perform flag_raise(c.id, 'pay', 'pay:' || m.id, 'A payment is late. It was due on ' || to_char(m.due_date, 'FMDD Mon') || '.');
    end loop;
    update client_flags f set closed_at = now(), closed_why = 'it was paid.' where f.client_id = c.id and f.kind = 'pay' and f.closed_at is null
      and not exists (select 1 from invoices i where 'pay:' || i.id = f.key and i.status = 'sent' and i.paid_at is null and i.due_date < d);
  end loop;

  -- Steps move on even when nobody has opened the client today.
  for c in select cs.client_id as id from client_systems cs join clients x on x.id = cs.client_id where cs.ended is null and x.internal_kind is null and (cs.refreshed_at is null or cs.refreshed_at < now() - interval '3 hours') order by cs.refreshed_at nulls first limit 40 loop
    perform system_sync(c.id);
  end loop;

  -- Asked a few days early? The step ticks itself when its week opens.
  for m in select distinct z.client_id, y.key, z.score from client_scores z join system_steps y on y.key = case z.kind when 'day14' then 's10-day14' when 'day30' then 's10-day30' end join client_steps x on x.client_id = z.client_id and x.step_id = y.id where x.done_at is null and x.skipped_at is null loop
    perform system_tell(m.client_id, m.key, 'They said ' || m.score || ' out of 10');
  end loop;

  -- Thank whoever sent them: when the call is booked, and when they join.
  for c in select cs.client_id as id, x.stage, cs.signed_on from client_systems cs join clients x on x.id = cs.client_id where cs.ended is null and x.internal_kind is null and (cs.referred_by_client is not null or nullif(trim(cs.referred_by), '') is not null) and cs.joined_at >= s.happy_since - interval '90 days' loop
    if c.stage <> 'active' and exists (select 1 from schedule_events e join event_categories g on g.id = e.category_id where e.client_id = c.id and g.name ilike 'call%' and e.starts_at > s.happy_since)
      and not exists (select 1 from client_messages q join system_messages y on y.id = q.message_id where q.client_id = c.id and y.key = 'm39') then
      select * into k from system_checks where key = 'ref-call' and active;
      if found then insert into client_actions (client_id, kind, key, text, how, message_key, due_at) values (c.id, 'referral', 'ref-call', k.text, k.hint, 'm39', happy_today(p_now)) on conflict do nothing; end if;
    end if;
    if c.stage = 'active' and c.signed_on >= (s.happy_since at time zone 'Europe/London')::date then
      select * into k from system_checks where key = 'ref-join' and active;
      if found then insert into client_actions (client_id, kind, key, text, how, message_key, due_at) values (c.id, 'referral', 'ref-join', k.text, concat_ws(' ', case when nullif(trim(s.referral_gift), '') is not null then 'Thank-you gift: ' || trim(s.referral_gift) || '.' end, k.hint), 'm45', happy_today(p_now)) on conflict do nothing; end if;
    end if;
  end loop;

  -- Actions: due today in the morning, and once if they go late.
  for m in select a.id, a.text, a.due_at, a.client_id, a.owner, x.name, case a.owner when 'videographer' then cs.videographer_id end as vid from client_actions a join clients x on x.id = a.client_id left join client_systems cs on cs.client_id = a.client_id
      where a.done_at is null and cs.ended is null and ((a.due_at at time zone 'Europe/London')::date = d and l::time between '08:30' and '12:00' or a.due_at between p_now - interval '1 day' and p_now) loop
    for w in select id from profiles where role = 'ceo' and m.owner = 'ceo' union select m.vid where m.vid is not null union select id from client_lead(m.client_id) id where m.owner = 'lead' loop
      perform alert_add(w.id, case when m.due_at <= p_now then 'action-late:' else 'action-today:' end || m.id, case when m.due_at <= p_now then 'step_late' else 'action_due' end, case when m.due_at <= p_now then 'Late: ' else 'Today: ' end || m.text, m.name, case when m.owner = 'videographer' then '/app/my-clients/' || m.client_id else '/app/clients/' || m.client_id || '?tab=steps' end, m.due_at <= p_now, null, m.client_id);
    end loop;
  end loop;
end $$;

-- A month-end report has been drafted: whoever leads the client checks it and sends it.
create or replace function public.month_drafted(p_client uuid, p_end date, p_report uuid, p_problem text) returns void
language plpgsql security definer set search_path = public as $$
declare w record; v_name text;
begin
  update month_packs set report_id = p_report, problem = left(p_problem, 300) where client_id = p_client and period_end = p_end;
  select name into v_name from clients where id = p_client;
  for w in select id from client_lead(p_client) id loop
    if p_report is not null then
      perform alert_add(w.id, 'month:' || p_client || ':' || p_end, 'report_drafted', v_name || ': their report is drafted', 'Check it, write the three lines and send it.', '/app/clients/' || p_client || '/reports/' || p_report, true, null, p_client);
    else
      perform alert_add(w.id, 'month-no:' || p_client || ':' || p_end, 'report_drafted', v_name || ': their report couldn''t be drafted', p_problem, '/app/clients/' || p_client || '?tab=performance', true, null, p_client);
    end if;
  end loop;
end $$;

create or replace function public.happy_behind(p_client uuid, p_month text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_reason is null then perform flag_clear(p_client, 'behind', 'we caught up.');
  else perform flag_raise(p_client, 'behind', 'behind:' || p_month, p_reason); end if;
end $$;

-- What a client's message sounded like.
create or replace function public.happy_mood(p_message uuid, p_unhappy boolean, p_quote text, p_ceo text, p_needs_answer boolean, p_ai boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid; v_body text; v_n integer;
begin
  select t.client_id, m.body into v, v_body from messages m join message_threads t on t.id = m.thread_id where m.id = p_message and m.sender_role = 'client';
  if v is null then return; end if;
  insert into message_moods (message_id, unhappy, needs_answer, by_ai) values (p_message, p_unhappy, p_needs_answer, p_ai) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 or not p_unhappy then return; end if;
  if not exists (select 1 from clients where id = v and stage = 'active' and internal_kind is null) then return; end if;
  -- Only ever their own words.
  perform flag_raise(v, 'unhappy', 'unhappy:' || p_message, 'A message sounds unhappy' || case when char_length(trim(coalesce(p_quote, ''))) > 5 and position(lower(trim(p_quote)) in lower(v_body)) > 0 then ': "' || left(trim(p_quote), 200) || '"' else '.' end);
  if p_ceo in ('refund', 'leaving') then
    perform rescue_ceo_needed((select id from client_rescues where client_id = v and finished_at is null), p_ceo);
  end if;
end $$;

-- ---------------------------------------------------------------- joining it to what's there

-- A report the CRM drafted only counts as "made and checked" once a person has checked it.
do $$
declare v text := pg_get_functiondef('public.system_auto(text, public.client_stage_runs, public.client_systems)'::regprocedure);
begin
  execute replace(v, 'min(case when p_key = ''report_made'' then p.created_at else', 'min(case when p_key = ''report_made'' then case when p.auto then p.checked_at else p.created_at end else');
end $$;

-- The CEO's morning count includes these too.
do $$
declare v text := pg_get_functiondef('public.alerts_due(timestamptz)'::regprocedure);
begin
  if v not like '%client_actions%' then
    execute replace(v, 'v_words := array[case when v_late', 'v_late := v_late + (select count(*) from client_actions a where a.done_at is null and a.due_at < p_now); v_today := v_today + (select count(*) from client_actions a where a.done_at is null and a.due_at >= p_now and (a.due_at at time zone ''Europe/London'')::date = d);
      v_words := array[case when v_late');
  end if;
end $$;

create or replace function public.alerts_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.alerts_due();
  perform public.alerts_live();
  -- A problem here must never stop the alerts above from going.
  begin perform public.happy_due(); exception when others then raise warning 'happy_due: %', sqlerrm; end;
  update push_keys set ticked_at = now();
  perform public.alerts_ping();
end $$;

update public.system_steps set link = '/app/clients/{id}/call?kind=monthly' where key = 's11-meeting' and link = '/app/clients/{id}?tab=calendar';
update public.system_steps set link = null where key = 's11-score' and link = '/app/clients/{id}?tab=activity';
update public.system_steps set link = '/app/clients/{id}/story/renewal' where key = 's12-renew' and link is null;
update public.system_steps set link = '/app/clients/{id}/story/case' where key = 's12-case' and link is null;

-- Reviews asked before today.
insert into public.client_reviews (client_id, asked_at, reminded_at)
  select x.client_id, min(x.done_at) filter (where y.key = 's12-review'), min(x.done_at) filter (where y.key = 's12-review2') from public.client_steps x join public.system_steps y on y.id = x.step_id
  where y.key in ('s12-review', 's12-review2') and x.done_at is not null group by 1 on conflict do nothing;

-- ---------------------------------------------------------------- loading the words

create or replace function public.happy_load(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare a jsonb; b jsonb; v uuid; i integer := 0; k integer; n integer := 0; m integer; r record;
begin
  for a in select * from jsonb_array_elements(coalesce(p -> 'checks', '[]')) loop
    i := i + 1;
    insert into system_checks (key, list, position, text, hint) values (a ->> 'k', a ->> 'l', i, a ->> 't', a ->> 'h') on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  i := 0;
  for a in select * from jsonb_array_elements(coalesce(p -> 'monthly', '[]')) loop
    i := i + 10; k := 0;
    insert into sales_script (key, call, position, title, say, tip, minutes) values (a ->> 'k', 'monthly', i, a ->> 't', a ->> 'say', a ->> 'tip', (a ->> 'm')::smallint) on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
    select id into v from sales_script where key = a ->> 'k';
    for b in select * from jsonb_array_elements(coalesce(a -> 'q', '[]')) loop
      k := k + 1;
      insert into sales_script (key, call, part_id, position, title, tip, field) values (b ->> 'k', 'monthly', v, i + k, b ->> 't', b ->> 'tip', b ->> 'f') on conflict do nothing;
      get diagnostics m = row_count; n := n + m;
    end loop;
  end loop;
  -- A rescue plan that started before the words were in.
  for r in select id from client_rescues where finished_at is null loop perform rescue_fill(r.id); end loop;
  return 'Added ' || n || ' lines. ' || system_load_messages(p);
end $$;

create or replace function public.referral_gift_set(p_gift text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  update system_settings set referral_gift = nullif(left(trim(p_gift), 120), '') where true;
end $$;

-- ---------------------------------------------------------------- who may press what

do $$
declare f text;
begin
  foreach f in array array['rescue_start(uuid, text)', 'rescue_ask_ceo(uuid, text)', 'rescue_stop(uuid, text)', 'rescue_save(uuid, jsonb)', 'action_tick(uuid, boolean)', 'action_add(uuid, text, text, date)', 'action_remove(uuid)',
    'score_add(uuid, integer, text, text)', 'score_remove(uuid)', 'win_add(uuid, text)', 'review_done(uuid, boolean)', 'referral_code(uuid)', 'referral_set(uuid, uuid)', 'sales_call_start(uuid, text)', 'monthly_finish(uuid, integer, text, jsonb)',
    'story_save(uuid, text, jsonb)', 'story_share(uuid, text, boolean)', 'my_story(text)', 'case_answer(boolean, text)', 'case_written(uuid, text, text)', 'case_publish(uuid, text)', 'app_opened()', 'message_check(uuid, uuid, text)', 'referral_gift_set(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['happy_today(timestamptz)', 'happy_workdays(date, integer)', 'happy_ceos(uuid, text, text, text)', 'rescue_fill(uuid)', 'rescue_begin(uuid, text)', 'flag_raise(uuid, text, text, text)', 'flag_clear(uuid, text, text)', 'rescue_ceo_needed(uuid, text)', 'rescue_mine(uuid)', 'rescue_done(uuid)',
    'action_put(uuid, text, text, date, uuid)', 'win_ask(uuid)', 'client_scores_added()', 'review_message(uuid)', 'review_words_ok(text)', 'review_words_guard()', 'review_send_guard()', 'review_steps()', 'review_steps_after()', 'review_sent()', 'referral_arrived(uuid, text)', 'happy_due(timestamptz)', 'happy_behind(uuid, text, text)', 'month_drafted(uuid, date, uuid, text)', 'happy_mood(uuid, boolean, text, text, boolean, boolean)', 'happy_load(jsonb)', 'alerts_tick()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['referral_arrived(uuid, text)', 'happy_due(timestamptz)', 'happy_behind(uuid, text, text)', 'month_drafted(uuid, date, uuid, text)', 'happy_mood(uuid, boolean, text, text, boolean, boolean)', 'rescue_fill(uuid)', 'message_check(uuid, uuid, text)'] loop
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
