-- 0096: extra services (Prompt 9).
--
-- Some clients also want us to turn their leads into customers, or a website or app.
-- Each is a set of steps switched on for that client only. A client without them sees
-- nothing new, and neither does the team.
--
-- For the sales service: six questions the CEO approves, an offer sheet the client signs
-- off, a script, who calls and when, the calls to make, a weekly update for the client,
-- and what we're owed (CEO only).
--
-- Needs 0088 to 0095 first. Safe to run twice. Nothing is sent to a client or to one of
-- their leads by this. The wording is loaded separately.

do $$ begin
  if to_regclass('public.client_rescues') is null then raise exception 'Run database update 0095 first.'; end if;
end $$;

-- ---------------------------------------------------------------- the switches

alter table public.system_stages add column if not exists service text[];
comment on column public.system_stages.service is 'Set for stages that only exist for clients with one of these services.';

alter table public.client_systems drop constraint if exists client_systems_services;
alter table public.client_systems add constraint client_systems_services check (services <@ array['filming', 'posting', 'approvals', 'ads', 'web', 'app', 'sales', 'partner']);

-- A step can be due so long after a website goes live.
alter table public.system_steps drop constraint if exists system_steps_due_check;
alter table public.system_steps add constraint system_steps_due_check check (due ~ '^(start|signed|call|meeting|shoot|end|week|golive)[+-][0-9]{1,3}[hdw]$');

-- ---------------------------------------------------------------- tables

create table if not exists public.client_sales (
  client_id uuid primary key references public.clients (id) on delete cascade,
  checks jsonb not null default '{}' check (jsonb_typeof(checks) = 'object'),
  asked_at timestamptz,
  asked_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  said_no text check (char_length(said_no) <= 500),
  hours_from time not null default '09:00',
  hours_to time not null default '18:00',
  days smallint[] not null default '{1,2,3,4,5}' check (days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(days) > 0),
  hours_set boolean not null default false,
  from_number text check (char_length(from_number) <= 40),
  started_at timestamptz,
  started_by uuid references public.profiles (id) on delete set null,
  paused_at timestamptz,
  updated_at timestamptz not null default now(),
  check (hours_from < hours_to)
);

-- What they agreed to pay us. CEO only.
create table if not exists public.client_sales_terms (
  client_id uuid primary key references public.clients (id) on delete cascade,
  share numeric(5, 2) check (share > 0 and share <= 100),
  per_sale numeric(12, 2) check (per_sale > 0),
  counts text not null check (char_length(counts) between 3 and 1000),
  paid_when text not null check (char_length(paid_when) between 3 and 500),
  refunds text not null check (char_length(refunds) between 3 and 500),
  complaints text not null check (char_length(complaints) between 2 and 300),
  refund_off boolean not null default true,
  where_agreed text not null check (char_length(where_agreed) between 3 and 500),
  agreed_on date not null,
  updated_at timestamptz not null default now(),
  check ((share is null) <> (per_sale is null))
);

