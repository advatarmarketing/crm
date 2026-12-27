-- 0089: The message library.
--
-- Every message we send to a lead or client, kept in one place and shown
-- inside the step that needs it. Needs 0088 and its starting words first.
--
--   system_messages           the messages (the CEO edits; the team reads)
--   system_message_versions   what a message said before each change
--   client_messages           what was really sent, to whom, by whom
--
-- Nothing here sends anything. A person presses the button, then says
-- they sent it. The wording is loaded separately, because this
-- repository is public. Safe to run twice.

do $$ begin
  if to_regclass('public.client_steps') is null then raise exception 'Run database update 0088 first.'; end if;
end $$;

alter table public.system_settings add column if not exists review_link text;
alter table public.system_settings add column if not exists message_rules text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'system_settings_messages') then
    alter table public.system_settings add constraint system_settings_messages
      check ((review_link is null or (review_link ~* '^https://' and char_length(review_link) <= 500)) and char_length(coalesce(message_rules, '')) <= 4000);
  end if;
end $$;

create table if not exists public.system_messages (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  stage_id smallint references public.system_stages (id),
  position integer not null default 0,
  title text not null check (char_length(title) between 1 and 120),
  when_to_use text check (char_length(when_to_use) <= 600),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'dm', 'email')),
  subject text check (char_length(subject) <= 200),
  body text not null check (char_length(body) between 1 and 5000),
  who text not null default 'lead' check (who in ('lead', 'videographer', 'ceo')),
  steps uuid[] not null default '{}',
  ticks boolean not null default true,
  many boolean not null default false,
  money boolean not null default false,
  other_person boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists system_messages_stage on public.system_messages (stage_id, position);
comment on column public.system_messages.stage_id is 'Empty: can be needed at any time.';
comment on column public.system_messages.who is 'Who may send it: videographer (anyone on the client), lead (not videographers), ceo (only the CEO).';
comment on column public.system_messages.ticks is 'Sending it finishes the step it is on.';
comment on column public.system_messages.many is 'Normal to send more than once, e.g. for each video.';
comment on column public.system_messages.money is 'What was sent is only ever shown to the CEO.';
comment on column public.system_messages.other_person is 'Goes to somebody other than this client, e.g. whoever referred them.';

create table if not exists public.system_message_versions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.system_messages (id) on delete cascade,
  subject text,
  body text not null,
  replaced_at timestamptz not null default now(),
  replaced_by uuid references public.profiles (id) on delete set null
);
create index if not exists system_message_versions_message on public.system_message_versions (message_id, replaced_at desc);

create table if not exists public.client_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  message_id uuid not null references public.system_messages (id) on delete cascade,
  step_id uuid references public.client_steps (id) on delete set null,
  stage_id smallint not null,
  channel text not null check (channel in ('whatsapp', 'dm', 'email')),
  subject text,
  body text not null,
  money boolean not null default false,
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default now()
);
create index if not exists client_messages_client on public.client_messages (client_id, sent_at desc);

-- ---------------------------------------------------------------- who sees what

alter table public.system_messages enable row level security;
alter table public.system_message_versions enable row level security;
alter table public.client_messages enable row level security;

drop policy if exists "system_messages: team reads" on public.system_messages;
create policy "system_messages: team reads" on public.system_messages for select using (public.is_team());
drop policy if exists "system_messages: ceo adds" on public.system_messages;
create policy "system_messages: ceo adds" on public.system_messages for insert with check (public.is_ceo_role());
drop policy if exists "system_messages: ceo changes" on public.system_messages;
create policy "system_messages: ceo changes" on public.system_messages for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "system_message_versions: ceo reads" on public.system_message_versions;
create policy "system_message_versions: ceo reads" on public.system_message_versions for select using (public.is_ceo_role());

drop policy if exists "client_messages: team on the client reads" on public.client_messages;
create policy "client_messages: team on the client reads" on public.client_messages for select
  using (public.system_sees(client_id, stage_id) and (not money or public.is_ceo_role()));

revoke all on public.system_messages, public.system_message_versions, public.client_messages from anon, authenticated;
grant select on public.system_messages, public.system_message_versions, public.client_messages to authenticated;
grant insert, update on public.system_messages to authenticated;
grant all on public.system_messages, public.system_message_versions, public.client_messages to service_role;

-- ---------------------------------------------------------------- old versions are kept

create or replace function public.system_message_keep_version()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (old.subject, old.body) is distinct from (new.subject, new.body) then
    insert into system_message_versions (message_id, subject, body, replaced_by) values (old.id, old.subject, old.body, auth.uid());
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists system_message_keep_version on public.system_messages;
create trigger system_message_keep_version before update on public.system_messages for each row execute function public.system_message_keep_version();

-- ---------------------------------------------------------------- "Did you send it?" Yes

