-- 0090: Sales. Call mode, recordings matched to the right client, proposals
-- drafted from the call, the CEO's OK before a link can go out, and call
-- reviews.
--
-- NOTHING IS DELETED, and it is safe to run twice. The script table starts
-- EMPTY on purpose: this repository is public, so the words are loaded
-- separately.
--
-- sales_script      what to say and ask on each call, and answers to worries
-- sales_calls       each call run in call mode: the answers and the result
-- proposal_sources  where each line of a drafted proposal came from
-- call_reviews      how a call went. Only the person on it and the CEO read it
--
-- Clients and videographers see none of it. A recording is seen by the CEO,
-- the operations manager on that client, and the person who was on it.

do $$ begin
  if to_regclass('public.system_messages') is null then raise exception 'Run database updates 0088 and 0089 first.'; end if;
end $$;

alter table public.system_settings add column if not exists sales_template_id uuid references public.proposal_templates (id) on delete set null;

create table if not exists public.sales_script (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  call text not null check (call in ('discovery', 'meeting', 'worry', 'fit')),
  part_id uuid references public.sales_script (id) on delete cascade,
  position integer not null default 0,
  title text not null check (char_length(title) between 1 and 500),
  say text check (char_length(say) <= 3000),
  tip text check (char_length(tip) <= 1000),
  minutes smallint check (minutes between 1 and 120),
  field text check (field ~ '^[a-z_]{2,30}$'),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists sales_script_order on public.sales_script (call, position);
comment on column public.sales_script.part_id is 'Empty for a part of the call (or a worry). Set for a question inside a part.';
comment on column public.sales_script.field is 'What the answer is about, so it can fill in later lines and the proposal.';

create table if not exists public.sales_calls (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  call text not null check (call in ('discovery', 'meeting')),
  started_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  answers jsonb not null default '{}',
  notes text check (char_length(notes) <= 8000),
  fit text[] not null default '{}' check (fit <@ array['problem', 'money', 'decider', 'soon', 'proud']),
  outcome text check (outcome in ('good', 'ceo', 'notyet', 'yes', 'thinking', 'no')),
  decided_by uuid references public.profiles (id) on delete set null
);
create index if not exists sales_calls_client on public.sales_calls (client_id, started_at desc);

alter table public.fathom_calls add column if not exists person_id uuid references public.profiles (id) on delete set null;
alter table public.fathom_calls add column if not exists sales_call_id uuid references public.sales_calls (id) on delete set null;
alter table public.fathom_calls add column if not exists transcript jsonb;
alter table public.fathom_calls add column if not exists started_at timestamptz;
alter table public.fathom_calls add column if not exists ended_at timestamptz;
alter table public.fathom_calls add column if not exists invitees text[] not null default '{}';
alter table public.fathom_calls add column if not exists matched_by text;
alter table public.fathom_calls add column if not exists dismissed_at timestamptz;

alter table public.proposals add column if not exists approval_asked_at timestamptz;
alter table public.proposals add column if not exists approval_asked_by uuid references public.profiles (id) on delete set null;
alter table public.proposals add column if not exists approved_at timestamptz;
alter table public.proposals add column if not exists approved_by uuid references public.profiles (id) on delete set null;
alter table public.proposals add column if not exists approval_note text;

create table if not exists public.proposal_sources (
  proposal_id uuid primary key references public.proposals (id) on delete cascade,
  facts jsonb not null default '[]',
  ask jsonb not null default '[]',
  decide jsonb not null default '[]',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.call_reviews (
  call_id uuid primary key references public.fathom_calls (id) on delete cascade,
  client_id uuid references public.clients (id) on delete cascade,
  person_id uuid references public.profiles (id) on delete cascade,
  missed jsonb not null default '[]',
  ours_pct smallint check (ours_pct between 0 and 100),
  good text,
  good_quote text,
  improve text,
  improve_quote text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- who sees what

-- The people who sell: not videographers, not clients.
create or replace function public.is_sales_team()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role() in ('ceo', 'operations_manager', 'staff'), false);
$$;

create or replace function public.sales_sees(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_sales_team() and public.can_see_client(p_client), false);
$$;

alter table public.sales_script enable row level security;
alter table public.sales_calls enable row level security;
alter table public.proposal_sources enable row level security;
alter table public.call_reviews enable row level security;

drop policy if exists "sales_script: sales team reads" on public.sales_script;
create policy "sales_script: sales team reads" on public.sales_script for select using (public.is_sales_team());
drop policy if exists "sales_script: ceo adds" on public.sales_script;
create policy "sales_script: ceo adds" on public.sales_script for insert with check (public.is_ceo_role());
drop policy if exists "sales_script: ceo changes" on public.sales_script;
create policy "sales_script: ceo changes" on public.sales_script for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "sales_calls: team on the client reads" on public.sales_calls;
create policy "sales_calls: team on the client reads" on public.sales_calls for select using (public.sales_sees(client_id));

drop policy if exists "proposal_sources: read" on public.proposal_sources;
create policy "proposal_sources: read" on public.proposal_sources for select
  using (exists (select 1 from public.proposals p where p.id = proposal_id and public.can_see_deal(p.deal_id)));
drop policy if exists "proposal_sources: add" on public.proposal_sources;
create policy "proposal_sources: add" on public.proposal_sources for insert
  with check (created_by = auth.uid() and exists (select 1 from public.proposals p where p.id = proposal_id and public.can_see_deal(p.deal_id)));

drop policy if exists "call_reviews: the person and the ceo" on public.call_reviews;
create policy "call_reviews: the person and the ceo" on public.call_reviews for select using (person_id = auth.uid() or public.is_ceo_role());

-- Recordings: management as before, plus the person who was on the call.
drop policy if exists "fathom_calls: the person on it reads" on public.fathom_calls;
create policy "fathom_calls: the person on it reads" on public.fathom_calls for select
  using (client_id is not null and public.sales_sees(client_id) and (person_id = auth.uid() or created_by = auth.uid()));
drop policy if exists "fathom_calls: sales adds their own" on public.fathom_calls;
create policy "fathom_calls: sales adds their own" on public.fathom_calls for insert
  with check (client_id is not null and public.sales_sees(client_id) and source = 'manual' and created_by = auth.uid());

revoke all on public.sales_script, public.sales_calls, public.proposal_sources, public.call_reviews from anon, authenticated;
grant select on public.sales_script, public.sales_calls, public.proposal_sources, public.call_reviews to authenticated;
grant insert, update on public.sales_script to authenticated;
grant insert on public.proposal_sources to authenticated;
grant all on public.sales_script, public.sales_calls, public.proposal_sources, public.call_reviews to service_role;

-- ---------------------------------------------------------------- telling the System something happened

create or replace function public.system_tell(p_client uuid, p_key text, p_why text)
returns void language sql security definer set search_path = public as $$
  update client_steps x set done_at = now(), done_by = null, auto_why = left(p_why, 300)
    from system_steps y, client_stage_runs r
    where y.id = x.step_id and r.id = x.run_id and x.client_id = p_client and y.key = p_key and r.state = 'open' and x.done_at is null and x.skipped_at is null;
$$;

-- ---------------------------------------------------------------- call mode

create or replace function public.sales_call_start(p_client uuid, p_call text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if p_call not in ('discovery', 'meeting') then raise exception 'Pick a call.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text || auth.uid()::text, 90));
  -- Closed the tab by mistake? Carry on with the same call.
  select id into v_id from sales_calls where client_id = p_client and call = p_call and started_by = auth.uid() and finished_at is null and started_at > now() - interval '3 hours'
    order by started_at desc limit 1;
  if v_id is null then
    insert into sales_calls (client_id, call, started_by) values (p_client, p_call, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.sales_call_answer(p_call uuid, p_question uuid, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare c sales_calls; s sales_script; v text := left(trim(coalesce(p_text, '')), 4000);
begin
  select * into c from sales_calls where id = p_call for update;
  if not found or not public.sales_sees(c.client_id) then raise exception 'That call isn''t there any more.'; end if;
  if p_question is null then
    update sales_calls set notes = nullif(left(coalesce(p_text, ''), 8000), '') where id = p_call;
    return;
  end if;
  select * into s from sales_script where id = p_question;
  if not found then raise exception 'That question isn''t there any more.'; end if;
  -- The question is kept with the answer, so changing the script later doesn't change what was asked.
  update sales_calls set answers = case when v = '' then answers - p_question::text
    else answers || jsonb_build_object(p_question::text, jsonb_build_object('q', s.title, 'field', s.field, 'a', v)) end where id = p_call;
end $$;

create or replace function public.sales_call_finish(p_call uuid, p_fit text[], p_outcome text)
returns text language plpgsql security definer set search_path = public as $$
declare c sales_calls; v_out text; v_name text; n integer; v_words text;
begin
  select * into c from sales_calls where id = p_call for update;
  if not found or not public.sales_sees(c.client_id) then raise exception 'That call isn''t there any more.'; end if;
  if c.call = 'discovery' then
    n := cardinality(coalesce(p_fit, '{}'));
    v_out := case when n = 5 then 'good' when n = 4 then 'ceo' else 'notyet' end;
    if v_out = 'ceo' and public.is_ceo_role() then v_out := case when p_outcome = 'notyet' then 'notyet' else 'good' end; end if;
  else
    if p_outcome is null or p_outcome not in ('yes', 'thinking', 'no') then raise exception 'Say how it ended.'; end if;
    v_out := p_outcome;
  end if;
  select name into v_name from clients where id = c.client_id;
  v_words := case v_out when 'good' then 'good fit' when 'ceo' then '4 out of 5, the CEO decides' when 'notyet' then 'not yet' when 'yes' then 'they said yes' when 'thinking' then 'still deciding' else 'they said no' end;
  update sales_calls set finished_at = coalesce(finished_at, now()), fit = coalesce(p_fit, '{}'), outcome = v_out where id = p_call;
  if c.finished_at is null then
    insert into client_activity (client_id, kind, summary, meta, actor_id)
      values (c.client_id, 'sales_call', case c.call when 'discovery' then 'Discovery call: ' else 'Formal meeting: ' end || v_words, jsonb_build_object('sales_call_id', p_call), auth.uid());
    update clients set last_contacted_at = now() where id = c.client_id;
    if v_out = 'ceo' then
      insert into notifications (user_id, kind, title, body, href)
        select id, 'proposal', v_name || ': good fit?', 'They scored 4 out of 5 on the discovery call. You decide.', '/app/clients/' || c.client_id || '?tab=steps' from profiles where role = 'ceo';
    end if;
  end if;
  if c.call = 'discovery' then
    if (select count(*) from sales_script s where s.call = 'discovery' and s.part_id is not null and s.active and not (c.answers ? s.id::text)) = 0 then
      perform system_tell(c.client_id, 's2-script', 'Every answer was filled in on the call');
    end if;
    if exists (select 1 from jsonb_each(c.answers) j where j.value ->> 'field' = 'budget') then
      perform system_tell(c.client_id, 's2-budget', 'Their budget was noted on the call');
    end if;
    if v_out <> 'ceo' then perform system_tell(c.client_id, 's2-result', 'Marked on the call: ' || v_words); end if;
  elsif public.is_ceo_role() then
    perform system_tell(c.client_id, 's4-script', 'The meeting was run in call mode');
  end if;
  return v_out;
end $$;

create or replace function public.sales_call_decide(p_call uuid, p_good boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c sales_calls;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO decides this one.'; end if;
  update sales_calls set outcome = case when p_good then 'good' else 'notyet' end, decided_by = auth.uid() where id = p_call and call = 'discovery' returning * into c;
  if not found then raise exception 'That call isn''t there any more.'; end if;
  insert into client_activity (client_id, kind, summary, actor_id) values (c.client_id, 'sales_call', case when p_good then 'The CEO decided: good fit' else 'The CEO decided: not yet' end, auth.uid());
  perform system_tell(c.client_id, 's2-result', case when p_good then 'The CEO said good fit' else 'The CEO said not yet' end);
end $$;

-- ---------------------------------------------------------------- the CEO's OK

create or replace function public.proposals_approval()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_person boolean := auth.uid() is not null;
  v_ceo boolean := public.is_ceo_role();
  v_live constant text[] := array['sent', 'awaiting_payment', 'awaiting_cash', 'paid'];
begin
  if tg_op = 'INSERT' then
    if v_person and not coalesce(v_ceo, false) then
      if new.status <> 'draft' then raise exception 'A proposal starts as a draft.'; end if;
      new.approved_at := null; new.approved_by := null; new.approval_asked_at := null; new.approval_asked_by := null; new.approval_note := null; new.sent_at := null;
    end if;
    return new;
  end if;
  if v_person and not coalesce(v_ceo, false) then
    if new.approved_at is not null and (new.approved_at, new.approved_by) is distinct from (old.approved_at, old.approved_by) then
      raise exception 'Only the CEO can approve a proposal.';
    end if;
    new.code := old.code;
    new.deal_id := old.deal_id;
    if new.content is distinct from old.content then
      if old.status = any (v_live) then
        raise exception 'The client can already see this one, so it can''t be changed. Make a new version and the CEO will check it.';
      end if;
      -- Changed after the CEO looked: it needs looking at again.
      new.approved_at := null; new.approved_by := null; new.approval_asked_at := null; new.approval_asked_by := null;
    end if;
  end if;
  if new.status = any (v_live) and not (old.status = any (v_live)) and new.approved_at is null then
    if coalesce(v_ceo, false) then
      new.approved_at := now(); new.approved_by := auth.uid(); new.approval_note := null;
    else
      raise exception 'The CEO needs to approve this before the link can be sent.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists proposals_approval on public.proposals;
create trigger proposals_approval before insert or update on public.proposals for each row execute function public.proposals_approval();

create or replace function public.proposal_client(p_deal uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select client_id from proposal_deals where id = p_deal;
$$;

create or replace function public.proposal_ask(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p proposals; v_name text;
begin
  select * into p from proposals where id = p_id for update;
  if not found or not public.can_see_deal(p.deal_id) then raise exception 'You can''t see this proposal.'; end if;
  if p.status <> 'draft' then raise exception 'This one isn''t a draft any more.'; end if;
  if p.approved_at is not null then raise exception 'The CEO has already approved it.'; end if;
  if p.approval_asked_at > now() - interval '10 minutes' then return; end if;
  update proposals set approval_asked_at = now(), approval_asked_by = auth.uid(), approval_note = null where id = p_id;
  select business_name into v_name from proposal_deals where id = p.deal_id;
  insert into notifications (user_id, kind, title, body, href, email_pending)
    select id, 'proposal', v_name || ': proposal to approve', 'Check the package, the price and any special deal, then approve it.', '/app/prospects/deals/' || p.deal_id || '?v=' || p_id, true from profiles where role = 'ceo';
end $$;

create or replace function public.proposal_decide(p_id uuid, p_ok boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare p proposals; v_name text; v_who uuid;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can approve a proposal.'; end if;
  select * into p from proposals where id = p_id for update;
  if not found then raise exception 'That proposal isn''t there any more.'; end if;
  if p.status <> 'draft' then raise exception 'This one isn''t a draft any more.'; end if;
  if not p_ok and char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say what needs changing.'; end if;
  update proposals set approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approval_asked_at = case when p_ok then approval_asked_at end,
    approval_note = case when p_ok then null else left(trim(p_note), 1000) end where id = p_id;
  select business_name, owner_id into v_name, v_who from proposal_deals where id = p.deal_id;
  v_who := coalesce(p.approval_asked_by, p.created_by, v_who);
  if v_who is not null and v_who <> auth.uid() then
    insert into notifications (user_id, kind, title, body, href, email_pending)
      values (v_who, 'proposal', v_name || case when p_ok then ': approved' else ': one thing to change' end, case when p_ok then 'The link can be sent now.' else left(trim(p_note), 500) end, '/app/prospects/deals/' || p.deal_id || '?v=' || p_id, true);
  end if;
  if p_ok and proposal_client(p.deal_id) is not null then
    perform system_tell(proposal_client(p.deal_id), 's3-approve', 'The CEO approved the proposal');
  end if;
end $$;

-- ---------------------------------------------------------------- the starting words

create or replace function public.sales_load(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare a jsonb; b jsonb; v uuid; i integer := 0; k integer; n integer := 0; m integer;
begin
  for a in select * from jsonb_array_elements(p -> 'parts') loop
    i := i + 10; k := 0;
    insert into sales_script (key, call, position, title, say, tip, minutes, field) values (a ->> 'k', a ->> 'c', i, a ->> 't', a ->> 'say', a ->> 'tip', (a ->> 'm')::smallint, a ->> 'f') on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
    select id into v from sales_script where key = a ->> 'k';
    for b in select * from jsonb_array_elements(coalesce(a -> 'q', '[]')) loop
      k := k + 1;
      insert into sales_script (key, call, part_id, position, title, tip, field) values (b ->> 'k', a ->> 'c', v, i + k, b ->> 't', b ->> 'tip', b ->> 'f') on conflict do nothing;
      get diagnostics m = row_count; n := n + m;
    end loop;
  end loop;
  update system_steps set link = '/app/clients/{id}/call?kind=discovery' where key = 's2-script' and link is null;
  update system_steps set link = '/app/clients/{id}/call?kind=meeting' where key = 's4-script' and link is null;
  return 'Added ' || n || ' lines of the scripts. ' || (select count(*) from sales_script) || ' in total.';
end $$;

revoke all on function public.system_tell(uuid, text, text), public.proposals_approval(), public.proposal_client(uuid), public.sales_load(jsonb) from public, anon, authenticated;
grant execute on function public.system_tell(uuid, text, text) to service_role;
revoke all on function public.sales_call_start(uuid, text), public.sales_call_answer(uuid, uuid, text), public.sales_call_finish(uuid, text[], text), public.sales_call_decide(uuid, boolean), public.proposal_ask(uuid), public.proposal_decide(uuid, boolean, text) from public, anon;
grant execute on function public.sales_call_start(uuid, text), public.sales_call_answer(uuid, uuid, text), public.sales_call_finish(uuid, text[], text), public.sales_call_decide(uuid, boolean), public.proposal_ask(uuid), public.proposal_decide(uuid, boolean, text) to authenticated;