create table if not exists public.client_offers (
  client_id uuid primary key references public.clients (id) on delete cascade,
  name text check (char_length(name) <= 120),
  line text check (char_length(line) <= 300),
  who_for text check (char_length(who_for) <= 1000),
  gets text check (char_length(gets) <= 2000),
  price text check (char_length(price) <= 300),
  start_dates text check (char_length(start_dates) <= 500),
  refunds text check (char_length(refunds) <= 1000),
  next_steps text check (char_length(next_steps) <= 1000),
  welcomed_by text check (char_length(welcomed_by) <= 200),
  complaints text check (char_length(complaints) <= 300),
  for_children boolean not null default false,
  questions jsonb not null default '[]' check (jsonb_typeof(questions) = 'array'),
  sent_at timestamptz,
  ok_at timestamptz,
  ok_name text check (char_length(ok_name) <= 200),
  ok_where text check (char_length(ok_where) <= 300),
  change_note text check (char_length(change_note) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

-- What to say. A row with no client is the starting point each client's script is copied from.
create table if not exists public.client_scripts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  key text not null check (char_length(key) <= 40),
  kind text not null check (kind in ('part', 'message')),
  position smallint not null default 0,
  title text not null check (char_length(title) between 1 and 200),
  say text not null check (char_length(say) between 1 and 3000),
  tip text check (char_length(tip) <= 1000),
  minutes smallint check (minutes between 1 and 60),
  updated_at timestamptz not null default now()
);
create unique index if not exists client_scripts_start on public.client_scripts (key) where client_id is null;
create unique index if not exists client_scripts_client on public.client_scripts (client_id, key) where client_id is not null;

create table if not exists public.client_sales_people (
  client_id uuid not null references public.clients (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  part text not null default 'also' check (part in ('main', 'cover', 'also')),
  added_at timestamptz not null default now(),
  primary key (client_id, person_id)
);
create unique index if not exists client_sales_people_main on public.client_sales_people (client_id) where part = 'main';
create unique index if not exists client_sales_people_cover on public.client_sales_people (client_id) where part = 'cover';
create index if not exists client_sales_people_person on public.client_sales_people (person_id);

create table if not exists public.client_sales_recordings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  url text not null check (url ~ '^https://' and char_length(url) <= 1000),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  sent_at timestamptz,
  ok_at timestamptz,
  ok_name text check (char_length(ok_name) <= 200),
  ok_where text check (char_length(ok_where) <= 300),
  change_note text check (char_length(change_note) <= 2000)
);
create index if not exists client_sales_recordings_client on public.client_sales_recordings (client_id, added_at);

alter table public.client_leads add column if not exists is_test boolean not null default false;
alter table public.client_leads add column if not exists existing_customer boolean not null default false;
alter table public.client_leads add column if not exists lost_why text check (char_length(lost_why) <= 300);
comment on column public.client_leads.is_test is 'A lead sent in to try the connection. Never counted.';
comment on column public.client_leads.existing_customer is 'Already their customer before we sent them. Never counts towards what we are owed.';

-- Where our sales person is with a lead.
create table if not exists public.client_lead_work (
  lead_id uuid primary key references public.client_leads (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  person_id uuid references public.profiles (id) on delete set null,
  tries integer not null default 0,
  first_day date,
  step smallint not null default 0,
  next_at timestamptz,
  next_how text not null default 'call' check (next_how in ('call', 'message', 'booked')),
  stopped boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_lead_work_next on public.client_lead_work (client_id, next_at) where next_at is not null;

create table if not exists public.client_lead_tries (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.client_leads (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  person_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now(),
  result text not null check (result in ('no_answer', 'messaged', 'call_back', 'booked', 'won', 'not_for_them', 'stop', 'note', 'again')),
  for_when timestamptz,
  note text check (char_length(note) <= 2000),
  points boolean[] check (cardinality(points) = 10),
  score smallint check (score between 0 and 10)
);
create index if not exists client_lead_tries_lead on public.client_lead_tries (lead_id, at);
create index if not exists client_lead_tries_client on public.client_lead_tries (client_id, at);

-- The CEO's decisions about one sale: whether it counts, a refund, and when we were paid. CEO only.
create table if not exists public.client_lead_owed (
  lead_id uuid primary key references public.client_leads (id) on delete cascade,
  counts boolean,
  why text check (char_length(why) <= 300),
  refunded_at timestamptz,
  settled_at timestamptz,
  settled_amount numeric(12, 2),
  given_back_at timestamptz
);

create table if not exists public.client_sales_updates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  from_at timestamptz not null,
  to_at timestamptz not null,
  numbers jsonb not null,
  words text not null check (char_length(words) between 1 and 2000),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default now()
);
create index if not exists client_sales_updates_client on public.client_sales_updates (client_id, to_at desc);

alter table public.practice_runs add column if not exists for_client uuid references public.clients (id) on delete cascade;
comment on column public.practice_runs.for_client is 'A practice call for one client''s offer: the computer plays somebody asking about it.';

-- ---------------------------------------------------------------- who sees what

-- Someone who calls this client's leads. The CEO always may.
create or replace function public.sells_for(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.is_ceo_role() or (public.is_sales_team() and exists (
    select 1 from client_sales_people p join client_systems s on s.client_id = p.client_id
    where p.client_id = p_client and p.person_id = auth.uid() and 'sales' = any (s.services) and s.ended is null)), false);
$$;
create or replace function public.sales_service_sees(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.sales_sees(p_client) or public.sells_for(p_client); $$;
create or replace function public.lead_sees(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.can_manage_client(p_client), false) or public.sells_for(p_client); $$;

alter table public.client_sales enable row level security;
alter table public.client_sales_terms enable row level security;
alter table public.client_offers enable row level security;
alter table public.client_scripts enable row level security;
alter table public.client_sales_people enable row level security;
alter table public.client_sales_recordings enable row level security;
alter table public.client_lead_work enable row level security;
alter table public.client_lead_tries enable row level security;
alter table public.client_lead_owed enable row level security;
alter table public.client_sales_updates enable row level security;

drop policy if exists "client_sales: their team reads" on public.client_sales;
create policy "client_sales: their team reads" on public.client_sales for select using (public.sales_service_sees(client_id));
drop policy if exists "client_sales_terms: ceo reads" on public.client_sales_terms;
create policy "client_sales_terms: ceo reads" on public.client_sales_terms for select using (public.is_ceo_role());
drop policy if exists "client_offers: their team reads" on public.client_offers;
create policy "client_offers: their team reads" on public.client_offers for select using (public.sales_service_sees(client_id));
drop policy if exists "client_scripts: their team reads" on public.client_scripts;
create policy "client_scripts: their team reads" on public.client_scripts for select using (case when client_id is null then public.is_sales_team() else public.sales_service_sees(client_id) end);
drop policy if exists "client_sales_people: their team reads" on public.client_sales_people;
create policy "client_sales_people: their team reads" on public.client_sales_people for select using (public.sales_service_sees(client_id));
drop policy if exists "client_sales_recordings: their team reads" on public.client_sales_recordings;
create policy "client_sales_recordings: their team reads" on public.client_sales_recordings for select using (public.sales_service_sees(client_id));
drop policy if exists "client_lead_work: who calls them" on public.client_lead_work;
create policy "client_lead_work: who calls them" on public.client_lead_work for select using (public.lead_sees(client_id));
drop policy if exists "client_lead_tries: who calls them" on public.client_lead_tries;
create policy "client_lead_tries: who calls them" on public.client_lead_tries for select using (public.lead_sees(client_id));
drop policy if exists "client_lead_owed: ceo reads" on public.client_lead_owed;
create policy "client_lead_owed: ceo reads" on public.client_lead_owed for select using (public.is_ceo_role());
drop policy if exists "client_sales_updates: their team reads" on public.client_sales_updates;
create policy "client_sales_updates: their team reads" on public.client_sales_updates for select using (public.sales_service_sees(client_id));
drop policy if exists "client_leads: who calls them" on public.client_leads;
create policy "client_leads: who calls them" on public.client_leads for select using (public.sells_for(client_id));

do $$
declare t text;
begin
  foreach t in array array['client_sales', 'client_sales_terms', 'client_offers', 'client_scripts', 'client_sales_people', 'client_sales_recordings', 'client_lead_work', 'client_lead_tries', 'client_lead_owed', 'client_sales_updates'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- is this client right for it?

create or replace function public.sales_leads_30(p_client uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from client_leads where client_id = p_client and not is_test and lead_at > now() - interval '30 days';
$$;

-- What's stopping a yes, or null when all six are there.
create or replace function public.sales_check_missing(p_client uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; k text;
begin
  select checks into c from client_sales where client_id = p_client;
  if c is null then return 'Answer the six questions first.'; end if;
  foreach k in array array['leads', 'offer', 'room', 'quick', 'worth', 'terms'] loop
    if coalesce((c -> k ->> 'yes')::boolean, false) is not true then return 'All six have to be a yes.'; end if;
  end loop;
  if coalesce((c -> 'leads' ->> 'n')::integer, 0) < 20 then return 'They need at least 20 real leads a month.'; end if;
  return null;
end $$;

create or replace function public.sales_check_save(p_client uuid, p_checks jsonb, p_ask boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v jsonb := '{}'; k text; s client_sales; m text; w record;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t change this.'; end if;
  select * into s from client_sales where client_id = p_client;
  if s.approved_at is not null and not public.is_ceo_role() then raise exception 'The CEO has already said yes to this one.'; end if;
  foreach k in array array['leads', 'offer', 'room', 'quick', 'worth', 'terms'] loop
    if jsonb_typeof(p_checks -> k) = 'object' then
      v := v || jsonb_build_object(k, jsonb_strip_nulls(jsonb_build_object('yes', (p_checks -> k ->> 'yes')::boolean, 'note', nullif(left(trim(p_checks -> k ->> 'note'), 500), ''),
        'n', case when k = 'leads' then least(greatest((p_checks -> k ->> 'n')::integer, 0), 100000) end, 'how', case when k = 'leads' and p_checks -> k ->> 'how' in ('now', 'expected') then p_checks -> k ->> 'how' end)));
    end if;
  end loop;
  insert into client_sales (client_id, checks) values (p_client, v) on conflict (client_id) do update set checks = excluded.checks, updated_at = now();
  if p_ask then
    m := public.sales_check_missing(p_client);
    if m is not null then raise exception '%', m; end if;
    update client_sales set asked_at = now(), asked_by = auth.uid(), said_no = null where client_id = p_client;
    for w in select id from profiles where role = 'ceo' loop
      perform alert_add(w.id, 'sales-ask:' || p_client || ':' || current_date, 'sales_ok', 'Is ' || (select name from clients where id = p_client) || ' right for the sales service?', 'All six questions are answered. You decide.', '/app/clients/' || p_client || '?tab=sales', true, null, p_client);
    end loop;
  end if;
end $$;

create or replace function public.sales_check_decide(p_client uuid, p_yes boolean, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare s client_sales; m text;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO decides this.'; end if;
  select * into s from client_sales where client_id = p_client for update;
  if not found then raise exception 'Answer the six questions first.'; end if;
  if p_yes then
    m := public.sales_check_missing(p_client);
    if m is not null then raise exception '%', m; end if;
    if not exists (select 1 from client_sales_terms where client_id = p_client) then raise exception 'Write down what they''ve agreed to pay us first.'; end if;
    update client_sales set approved_at = now(), approved_by = auth.uid(), said_no = null, updated_at = now() where client_id = p_client;
  else
    if nullif(trim(p_why), '') is null then raise exception 'Say why, in a few words.'; end if;
    if s.started_at is not null then raise exception 'We''re already calling for them. Pause the calls instead.'; end if;
    update client_sales set approved_at = null, approved_by = null, asked_at = null, said_no = left(trim(p_why), 500), updated_at = now() where client_id = p_client;
    update client_systems set services = array_remove(services, 'sales'), services_set = true where client_id = p_client and 'sales' = any (services);
    perform system_sync(p_client);
  end if;
  if s.asked_by is not null then
    perform alert_add(s.asked_by, 'sales-said:' || p_client || ':' || now()::text, 'sales_ok', (select name from clients where id = p_client) || ': ' || case when p_yes then 'yes to the sales service' else 'not the sales service for now' end,
      case when p_yes then 'Switch on "Sales team" on their Steps tab to start the set-up.' else left(trim(p_why), 300) end, '/app/clients/' || p_client || '?tab=sales', true, null, p_client);
  end if;
  update notifications set read = true where user_id = auth.uid() and kind = 'sales_ok' and about = p_client and not read;
end $$;

create or replace function public.sales_terms_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_share numeric; v_each numeric; k text;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  v_share := nullif(p ->> 'share', '')::numeric;
  v_each := nullif(p ->> 'per_sale', '')::numeric;
  if (v_share is null) = (v_each is null) then raise exception 'Put in a share of each sale, or an amount for each sale. One or the other.'; end if;
  if v_share <= 0 or v_share > 100 or v_each <= 0 then raise exception 'That number doesn''t look right.'; end if;
  foreach k in array array['counts', 'paid_when', 'refunds', 'complaints', 'where_agreed'] loop
    if char_length(coalesce(trim(p ->> k), '')) < 2 then raise exception 'Fill in every box. It all has to be agreed in writing.'; end if;
  end loop;
  if nullif(p ->> 'agreed_on', '') is null or (p ->> 'agreed_on')::date > current_date then raise exception 'Put the day they agreed it.'; end if;
  insert into client_sales_terms (client_id, share, per_sale, counts, paid_when, refunds, complaints, refund_off, where_agreed, agreed_on)
    values (p_client, v_share, v_each, trim(p ->> 'counts'), trim(p ->> 'paid_when'), trim(p ->> 'refunds'), trim(p ->> 'complaints'), coalesce((p ->> 'refund_off')::boolean, true), trim(p ->> 'where_agreed'), (p ->> 'agreed_on')::date)
    on conflict (client_id) do update set share = excluded.share, per_sale = excluded.per_sale, counts = excluded.counts, paid_when = excluded.paid_when, refunds = excluded.refunds, complaints = excluded.complaints,
      refund_off = excluded.refund_off, where_agreed = excluded.where_agreed, agreed_on = excluded.agreed_on, updated_at = now();
end $$;

-- "Sales team" can't be switched on until the CEO has said yes.
create or replace function public.sales_switch_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if 'sales' = any (new.services) and (tg_op = 'INSERT' or not ('sales' = any (old.services)))
     and not exists (select 1 from client_sales where client_id = new.client_id and approved_at is not null) then
    raise exception 'Sales team can''t go on yet. On their Sales tab, answer the six questions and get the CEO''s yes.';
  end if;
  return new;
end $$;
drop trigger if exists sales_switch_guard on public.client_systems;
create trigger sales_switch_guard before insert or update of services on public.client_systems for each row execute function public.sales_switch_guard();

-- ---------------------------------------------------------------- the offer sheet

create or replace function public.offer_missing(p_client uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare o client_offers; n integer;
begin
  select * into o from client_offers where client_id = p_client;
  if not found then return 'Fill in the offer sheet first.'; end if;
  if nullif(o.name, '') is null then return 'Name the one thing people sign up for.'; end if;
  if nullif(o.line, '') is null then return 'Explain it in one sentence.'; end if;
  if nullif(o.who_for, '') is null then return 'Say who it''s for.'; end if;
  if nullif(o.gets, '') is null then return 'Say what they get.'; end if;
  if nullif(o.price, '') is null then return 'Put the price.'; end if;
  if nullif(o.start_dates, '') is null then return 'Put the start dates.'; end if;
  if nullif(o.refunds, '') is null then return 'Put what happens with refunds.'; end if;
  if nullif(o.next_steps, '') is null or nullif(o.welcomed_by, '') is null then return 'Say what happens after someone joins, and who welcomes them.'; end if;
  if nullif(o.complaints, '') is null then return 'Say who handles complaints.'; end if;
  select count(*) into n from jsonb_array_elements(o.questions) q where nullif(trim(q ->> 'q'), '') is not null and nullif(trim(q ->> 'a'), '') is not null;
  if n < 10 then return 'Write the 10 questions people ask most, with answers. ' || (10 - n) || ' to go.'; end if;
  return null;
end $$;

create or replace function public.offer_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare q jsonb; v client_offers; o client_offers;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t change this.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('q', left(trim(x ->> 'q'), 300), 'a', left(trim(coalesce(x ->> 'a', '')), 1000)) order by n), '[]') into q
    from jsonb_array_elements(coalesce(p -> 'questions', '[]')) with ordinality t(x, n) where nullif(trim(x ->> 'q'), '') is not null and n <= 30;
  select * into o from client_offers where client_id = p_client for update;
  insert into client_offers as c (client_id, name, line, who_for, gets, price, start_dates, refunds, next_steps, welcomed_by, complaints, for_children, questions, updated_by)
    values (p_client, nullif(trim(p ->> 'name'), ''), nullif(trim(p ->> 'line'), ''), nullif(trim(p ->> 'who_for'), ''), nullif(trim(p ->> 'gets'), ''), nullif(trim(p ->> 'price'), ''), nullif(trim(p ->> 'start_dates'), ''), nullif(trim(p ->> 'refunds'), ''),
      nullif(trim(p ->> 'next_steps'), ''), nullif(trim(p ->> 'welcomed_by'), ''), nullif(trim(p ->> 'complaints'), ''), coalesce((p ->> 'for_children')::boolean, false), q, auth.uid())
    on conflict (client_id) do update set name = excluded.name, line = excluded.line, who_for = excluded.who_for, gets = excluded.gets, price = excluded.price, start_dates = excluded.start_dates, refunds = excluded.refunds,
      next_steps = excluded.next_steps, welcomed_by = excluded.welcomed_by, complaints = excluded.complaints, for_children = excluded.for_children, questions = excluded.questions, updated_by = excluded.updated_by, updated_at = now()
    returning * into v;
  -- They approved the words as they were. Changed words need a new yes.
  if o.client_id is not null and (o.ok_at is not null or o.sent_at is not null) and (v.name, v.line, v.who_for, v.gets, v.price, v.start_dates, v.refunds, v.next_steps, v.welcomed_by, v.complaints, v.for_children, v.questions)
     is distinct from (o.name, o.line, o.who_for, o.gets, o.price, o.start_dates, o.refunds, o.next_steps, o.welcomed_by, o.complaints, o.for_children, o.questions) then
    update client_offers set ok_at = null, ok_name = null, ok_where = null, sent_at = null where client_id = p_client;
  end if;
end $$;

create or replace function public.sales_tell_client(p_client uuid, p_key text, p_title text, p_body text) returns integer
language plpgsql security definer set search_path = public as $$
declare w record; n integer := 0;
begin
  for w in select id from profiles where role = 'client' and client_id = p_client loop
    perform alert_add(w.id, p_key, case when p_key like 'sales-update:%' then 'sales_update' else 'sales_ask' end, p_title, p_body, '/app/portal/sales', true, null, p_client);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.offer_ask(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m text;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t send this.'; end if;
  m := public.offer_missing(p_client);
  if m is not null then raise exception '%', m; end if;
  if public.sales_tell_client(p_client, 'sales-offer:' || p_client || ':' || now()::text, 'Can you check how we describe your offer?', 'It takes a couple of minutes. We won''t call anyone until you''re happy with it.') = 0 then
    raise exception 'They don''t have a login yet. Make one first, or record their yes below if they gave it in writing.';
  end if;
  update client_offers set sent_at = now(), change_note = null where client_id = p_client;
end $$;

-- ---------------------------------------------------------------- the script, who calls, and recordings

create or replace function public.script_copy(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_service_sees(p_client) then raise exception 'You can''t change this.'; end if;
  if not exists (select 1 from client_scripts where client_id is null) then raise exception 'The starting script isn''t loaded yet. Run the extra services words in Supabase.'; end if;
  insert into client_scripts (client_id, key, kind, position, title, say, tip, minutes) select p_client, key, kind, position, title, say, tip, minutes from client_scripts where client_id is null on conflict do nothing;
end $$;

create or replace function public.script_save(p_id uuid, p_title text, p_say text, p_tip text) returns void
language plpgsql security definer set search_path = public as $$
declare s client_scripts;
begin
  select * into s from client_scripts where id = p_id;
  if not found or (s.client_id is null and not public.is_ceo_role()) or (s.client_id is not null and not public.sales_service_sees(s.client_id)) then raise exception 'You can''t change this.'; end if;
  if nullif(trim(p_title), '') is null or nullif(trim(p_say), '') is null then raise exception 'It needs a title and something to say.'; end if;
  update client_scripts set title = left(trim(p_title), 200), say = left(trim(p_say), 3000), tip = nullif(left(trim(p_tip), 1000), ''), updated_at = now() where id = p_id;
end $$;

create or replace function public.sales_person_ok(p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = p_person and (p.role = 'ceo' or (p.role in ('operations_manager', 'staff') and exists (select 1 from sales_people s where s.person_id = p.id and s.step >= 1 and s.passed_at is not null))));
$$;

-- Everyone trained enough to call for a client, for the people who pick.
create or replace function public.sales_can_call() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_management() then (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(trim(p.full_name), ''), 'Someone')) order by p.full_name), '[]') from profiles p where public.sales_person_ok(p.id)) else '[]'::jsonb end;
$$;

create or replace function public.sales_people_set(p_client uuid, p_person uuid, p_part text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager picks who calls.'; end if;
  if p_part is null then
    delete from client_sales_people where client_id = p_client and person_id = p_person;
    return;
  end if;
  if p_part not in ('main', 'cover', 'also') then raise exception 'Pick what they do.'; end if;
  if not public.sales_person_ok(p_person) then raise exception 'They haven''t passed the 14 days of sales training yet, so they can''t call for a client.'; end if;
  if p_part <> 'also' then update client_sales_people set part = 'also' where client_id = p_client and part = p_part and person_id <> p_person; end if;
  insert into client_sales_people (client_id, person_id, part) values (p_client, p_person, p_part) on conflict (client_id, person_id) do update set part = excluded.part;
  perform alert_add(p_person, 'sales-on:' || p_client, 'client_assigned', 'You''re calling leads for ' || (select name from clients where id = p_client), 'Read their offer sheet and script, then practise.', '/app/calls?client=' || p_client, true, null, p_client);
end $$;

create or replace function public.sales_people_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_person_ok(new.person_id) then raise exception 'They haven''t passed the 14 days of sales training yet, so they can''t call for a client.'; end if;
  return new;
end $$;
drop trigger if exists sales_people_guard on public.client_sales_people;
create trigger sales_people_guard before insert or update on public.client_sales_people for each row execute function public.sales_people_guard();

create or replace function public.sales_hours_save(p_client uuid, p_from time, p_to time, p_days smallint[], p_number text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t change this.'; end if;
  if p_from is null or p_to is null or p_from >= p_to then raise exception 'The finish time has to be after the start.'; end if;
  if cardinality(coalesce(p_days, '{}')) = 0 then raise exception 'Pick at least one day.'; end if;
  if nullif(trim(p_number), '') is null then raise exception 'Put the business number we call and message from.'; end if;
  insert into client_sales (client_id, hours_from, hours_to, days, from_number, hours_set) values (p_client, p_from, p_to, p_days, left(trim(p_number), 40), true)
    on conflict (client_id) do update set hours_from = excluded.hours_from, hours_to = excluded.hours_to, days = excluded.days, from_number = excluded.from_number, hours_set = true, updated_at = now();
end $$;

create or replace function public.recording_add(p_client uuid, p_title text, p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_service_sees(p_client) then raise exception 'You can''t change this.'; end if;
  if nullif(trim(p_title), '') is null then raise exception 'Give it a name, like "Practice call, 5 minutes".'; end if;
  if coalesce(trim(p_url), '') !~ '^https://[^ ]+$' then raise exception 'Paste the whole link. It starts with https://'; end if;
  if (select count(*) from client_sales_recordings where client_id = p_client) >= 10 then raise exception 'That''s plenty. Take one off first.'; end if;
  insert into client_sales_recordings (client_id, title, url, added_by) values (p_client, left(trim(p_title), 200), left(trim(p_url), 1000), auth.uid());
end $$;

create or replace function public.recording_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from client_sales_recordings where id = p_id and public.sales_service_sees(client_id);
  if not found then raise exception 'That recording isn''t there any more.'; end if;
end $$;

create or replace function public.recordings_ask(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t send this.'; end if;
  if (select count(*) from client_sales_recordings where client_id = p_client) < 2 then raise exception 'Add two recordings first.'; end if;
  if public.sales_tell_client(p_client, 'sales-listen:' || p_client || ':' || now()::text, 'Can you listen to how we speak for you?', 'Two short calls. Tell us if you''re happy, or what to change.') = 0 then
    raise exception 'They don''t have a login yet. Make one first, or record their yes below if they gave it in writing.';
  end if;
  update client_sales_recordings set sent_at = coalesce(sent_at, now()) where client_id = p_client;
end $$;

-- Their yes, or what to change: from the client's own login, or written down by us when they gave it another way.
create or replace function public.sales_answer(p_client uuid, p_what text, p_ok boolean, p_note text, p_name text, p_where text) returns void
language plpgsql security definer set search_path = public as $$
declare v_client uuid; v_name text; v_where text; n text := nullif(left(trim(p_note), 2000), ''); w record; v_what text;
begin
  if public.current_role() = 'client' then
    v_client := public.current_client_id();
    select coalesce(nullif(trim(full_name), ''), 'Them') into v_name from profiles where id = auth.uid();
    v_where := 'In their app';
  elsif public.sales_sees(p_client) then
    v_client := p_client; v_name := nullif(left(trim(p_name), 200), ''); v_where := nullif(left(trim(p_where), 300), '');
    if p_ok and (v_name is null or v_where is null) then raise exception 'Say who said yes, and where it''s written down.'; end if;
  end if;
  if v_client is null then raise exception 'You can''t do that from this login.'; end if;
  if not p_ok and n is null then raise exception 'Tell us what to change.'; end if;
  if p_what = 'offer' then
    if public.offer_missing(v_client) is not null then raise exception 'The offer sheet isn''t finished yet.'; end if;
    update client_offers set ok_at = case when p_ok then now() end, ok_name = case when p_ok then v_name end, ok_where = case when p_ok then v_where end, change_note = case when p_ok then null else n end
      where client_id = v_client and (public.current_role() <> 'client' or sent_at is not null);
    if not found then raise exception 'That isn''t there any more.'; end if;
    v_what := 'the offer sheet';
  else
    update client_sales_recordings set ok_at = case when p_ok then now() end, ok_name = case when p_ok then v_name end, ok_where = case when p_ok then v_where end, change_note = case when p_ok then null else n end
      where client_id = v_client and id = p_what::uuid and (public.current_role() <> 'client' or sent_at is not null);
    if not found then raise exception 'That recording isn''t there any more.'; end if;
    v_what := 'how we speak for them';
  end if;
  if public.current_role() = 'client' then
    for w in select id from client_lead(v_client) id loop
      perform alert_add(w.id, 'sales-answer:' || p_what || ':' || now()::text, 'sales_answer', (select name from clients where id = v_client) || case when p_ok then ' is happy with ' else ' wants a change to ' end || v_what, n, '/app/clients/' || v_client || '?tab=sales', true, null, v_client);
    end loop;
  end if;
  -- Nothing left for them to check, so stop asking.
  if not exists (select 1 from client_offers where client_id = v_client and sent_at is not null and ok_at is null and change_note is null)
     and not exists (select 1 from client_sales_recordings where client_id = v_client and sent_at is not null and ok_at is null and change_note is null) then
    update notifications set read = true where kind = 'sales_ask' and about = v_client and not read;
  end if;
  perform system_sync(v_client);
end $$;

-- What a client sees: their own offer, the recordings we've asked about, and the updates we sent. Never the script or our notes.
create or replace function public.my_sales() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.current_client_id(); o client_offers;
begin
  if public.current_role() is distinct from 'client' or v is null then return null; end if;
  if not exists (select 1 from client_systems where client_id = v and 'sales' = any (services) and ended is null) then return null; end if;
  select * into o from client_offers where client_id = v and sent_at is not null or client_id = v and ok_at is not null;
  return jsonb_build_object(
    'started', (select started_at is not null and paused_at is null from client_sales where client_id = v),
    'offer', case when o.client_id is null then null else jsonb_build_object('name', o.name, 'line', o.line, 'who_for', o.who_for, 'gets', o.gets, 'price', o.price, 'start_dates', o.start_dates, 'refunds', o.refunds, 'next_steps', o.next_steps, 'welcomed_by', o.welcomed_by, 'complaints', o.complaints, 'for_children', o.for_children, 'questions', o.questions, 'ok_at', o.ok_at, 'ok_name', o.ok_name, 'change_note', o.change_note) end,
    'recordings', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'url', url, 'ok_at', ok_at, 'change_note', change_note) order by added_at), '[]') from client_sales_recordings where client_id = v and sent_at is not null),
    'updates', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'from_at', from_at, 'to_at', to_at, 'numbers', numbers, 'words', words, 'sent_at', sent_at) order by to_at desc), '[]') from (select * from client_sales_updates where client_id = v order by to_at desc limit 26) u));
end $$;

-- ---------------------------------------------------------------- practice calls for this offer

create or replace function public.practice_start_for(p_client uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; me uuid := auth.uid(); o client_offers;
begin
  if not public.sales_service_sees(p_client) then raise exception 'You can''t do that from this login.'; end if;
  select * into o from client_offers where client_id = p_client;
  if nullif(o.name, '') is null or nullif(o.line, '') is null or nullif(o.price, '') is null then raise exception 'Fill in the offer sheet first, so there''s something to practise.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 91));
  select id into v from practice_runs where person_id = me and for_client = p_client and finished_at is null order by started_at desc limit 1;
  if v is not null then return v; end if;
  if (select count(*) from practice_runs where person_id = me and started_at > now() - interval '24 hours') >= 12 then raise exception 'That''s 12 practice calls in a day. Come back tomorrow.'; end if;
  insert into practice_runs (person_id, client_name, kind, for_client, lines) values (me, 'Someone asking about ' || left(o.name, 80), 'full', p_client, jsonb_build_array(jsonb_build_object('us', false, 't', 'Hello?'))) returning id into v;
  return v;
end $$;

create or replace function public.sales_practised(p_client uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from practice_runs where for_client = p_client and finished_at is not null and score is not null;
$$;

-- ---------------------------------------------------------------- starting

create or replace function public.sales_ready(p_client uuid) returns table (key text, ok boolean, words text)
language plpgsql stable security definer set search_path = public as $$
declare s client_sales; n integer; m integer;
begin
  if not public.sales_service_sees(p_client) then return; end if;
  select * into s from client_sales where client_id = p_client;
  select count(*) filter (where part = 'main'), count(*) filter (where part = 'cover') into n, m from client_sales_people where client_id = p_client;
  return query values
    ('yes', s.approved_at is not null and exists (select 1 from client_systems q where q.client_id = p_client and 'sales' = any (q.services)), 'The CEO said yes, and Sales team is switched on'),
    ('offer', exists (select 1 from client_offers q where q.client_id = p_client and q.ok_at is not null), 'The client approved the offer sheet'),
    ('script', exists (select 1 from client_scripts q where q.client_id = p_client and q.kind = 'part'), 'The script is written'),
    ('practice', public.sales_practised(p_client) >= 5, '5 practice calls done (' || least(public.sales_practised(p_client), 5) || ' so far)'),
    ('people', n > 0 and m > 0, 'Someone calls, and someone covers days off'),
    ('hours', coalesce(s.hours_set, false), 'The hours, and the number we call from'),
    ('test', exists (select 1 from client_leads q where q.client_id = p_client and q.received_at >= coalesce((select min(r.starts_at) from client_stage_runs r where r.client_id = p_client and r.stage_id = 13), s.approved_at)), 'A test lead arrived from their form or CRM'),
    ('listen', (select count(*) from client_sales_recordings q where q.client_id = p_client and q.ok_at is not null) >= 2, 'The client listened to 2 calls and is happy'),
    ('steps', not exists (select 1 from client_steps x join client_stage_runs r on r.id = x.run_id join system_steps y on y.id = x.step_id where x.client_id = p_client and r.stage_id = 13 and r.state = 'open' and y.must and coalesce(y.auto_key, '') = '' and x.done_at is null and x.skipped_at is null), 'The rest of the must-do set-up steps are ticked');
end $$;

-- The next time we're open for calls, from this moment.
create or replace function public.sales_open(p_client uuid, p_at timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare s client_sales; t timestamp := p_at at time zone 'Europe/London'; i integer := 0;
begin
  select * into s from client_sales where client_id = p_client;
  if not found then return p_at; end if;
  while i < 15 loop
    if extract(isodow from t)::smallint = any (s.days) then
      if t::time < s.hours_from then return (t::date + s.hours_from) at time zone 'Europe/London'; end if;
      if t::time < s.hours_to then return t at time zone 'Europe/London'; end if;
    end if;
    t := t::date + 1; i := i + 1;
  end loop;
  return p_at;
end $$;

create or replace function public.lead_work_make(p_lead uuid, p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare l client_leads; v_at timestamptz; w record;
begin
  select * into l from client_leads where id = p_lead;
  if not found or l.is_test or l.status in ('won', 'lost') then return; end if;
  v_at := public.sales_open(l.client_id, greatest(l.lead_at, p_now)) + interval '5 minutes';
  insert into client_lead_work (lead_id, client_id, next_at) values (l.id, l.client_id, v_at) on conflict do nothing;
  if not found then return; end if;
  if l.lead_at > p_now - interval '1 hour' and v_at <= p_now + interval '6 minutes' then
    for w in select person_id from client_sales_people where client_id = l.client_id and part = 'main' loop
      perform alert_add(w.person_id, 'lead:' || l.id, 'lead_new', 'New lead for ' || (select name from clients where id = l.client_id), 'Call within 5 minutes.', '/app/calls/' || l.id, true, null, l.id);
    end loop;
  end if;
end $$;

create or replace function public.sales_start(p_client uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.can_manage_client(p_client) then raise exception 'Only the CEO or an operations manager starts or pauses the calls.'; end if;
  if not p_on then
    update client_sales set paused_at = now(), updated_at = now() where client_id = p_client and started_at is not null;
    return;
  end if;
  for r in select * from public.sales_ready(p_client) where not ok loop raise exception 'Not yet. Still to do: %.', r.words; end loop;
  if not exists (select 1 from client_sales where client_id = p_client) then raise exception 'Set the sales service up first.'; end if;
  update client_sales set started_at = coalesce(started_at, now()), started_by = coalesce(started_by, auth.uid()), paused_at = null, updated_at = now() where client_id = p_client;
  -- Anyone who asked in the last 30 days and hasn't been dealt with goes on the list.
  for r in select id from client_leads where client_id = p_client and status in ('new', 'contacted', 'booked') and not is_test and lead_at > now() - interval '30 days' order by lead_at loop perform lead_work_make(r.id); end loop;
  perform system_sync(p_client);
end $$;

-- ---------------------------------------------------------------- leads as they come in

create or replace function public.client_lead_in() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9);
begin
  new.is_test := new.is_test or coalesce(new.name, '') ~* '^\s*(test|testing)\M' or coalesce(new.email, '') ~* '^test@|@example\.(com|org|net)$';
  if not new.existing_customer and exists (select 1 from client_leads q where q.client_id = new.client_id and q.id <> new.id and q.status = 'won' and not q.is_test
      and ((new.email is not null and lower(q.email) = lower(new.email)) or (char_length(v_phone) = 9 and right(regexp_replace(coalesce(q.phone, ''), '\D', '', 'g'), 9) = v_phone))) then
    new.existing_customer := true;
  end if;
  return new;
end $$;
drop trigger if exists client_lead_in on public.client_leads;
create trigger client_lead_in before insert on public.client_leads for each row execute function public.client_lead_in();

create or replace function public.client_lead_in_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Keeping the lead matters most: nothing here may stop it being saved.
  begin
    if exists (select 1 from client_sales s join client_systems c on c.client_id = s.client_id where s.client_id = new.client_id and s.started_at is not null and s.paused_at is null and 'sales' = any (c.services) and c.ended is null) then
      perform public.lead_work_make(new.id);
    end if;
  exception when others then raise warning 'client_lead_in_after: %', sqlerrm; end;
  return null;
end $$;
drop trigger if exists client_lead_in_after on public.client_leads;
create trigger client_lead_in_after after insert on public.client_leads for each row execute function public.client_lead_in_after();

-- Their site sends leads again now and then. Once we're working one, that can only move it forward.
create or replace function public.client_lead_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rank jsonb := '{"new":0,"contacted":1,"booked":2,"lost":3,"won":4}';
begin
  if new.status is distinct from old.status and coalesce(current_setting('advatar.lead', true), '') <> 'us' and exists (select 1 from client_lead_work where lead_id = new.id and tries > 0)
     and (v_rank ->> new.status)::integer < (v_rank ->> old.status)::integer then
    new.status := old.status; new.value := coalesce(old.value, new.value); new.won_at := old.won_at;
  end if;
  if new.status in ('won', 'lost') and old.status not in ('won', 'lost') then
    update client_lead_work set next_at = null, updated_at = now() where lead_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists client_lead_change on public.client_leads;
create trigger client_lead_change before update on public.client_leads for each row execute function public.client_lead_change();

-- ---------------------------------------------------------------- working the leads

-- Day 1, 2, 4, 7, 10 and 14, calls and messages in turn. Then a message a month, six times.
create or replace function public.lead_next(p_client uuid, p_first date, p_step integer, p_now timestamptz) returns table (step smallint, how text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare d integer[] := array[1, 2, 4, 7, 10, 14]; i integer; v_today date := (p_now at time zone 'Europe/London')::date;
begin
  for i in (greatest(p_step, 0) + 1)..6 loop
    if p_first + d[i] > v_today then
      return query select i::smallint, case when i % 2 = 1 then 'call' else 'message' end, public.sales_open(p_client, (p_first + d[i])::timestamp at time zone 'Europe/London');
      return;
    end if;
  end loop;
  i := greatest(p_step + 1, 7);
  if i <= 12 then return query select i::smallint, 'message'::text, public.sales_open(p_client, (v_today + 30)::timestamp at time zone 'Europe/London'); end if;
end $$;

create or replace function public.lead_result(p_lead uuid, p_result text, p jsonb default '{}') returns uuid
language plpgsql security definer set search_path = public as $$
declare l client_leads; w client_lead_work; v_now timestamptz := now(); v_today date := (now() at time zone 'Europe/London')::date; v_at timestamptz := nullif(p ->> 'at', '')::timestamptz; v_value numeric; v_why text := nullif(left(trim(p ->> 'why'), 300), ''); x record; v uuid; v_msg boolean;
begin
  select * into l from client_leads where id = p_lead for update;
  if not found or not public.lead_sees(l.client_id) then raise exception 'That lead isn''t there any more.'; end if;
  if p_result is null or p_result not in ('no_answer', 'messaged', 'call_back', 'booked', 'won', 'not_for_them', 'stop', 'note') then raise exception 'Pick what happened.'; end if;
  insert into client_lead_work (lead_id, client_id) values (l.id, l.client_id) on conflict do nothing;
  select * into w from client_lead_work where lead_id = l.id for update;
  if w.stopped and p_result <> 'note' then raise exception 'They asked us to stop, so nobody contacts them again.'; end if;
  if l.status in ('won', 'lost') and p_result <> 'note' then raise exception 'This one is finished. Open it again first.'; end if;
  if p_result in ('call_back', 'booked') then
    if v_at is null then raise exception 'Pick the day and time.'; end if;
    if v_at < v_now - interval '5 minutes' or v_at > v_now + interval '1 year' then raise exception 'Pick a day and time that''s still to come.'; end if;
  end if;
  if p_result = 'won' then
    v_value := nullif(p ->> 'value', '')::numeric;
    if v_value is null or v_value < 0 or v_value > 1000000000 then raise exception 'Put what they paid, or will pay. 0 if it''s free.'; end if;
  end if;
  if p_result = 'not_for_them' and v_why is null then raise exception 'Pick the reason.'; end if;
  if p_result = 'note' and nullif(trim(p ->> 'note'), '') is null then raise exception 'Write the note first.'; end if;

  insert into client_lead_tries (lead_id, client_id, person_id, result, for_when, note) values (l.id, l.client_id, auth.uid(), p_result, v_at, nullif(left(trim(coalesce(p ->> 'note', '')), 2000), '')) returning id into v;
  if p_result = 'note' then return v; end if;
  -- Dealt with, so nobody's phone or bell keeps asking.
  update notifications set read = true where about = l.id and kind in ('lead_new', 'lead_back') and not read;

  perform set_config('advatar.lead', 'us', true);
  update client_lead_work set tries = tries + 1, person_id = auth.uid(), first_day = coalesce(first_day, v_today), updated_at = v_now where lead_id = l.id returning * into w;
  if p_result = 'no_answer' then
    select exists (select 1 from client_lead_tries t where t.lead_id = l.id and t.result = 'messaged' and (t.at at time zone 'Europe/London')::date >= w.first_day) into v_msg;
    if w.step = 0 and not v_msg then
      update client_lead_work set next_how = 'message', next_at = v_now where lead_id = l.id;
    else
      select * into x from public.lead_next(l.client_id, w.first_day, w.step, v_now);
      update client_lead_work set step = coalesce(x.step, 13), next_how = coalesce(x.how, 'message'), next_at = x.at where lead_id = l.id;
    end if;
  elsif p_result = 'messaged' then
    update client_leads set status = 'contacted' where id = l.id and status = 'new';
    -- A time they gave us stands, whatever we send in between.
    if w.next_how = 'message' or w.next_at is null or w.next_at <= v_now then
      select * into x from public.lead_next(l.client_id, w.first_day, w.step, v_now);
      update client_lead_work set step = coalesce(x.step, 13), next_how = coalesce(x.how, 'message'), next_at = x.at where lead_id = l.id;
    end if;
  elsif p_result in ('call_back', 'booked') then
    update client_leads set status = case when p_result = 'booked' or l.status = 'booked' then 'booked' else 'contacted' end where id = l.id;
    update client_lead_work set step = 0, first_day = (v_at at time zone 'Europe/London')::date, next_how = case when p_result = 'booked' then 'booked' else 'call' end, next_at = v_at where lead_id = l.id;
  elsif p_result = 'won' then
    update client_leads set status = 'won', value = v_value, won_at = v_now, existing_customer = existing_customer or coalesce((p ->> 'existing')::boolean, false), lost_why = null where id = l.id;
    update client_lead_work set next_at = null where lead_id = l.id;
  else
    update client_leads set status = 'lost', lost_why = case when p_result = 'stop' then 'Asked us to stop' else v_why end where id = l.id;
    update client_lead_work set next_at = null, stopped = p_result = 'stop' where lead_id = l.id;
  end if;
  insert into client_lead_events (lead_id, kind, status, value) select l.id, case when p_result = 'won' then 'sale' else 'status' end, q.status, q.value from client_leads q where q.id = l.id and q.status is distinct from l.status;
  perform set_config('advatar.lead', '', true);
  return v;
end $$;

create or replace function public.lead_again(p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l client_leads; w client_lead_work;
begin
  select * into l from client_leads where id = p_lead for update;
  if not found or not public.lead_sees(l.client_id) then raise exception 'That lead isn''t there any more.'; end if;
  select * into w from client_lead_work where lead_id = p_lead;
  if w.stopped then raise exception 'They asked us to stop, so this one stays closed.'; end if;
  if l.status not in ('won', 'lost') then return; end if;
  if exists (select 1 from client_lead_owed where lead_id = p_lead and settled_at is not null) then raise exception 'We''ve already been paid for this one. Ask the CEO.'; end if;
  perform set_config('advatar.lead', 'us', true);
  update client_leads set status = 'contacted', won_at = null, value = null, lost_why = null where id = p_lead;
  insert into client_lead_work (lead_id, client_id, person_id, first_day, next_at) values (p_lead, l.client_id, auth.uid(), (now() at time zone 'Europe/London')::date, now())
    on conflict (lead_id) do update set next_at = now(), next_how = 'call', step = 0, first_day = excluded.first_day, person_id = excluded.person_id, updated_at = now();
  insert into client_lead_tries (lead_id, client_id, person_id, result) values (p_lead, l.client_id, auth.uid(), 'again');
  insert into client_lead_events (lead_id, kind, status) values (p_lead, 'status', 'contacted');
  perform set_config('advatar.lead', '', true);
end $$;

-- Their own honest score for a real call, on the same 10 points.
create or replace function public.lead_score(p_try uuid, p_got boolean[]) returns smallint
language plpgsql security definer set search_path = public as $$
declare v smallint;
begin
  if cardinality(p_got) is distinct from 10 or array_position(p_got, null) is not null then raise exception 'Tick or untick every point.'; end if;
  select count(*) filter (where g) into v from unnest(p_got) g;
  update client_lead_tries set points = p_got, score = v where id = p_try and person_id = auth.uid() and result in ('call_back', 'booked', 'won', 'not_for_them') and public.lead_sees(client_id);
  if not found then raise exception 'You can only score your own calls.'; end if;
  return v;
end $$;

create or replace function public.calls_to_make(p_client uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.next_at nulls last, q.lead_at desc), '[]') from (
    select l.id, l.client_id, c.name as client, l.name, l.phone is not null as phone, l.email is not null as email, l.status, l.lead_at, l.value, l.currency, l.lost_why, left(l.message, 160) as asked,
      w.next_at, w.next_how, w.tries, w.step, w.stopped, w.updated_at as at, w.person_id = auth.uid() as mine
    from client_lead_work w join client_leads l on l.id = w.lead_id join clients c on c.id = w.client_id join client_systems s on s.client_id = w.client_id
    where (p_client is null or w.client_id = p_client) and 'sales' = any (s.services) and s.ended is null and public.sells_for(w.client_id)
      and (w.next_at is not null or w.updated_at > now() - interval '30 days')
    order by w.next_at nulls last, l.lead_at desc limit 500) q;
$$;

-- The clients this person calls for, whether or not we've started.
create or replace function public.my_sales_clients() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'started', s.started_at is not null, 'paused', s.paused_at is not null, 'part', p.part, 'offer', o.name) order by c.name), '[]')
  from client_sales s join clients c on c.id = s.client_id join client_systems y on y.client_id = s.client_id
    left join client_sales_people p on p.client_id = s.client_id and p.person_id = auth.uid() left join client_offers o on o.client_id = s.client_id
  where 'sales' = any (y.services) and y.ended is null and public.sells_for(s.client_id);
$$;

create or replace function public.call_card(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l client_leads; v_phone text;
begin
  select * into l from client_leads where id = p_lead;
  if not found or not public.lead_sees(l.client_id) then return null; end if;
  v_phone := right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9);
  return jsonb_build_object(
    'lead', jsonb_build_object('id', l.id, 'name', l.name, 'email', l.email, 'phone', l.phone, 'message', l.message, 'source', l.source, 'utm_source', l.utm_source, 'utm_medium', l.utm_medium, 'status', l.status, 'value', l.value, 'currency', l.currency, 'lead_at', l.lead_at, 'won_at', l.won_at, 'from_advatar', l.from_advatar, 'existing_customer', l.existing_customer, 'lost_why', l.lost_why, 'is_test', l.is_test, 'extra', l.extra),
    'client', (select jsonb_build_object('id', c.id, 'name', c.name) from clients c where c.id = l.client_id),
    'work', (select to_jsonb(w) from client_lead_work w where w.lead_id = l.id),
    'tries', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'at', t.at, 'result', t.result, 'for_when', t.for_when, 'note', t.note, 'score', t.score, 'who', coalesce(nullif(trim(p.full_name), ''), 'Someone'), 'mine', t.person_id = auth.uid()) order by t.at desc), '[]') from client_lead_tries t left join profiles p on p.id = t.person_id where t.lead_id = l.id),
    'before', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'lead_at', q.lead_at, 'status', q.status) order by q.lead_at desc), '[]') from client_leads q where q.client_id = l.client_id and q.id <> l.id and not q.is_test
        and ((l.email is not null and lower(q.email) = lower(l.email)) or (char_length(v_phone) = 9 and right(regexp_replace(coalesce(q.phone, ''), '\D', '', 'g'), 9) = v_phone))),
    'offer', (select to_jsonb(o) - 'updated_by' from client_offers o where o.client_id = l.client_id),
    'script', (select coalesce(jsonb_agg(to_jsonb(s) order by s.kind desc, s.position), '[]') from client_scripts s where s.client_id = l.client_id),
    'from_number', (select from_number from client_sales where client_id = l.client_id));