create or replace function public.system_message_sent(p_client uuid, p_message uuid, p_step uuid, p_channel text, p_subject text, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m system_messages; x client_steps; v_role text := public.current_role(); v_stage smallint; v_id uuid; v_owner text;
begin
  select * into m from system_messages where id = p_message;
  if not found or not public.is_team() then raise exception 'That message isn''t there any more.'; end if;
  if p_step is not null then
    select * into x from client_steps where id = p_step and client_id = p_client;
    if x.id is not null and not (x.step_id = any (m.steps)) then x := null; end if;
  end if;
  v_stage := coalesce(x.stage_id, m.stage_id, (select stage_id from client_systems where client_id = p_client), 1);
  if not public.system_sees(p_client, v_stage) then raise exception 'You can''t open this client.'; end if;
  if m.who = 'ceo' and v_role <> 'ceo' then raise exception 'Only the CEO sends this one.'; end if;
  if v_role = 'videographer' and m.who <> 'videographer' then raise exception 'The client lead sends this one.'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'The message is empty.'; end if;
  if (coalesce(p_subject, '') || p_body) ~ '\{\{|\}\}' then raise exception 'Fill in the missing details first.'; end if;

  -- One press, one record, even if the button is pressed twice.
  perform pg_advisory_xact_lock(hashtextextended(p_client::text || p_message::text, 89));
  select id into v_id from client_messages where client_id = p_client and message_id = p_message and body = left(p_body, 8000) and sent_at > now() - interval '1 minute' limit 1;
  if v_id is not null then return v_id; end if;

  insert into client_messages (client_id, message_id, step_id, stage_id, channel, subject, body, money, sent_by)
    values (p_client, p_message, x.id, v_stage, p_channel, nullif(left(trim(p_subject), 300), ''), left(p_body, 8000), m.money, auth.uid()) returning id into v_id;
  insert into client_activity (client_id, kind, summary, meta, actor_id)
    values (p_client, case when m.money then 'payment_message' else 'message_sent' end,
      'Sent "' || m.title || '"' || case p_channel when 'whatsapp' then ' on WhatsApp' when 'email' then ' by email' else ' by direct message' end,
      jsonb_build_object('client_message_id', v_id), auth.uid());
  if not m.other_person then
    update clients set last_contacted_at = now() where id = p_client;
  end if;
  if x.id is not null and m.ticks then
    select owner into v_owner from system_steps where id = x.step_id;
    if (select state from client_stage_runs where id = x.run_id) = 'open' and not (v_owner = 'ceo' and v_role <> 'ceo') and not (v_role = 'videographer' and v_owner <> 'videographer') then
      update client_steps set done_at = coalesce(done_at, now()), done_by = coalesce(done_by, auth.uid()), skipped_at = null, skipped_by = null, skip_reason = null where id = x.id;
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- the starting words

-- Adds what's missing. Never changes a message, step or rule that's already there.
create or replace function public.system_load_messages(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare s jsonb; i integer := 0; a integer := 0; b integer := 0; n integer;
begin
  if not exists (select 1 from system_steps where key is not null) then raise exception 'Run the starting words for The System first (the SQL that adds the 12 stages).'; end if;
  for s in select * from jsonb_array_elements(coalesce(p -> 'steps', '[]')) loop
    insert into system_steps (key, stage_id, position, text, how, owner, must, due, needs, came, link)
      select s ->> 'k', (s ->> 's')::smallint, coalesce((select position from system_steps where key = s ->> 'after'), 900) + 5, s ->> 't', s ->> 'how', coalesce(s ->> 'o', 'lead'), coalesce((s ->> 'm')::boolean, false), s ->> 'due',
        coalesce((select array_agg(z) from jsonb_array_elements_text(s -> 'needs') z), '{}'), coalesce((select array_agg(z) from jsonb_array_elements_text(s -> 'came') z), '{}'), s ->> 'link'
      on conflict do nothing;
    get diagnostics n = row_count;
    b := b + n;
  end loop;
  for s in select * from jsonb_array_elements(p -> 'messages') loop
    i := i + 10;
    insert into system_messages (key, stage_id, position, title, when_to_use, channel, subject, body, who, steps, ticks, many, money, other_person)
      values (s ->> 'k', (s ->> 's')::smallint, i, s ->> 't', s ->> 'when', coalesce(s ->> 'c', 'whatsapp'), s ->> 'subject', s ->> 'body', coalesce(s ->> 'who', 'lead'),
        coalesce((select array_agg(y.id) from system_steps y where y.key in (select jsonb_array_elements_text(s -> 'steps'))), '{}'),
        coalesce((s ->> 'ticks')::boolean, true), coalesce((s ->> 'many')::boolean, false), coalesce((s ->> 'money')::boolean, false), coalesce((s ->> 'other')::boolean, false))
      on conflict do nothing;
    get diagnostics n = row_count;
    a := a + n;
  end loop;
  update system_settings set message_rules = p ->> 'rules' where message_rules is null and p ->> 'rules' is not null;
  return 'Added ' || a || ' messages and ' || b || ' steps. ' || (select count(*) from system_messages) || ' messages in total.';
end $$;

revoke all on function public.system_message_keep_version(), public.system_load_messages(jsonb) from public, anon, authenticated;
revoke all on function public.system_message_sent(uuid, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.system_message_sent(uuid, uuid, uuid, text, text, text) to authenticated;