end $$;

-- ---------------------------------------------------------------- the client's weekly update

create or replace function public.sales_numbers(p_client uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.sales_service_sees(p_client) then null else jsonb_build_object(
    'leads', (select count(*) from client_leads where client_id = p_client and not is_test and received_at > p_from and received_at <= p_to),
    'spoken', (select count(distinct t.lead_id) from client_lead_tries t join client_leads l on l.id = t.lead_id where t.client_id = p_client and not l.is_test and t.at > p_from and t.at <= p_to and t.result in ('call_back', 'booked', 'won', 'not_for_them', 'stop')),
    'booked', (select count(distinct t.lead_id) from client_lead_tries t join client_leads l on l.id = t.lead_id where t.client_id = p_client and not l.is_test and t.at > p_from and t.at <= p_to and t.result = 'booked'),
    'joined', (select count(*) from client_leads where client_id = p_client and not is_test and status = 'won' and won_at > p_from and won_at <= p_to),
    'money', (select coalesce(sum(value), 0) from client_leads where client_id = p_client and not is_test and status = 'won' and won_at > p_from and won_at <= p_to),
    'currency', (select coalesce(max(currency), 'GBP') from client_leads where client_id = p_client and status = 'won' and won_at > p_from and won_at <= p_to),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('why', why, 'n', n) order by n desc, why), '[]') from (select l.lost_why as why, count(*) as n from client_leads l where l.client_id = p_client and not l.is_test and l.status = 'lost' and l.lost_why is not null
        and exists (select 1 from client_lead_tries t where t.lead_id = l.id and t.result in ('not_for_them', 'stop') and t.at > p_from and t.at <= p_to) group by 1 order by 2 desc, 1 limit 3) z)) end;
$$;

-- From where the last one stopped, so nobody is counted twice or missed.
create or replace function public.sales_update_draft(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz;
begin
  if not public.sales_service_sees(p_client) then return null; end if;
  select coalesce((select max(to_at) from client_sales_updates where client_id = p_client), (select started_at from client_sales where client_id = p_client)) into v_from;
  if v_from is null then return null; end if;
  return jsonb_build_object('from_at', v_from, 'to_at', now(), 'numbers', public.sales_numbers(p_client, v_from, now()));
end $$;

create or replace function public.sales_update_send(p_client uuid, p_words text) returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t send this.'; end if;
  if char_length(trim(coalesce(p_words, ''))) < 10 then raise exception 'Add a line or two in your own words first.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text, 96));
  d := public.sales_update_draft(p_client);
  if d is null then raise exception 'We haven''t started calling for them yet.'; end if;
  if (d ->> 'from_at')::timestamptz > now() - interval '10 minutes' and exists (select 1 from client_sales_updates where client_id = p_client) then raise exception 'You''ve just sent one.'; end if;
  insert into client_sales_updates (client_id, from_at, to_at, numbers, words, sent_by) values (p_client, (d ->> 'from_at')::timestamptz, (d ->> 'to_at')::timestamptz, d -> 'numbers', left(trim(p_words), 2000), auth.uid());
  perform public.sales_tell_client(p_client, 'sales-update:' || p_client || ':' || now()::text, 'Your sales this week', 'Who asked, who we spoke to, and who joined.');
  perform system_sync(p_client);
end $$;

-- ---------------------------------------------------------------- what we're owed. CEO only.

create or replace function public.sales_owed_rows(p_client uuid) returns table (lead_id uuid, client_id uuid, name text, won_at timestamptz, value numeric, currency text, ours boolean, existing boolean, counts boolean, why text, amount numeric, refunded_at timestamptz, settled_at timestamptz, settled_amount numeric, given_back_at timestamptz, due numeric)
language sql stable security definer set search_path = public as $$
  select z.*, case when z.settled_at is not null then case when z.refunded_at is not null and z.given_back_at is null and t.refund_off then -z.settled_amount else 0 end
      when z.counts and not (z.refunded_at is not null and t.refund_off) then coalesce(z.amount, 0) else 0 end
  from (select l.id, l.client_id, l.name, coalesce(l.won_at, l.updated_at) as won_at, l.value, l.currency, l.from_advatar, l.existing_customer,
      l.from_advatar and not l.existing_customer and coalesce(o.counts, true) or coalesce(o.counts, false) and not l.existing_customer as counts, o.why,
      case when t.per_sale is not null then t.per_sale else round(l.value * t.share / 100, 2) end as amount, o.refunded_at, o.settled_at, o.settled_amount, o.given_back_at
    from client_leads l join client_sales_terms t on t.client_id = l.client_id left join client_lead_owed o on o.lead_id = l.id
    where l.status = 'won' and not l.is_test and (p_client is null or l.client_id = p_client)) z join client_sales_terms t on t.client_id = z.client_id
  where public.is_ceo_role();
$$;

create or replace function public.sales_owed(p_client uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_ceo_role() then null else coalesce(jsonb_agg(to_jsonb(r) order by r.won_at desc), '[]') end from public.sales_owed_rows(p_client) r;
$$;

create or replace function public.sales_owed_all() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_ceo_role() then null else coalesce(jsonb_agg(jsonb_build_object('client_id', z.client_id, 'client', c.name, 'due', z.due, 'paid', z.paid, 'sales', z.n, 'paid_when', t.paid_when) order by z.due desc, c.name), '[]') end
  from (select client_id, sum(due) as due, sum(coalesce(settled_amount, 0) - case when given_back_at is not null then settled_amount else 0 end) as paid, count(*) filter (where due <> 0) as n from public.sales_owed_rows(null) group by 1) z join clients c on c.id = z.client_id join client_sales_terms t on t.client_id = z.client_id;
$$;

create or replace function public.sales_owed_set(p_lead uuid, p_what text, p_on boolean, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare l client_leads; o client_lead_owed;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  select * into l from client_leads where id = p_lead and status = 'won';
  if not found then raise exception 'That sale isn''t there any more.'; end if;
  insert into client_lead_owed (lead_id) values (p_lead) on conflict do nothing;
  select * into o from client_lead_owed where lead_id = p_lead for update;
  if p_what = 'counts' then
    if o.settled_at is not null then raise exception 'We''ve already been paid for this one.'; end if;
    if nullif(trim(p_why), '') is null then raise exception 'Say why, in a few words.'; end if;
    if p_on and l.existing_customer then raise exception 'They were already a customer before us, so this one never counts.'; end if;
    update client_lead_owed set counts = p_on, why = left(trim(p_why), 300) where lead_id = p_lead;
  elsif p_what = 'existing' then
    if o.settled_at is not null then raise exception 'We''ve already been paid for this one.'; end if;
    update client_leads set existing_customer = p_on where id = p_lead;
  elsif p_what = 'refunded' then
    update client_lead_owed set refunded_at = case when p_on then now() end where lead_id = p_lead;
  else raise exception 'Pick what to change.'; end if;
end $$;

-- "They've paid us for these." The amounts are fixed from then on.
create or replace function public.sales_owed_paid(p_client uuid, p_leads uuid[]) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; v numeric := 0;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can change this.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text, 97));
  for r in select * from public.sales_owed_rows(p_client) q where q.due <> 0 and q.lead_id = any (p_leads) loop
    if r.due < 0 then
      update client_lead_owed set given_back_at = now() where lead_id = r.lead_id;
    else
      insert into client_lead_owed (lead_id, settled_at, settled_amount) values (r.lead_id, now(), r.due) on conflict (lead_id) do update set settled_at = now(), settled_amount = excluded.settled_amount;
    end if;
    v := v + r.due;
  end loop;
  perform system_sync(p_client);
  return v;
end $$;

-- ---------------------------------------------------------------- the steps

create or replace function public.service_runs(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cs client_systems; g record; k text;
begin
  select * into cs from client_systems where client_id = p_client;
  if not found or cs.ended is not null then return; end if;
  for g in select id, service from system_stages where service is not null loop
    foreach k in array g.service loop
      if k = any (cs.services) and cs.stage_id >= 5 then
        insert into client_stage_runs (client_id, stage_id, cycle, label) values (p_client, g.id, k, case k when 'web' then 'Website' when 'app' then 'App or CRM' end)
          on conflict (client_id, stage_id, cycle) do update set state = 'open', finished_at = null, note = null where client_stage_runs.state = 'closed' and client_stage_runs.note in ('Switched off', 'Moved by hand');
      else
        update client_stage_runs set state = 'closed', finished_at = now(), note = 'Switched off' where client_id = p_client and stage_id = g.id and cycle = k and state = 'open';
      end if;
    end loop;
  end loop;
end $$;

-- A client who already had a website when this arrived isn't given its steps. This starts them by hand.
create or replace function public.service_begin(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r client_stage_runs;
begin
  select * into r from client_stage_runs where id = p_run for update;
  if not found or not public.sales_sees(r.client_id) or r.stage_id < 13 then raise exception 'That isn''t there any more.'; end if;
  if r.state = 'open' then return; end if;
  delete from client_steps where run_id = p_run;
  update client_stage_runs set state = 'open', starts_at = now(), finished_at = null, finished_by = null, note = null where id = p_run;
  perform system_sync(r.client_id);
end $$;

create or replace function public.service_auto(p_key text, r public.client_stage_runs) returns table (why text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare t timestamptz; v text; n integer;
begin
  if p_key = 'svc_offer' then
    select o.ok_at, 'Approved by ' || o.ok_name into t, v from client_offers o where o.client_id = r.client_id and o.ok_at is not null;
  elsif p_key = 'svc_script' then
    n := public.sales_practised(r.client_id);
    if n >= 5 and exists (select 1 from client_scripts s where s.client_id = r.client_id and s.kind = 'part') then t := now(); v := 'Script written, and ' || n || ' practice calls done'; end if;
  elsif p_key = 'svc_people' then
    if exists (select 1 from client_sales_people s where s.client_id = r.client_id and s.part = 'main') then t := now(); v := 'Everyone who calls for them has passed the training'; end if;
  elsif p_key = 'svc_hours' then
    if exists (select 1 from client_sales s where s.client_id = r.client_id and s.hours_set) and (select count(*) from client_sales_people s where s.client_id = r.client_id and s.part in ('main', 'cover')) = 2 then t := now(); v := 'Someone calls, someone covers, and the hours are set'; end if;
  elsif p_key = 'svc_test' then
    select min(l.received_at) into t from client_leads l where l.client_id = r.client_id and l.received_at >= r.starts_at; v := 'A lead arrived from their form or CRM';
  elsif p_key = 'svc_next' then
    if exists (select 1 from client_offers o where o.client_id = r.client_id and o.next_steps is not null and o.welcomed_by is not null) then t := now(); v := 'It''s on the offer sheet'; end if;
  elsif p_key = 'svc_listen' then
    select max(q.ok_at), count(*) into t, n from client_sales_recordings q where q.client_id = r.client_id and q.ok_at is not null; v := 'The client is happy with 2 calls';
    if n < 2 then t := null; end if;
  elsif p_key = 'svc_start' then
    select s.started_at, 'We''ve started calling' into t, v from client_sales s where s.client_id = r.client_id and s.started_at is not null;
  elsif p_key = 'svc_update' and r.period_start is not null then
    select min(u.sent_at) into t from client_sales_updates u where u.client_id = r.client_id and (u.sent_at at time zone 'Europe/London')::date between r.period_start and r.period_end; v := 'The weekly update was sent';
  elsif p_key = 'svc_owed' and r.period_end is not null then
    -- Worked out here rather than through the CEO-only list, because the steps update themselves for everyone.
    if exists (select 1 from client_sales_terms q where q.client_id = r.client_id) and not exists (
        select 1 from client_leads l left join client_lead_owed o on o.lead_id = l.id where l.client_id = r.client_id and l.status = 'won' and not l.is_test and not l.existing_customer and coalesce(o.counts, l.from_advatar)
          and o.settled_at is null and o.refunded_at is null and (coalesce(l.won_at, l.updated_at) at time zone 'Europe/London')::date <= r.period_end) then t := now(); v := 'Nothing left to be paid for'; end if;
  elsif p_key = 'web_test' then
    select min(l.received_at) into t from client_leads l join build_sites s on s.id = l.site_id where l.client_id = r.client_id and l.received_at >= r.starts_at and s.role = case r.cycle when 'app' then 'crm' else 'site' end; v := 'A form from it reached us';
  end if;
  if t is not null then return query select v, t; end if;
end $$;

-- These are done on the Sales tab, so a tick by hand would say something that isn't true.
create or replace function public.service_steps_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.done_at is not null and old.done_at is null and new.auto_why is null and auth.uid() is not null
     and exists (select 1 from system_steps where id = new.step_id and auto_key in ('svc_offer', 'svc_script', 'svc_people', 'svc_hours', 'svc_listen', 'svc_start', 'svc_update')) then
    raise exception 'This ticks itself when it''s done on their Sales tab.';
  end if;
  return new;
end $$;
drop trigger if exists service_steps_guard on public.client_steps;
create trigger service_steps_guard before update of done_at on public.client_steps for each row execute function public.service_steps_guard();

do $$
declare v text := pg_get_functiondef('public.system_sync(uuid)'::regprocedure); o text := v;
begin
  if v not like '%service_runs%' then
    v := replace(v, 'where id >= 7 order by id loop', 'where id >= 7 and service is null order by id loop');
    v := replace(v, 'for r in select * from client_stage_runs where client_id = p_client and state = ''open'' loop', 'perform public.service_runs(p_client); for r in select * from client_stage_runs where client_id = p_client and state = ''open'' loop');
    v := replace(v, 'v_flags := cs.services;', 'v_flags := cs.services; if ''sales'' = any (cs.services) and exists (select 1 from client_sales q where q.client_id = p_client and q.started_at is not null and q.paused_at is null) then v_flags := v_flags || ''calling''::text; end if;');
    v := replace(v, 'from system_auto(k, r, cs) loop', 'from system_auto(k, r, cs) union all select * from public.service_auto(k, r) loop');
    if v not like '%service is null order by id%' or v not like '%service_runs%' or v not like '%calling%' or v not like '%service_auto%' then raise exception 'The steps couldn''t be joined up. Tell Claude: 0096, system_sync.'; end if;
    execute v;
  end if;
  v := pg_get_functiondef('public.system_due(text, public.client_stage_runs, public.client_systems)'::regprocedure);
  if v not like '%golive%' then
    v := replace(v, 'when ''start'' then r.starts_at', 'when ''start'' then r.starts_at when ''golive'' then (select x.done_at from client_steps x join system_steps y on y.id = x.step_id where x.run_id = r.id and y.key = ''s14-live'')');
    if v not like '%golive%' then raise exception 'The due times couldn''t be joined up. Tell Claude: 0096, system_due.'; end if;
    execute v;
  end if;
end $$;

-- ---------------------------------------------------------------- reminders

create or replace function public.leads_due(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare r record; who record; l timestamp := p_now at time zone 'Europe/London';
begin
  if not pg_try_advisory_xact_lock(9600096) then return; end if;
  for r in select w.*, c.name as client, q.received_at >= s.started_at as fresh from client_lead_work w join client_leads q on q.id = w.lead_id join clients c on c.id = w.client_id join client_sales s on s.client_id = w.client_id join client_systems y on y.client_id = w.client_id
      where w.next_at is not null and w.next_at <= p_now + interval '6 minutes' and w.next_at > p_now - interval '3 days' and s.started_at is not null and s.paused_at is null and 'sales' = any (y.services) and y.ended is null loop
    if r.tries = 0 and r.fresh then
      if r.next_at <= p_now + interval '5 minutes' then
        for who in select person_id from client_sales_people where client_id = r.client_id and part = 'main' loop
          perform alert_add(who.person_id, 'lead:' || r.lead_id, 'lead_new', 'New lead for ' || r.client, 'Call within 5 minutes.', '/app/calls/' || r.lead_id, true, null, r.lead_id);
        end loop;
      end if;
      if r.next_at <= p_now - interval '5 minutes' then
        for who in select person_id from client_sales_people where client_id = r.client_id and part = 'cover' loop
          perform alert_add(who.person_id, 'lead-cover:' || r.lead_id, 'lead_new', 'New lead for ' || r.client, 'Nobody has called them yet.', '/app/calls/' || r.lead_id, true, null, r.lead_id);
        end loop;
      end if;
      if r.next_at <= p_now - interval '1 hour' then
        for who in select id from client_lead(r.client_id) id loop
          perform alert_add(who.id, 'lead-late:' || r.lead_id, 'lead_late', 'A lead for ' || r.client || ' hasn''t been called', 'It''s been over an hour.', '/app/clients/' || r.client_id || '?tab=sales', true, null, r.client_id);
        end loop;
      end if;
    elsif r.tries > 0 and r.step = 0 and r.next_how in ('call', 'booked') and r.next_at > p_now - interval '30 minutes' then
      for who in select coalesce(r.person_id, (select person_id from client_sales_people where client_id = r.client_id and part = 'main')) as id loop
        perform alert_add(who.id, 'lead-at:' || r.lead_id || ':' || r.next_at, 'lead_back', case when r.next_how = 'booked' then 'Booked in at ' else 'Call back at ' end || to_char(r.next_at at time zone 'Europe/London', 'HH24:MI'), 'A lead for ' || r.client, '/app/calls/' || r.lead_id, false, r.next_at + interval '1 hour', r.lead_id);
      end loop;
    end if;
  end loop;
  -- Once, when their day starts: how many follow-ups there are.
  for r in select p.person_id, count(*) as n from client_sales_people p join client_sales s on s.client_id = p.client_id join client_systems y on y.client_id = p.client_id join client_lead_work w on w.client_id = p.client_id
      where p.part = 'main' and s.started_at is not null and s.paused_at is null and 'sales' = any (y.services) and y.ended is null and extract(isodow from l)::smallint = any (s.days) and l::time >= s.hours_from and l::time < '12:00'
        and w.next_at < (l::date + 1)::timestamp at time zone 'Europe/London' group by 1 loop
    perform alert_add(r.person_id, 'calls:' || l::date, 'calls_today', case when r.n = 1 then '1 lead to follow up today' else r.n || ' leads to follow up today' end, 'They''re in Calls to make, in order.', '/app/calls', false, (l::date + time '18:00') at time zone 'Europe/London');
  end loop;
end $$;

create or replace function public.alerts_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.alerts_due();
  perform public.alerts_live();
  -- A problem here must never stop the alerts above from going.
  begin perform public.happy_due(); exception when others then raise warning 'happy_due: %', sqlerrm; end;
  begin perform public.leads_due(); exception when others then raise warning 'leads_due: %', sqlerrm; end;
  update push_keys set ticked_at = now();
  perform public.alerts_ping();
end $$;

-- ---------------------------------------------------------------- the words

create or replace function public.service_load(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare a jsonb; i integer := 0; n integer := 0; m integer; r record;
begin
  for a in select * from jsonb_array_elements(coalesce(p -> 'stages', '[]')) loop
    insert into system_stages (id, name, goal, done_when, always, service) values ((a ->> 'id')::smallint, a ->> 'n', a ->> 'goal', a ->> 'done', a ->> 'always', (select array_agg(z) from jsonb_array_elements_text(a -> 'for') z)) on conflict (id) do nothing;
    get diagnostics m = row_count;
    -- Clients who already had this when it arrived aren't given its steps.
    if m > 0 then
      n := n + 1;
      insert into client_stage_runs (client_id, stage_id, cycle, label, state) select cs.client_id, (a ->> 'id')::smallint, k, case k when 'web' then 'Website' when 'app' then 'App or CRM' end, 'before'
        from client_systems cs cross join jsonb_array_elements_text(a -> 'for') k where k = any (cs.services) and cs.stage_id >= 5 on conflict do nothing;
    end if;
  end loop;
  for a in select * from jsonb_array_elements(coalesce(p -> 'script', '[]')) loop
    i := i + 10;
    insert into client_scripts (key, kind, position, title, say, tip, minutes) values (a ->> 'k', a ->> 'kind', i, a ->> 't', a ->> 'say', a ->> 'tip', (a ->> 'm')::smallint) on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  for a in select * from jsonb_array_elements(coalesce(p -> 'steps', '[]')) loop
    insert into system_steps (key, stage_id, position, text, how, owner, must, due, needs, auto_key, link)
      values (a ->> 'k', (a ->> 's')::smallint, coalesce((a ->> 'p')::integer, 900), a ->> 't', a ->> 'how', coalesce(a ->> 'o', 'lead'), coalesce((a ->> 'm')::boolean, false), a ->> 'due', coalesce((select array_agg(z) from jsonb_array_elements_text(a -> 'needs') z), '{}'), a ->> 'auto', a ->> 'link') on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  for r in select client_id from client_systems where ended is null and services && array['web', 'app', 'sales'] loop perform system_sync(r.client_id); end loop;
  return 'Added ' || n || ' lines.';
end $$;

-- ---------------------------------------------------------------- who may press what

do $$
declare f text;
begin
  foreach f in array array['sales_check_save(uuid, jsonb, boolean)', 'sales_check_decide(uuid, boolean, text)', 'sales_terms_save(uuid, jsonb)', 'offer_save(uuid, jsonb)', 'offer_ask(uuid)', 'script_copy(uuid)', 'script_save(uuid, text, text, text)',
    'sales_people_set(uuid, uuid, text)', 'sales_hours_save(uuid, time, time, smallint[], text)', 'recording_add(uuid, text, text)', 'recording_remove(uuid)', 'recordings_ask(uuid)', 'sales_answer(uuid, text, boolean, text, text, text)', 'my_sales()',
    'practice_start_for(uuid)', 'sales_ready(uuid)', 'sales_start(uuid, boolean)', 'lead_result(uuid, text, jsonb)', 'lead_again(uuid)', 'lead_score(uuid, boolean[])', 'calls_to_make(uuid)', 'my_sales_clients()', 'sales_can_call()', 'call_card(uuid)',
    'sales_numbers(uuid, timestamptz, timestamptz)', 'sales_update_draft(uuid)', 'sales_update_send(uuid, text)', 'sales_owed(uuid)', 'sales_owed_all()', 'sales_owed_set(uuid, text, boolean, text)', 'sales_owed_paid(uuid, uuid[])', 'service_begin(uuid)',
    'sells_for(uuid)', 'sales_service_sees(uuid)', 'lead_sees(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['sales_leads_30(uuid)', 'sales_check_missing(uuid)', 'sales_switch_guard()', 'offer_missing(uuid)', 'sales_tell_client(uuid, text, text, text)', 'sales_person_ok(uuid)', 'sales_people_guard()', 'sales_practised(uuid)', 'sales_open(uuid, timestamptz)',
    'lead_work_make(uuid, timestamptz)', 'client_lead_in()', 'client_lead_in_after()', 'client_lead_change()', 'lead_next(uuid, date, integer, timestamptz)', 'sales_owed_rows(uuid)', 'service_runs(uuid)', 'service_auto(text, public.client_stage_runs)', 'leads_due(timestamptz)', 'service_load(jsonb)', 'service_steps_guard()', 'alerts_tick()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  grant execute on function public.leads_due(timestamptz) to service_role;
end $$;

notify pgrst, 'reload schema';
