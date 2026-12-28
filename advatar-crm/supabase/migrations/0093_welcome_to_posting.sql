-- 0093: Welcome, filming, editing and posting. The "what we need" page, the
-- kick-off call, shoot packs, editor packs, the second look, live moments and
-- the ready-made checklists.
--
-- NOTHING IS DELETED, and it is safe to run twice. The checklists and the
-- kick-off script start EMPTY on purpose: this repository is public, so the
-- words are loaded separately.
--
-- system_checks   the ready-made checklists (kit, shoot, second look, posting...)
-- check_ticks     what's been ticked, for which shoot, video or client
-- client_needs    what the client filled in on their "what we need" page
-- camera_people   who can be filmed, and who said yes
-- shoot_packs     the extra details for one shoot
-- video_packs     what the editor needs for one video, and what it was filmed with
-- second_looks    who watched a video before the client did
-- live_moments    "something's happening now", from the client
--
-- Clients see only their own list and their own live moments. Everything else
-- here is for the team on that client.

do $$ begin
  if to_regclass('public.push_devices') is null then raise exception 'Run database update 0092 first.'; end if;
end $$;

alter table public.system_settings add column if not exists same_in_a_row smallint not null default 3 check (same_in_a_row between 2 and 20);
comment on column public.system_settings.same_in_a_row is 'Warn when the same person or shoot is in this many videos in a row.';

create table if not exists public.system_checks (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  list text not null check (list in ('kit', 'shoot', 'second', 'before_post', 'after_post', 'ads_before', 'handover', 'walkthrough', 'quality')),
  position smallint not null default 0,
  text text not null check (char_length(text) between 1 and 300),
  hint text check (char_length(hint) <= 600),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists system_checks_order on public.system_checks (list, position);

create table if not exists public.check_ticks (
  subject_id uuid not null,
  item_id uuid not null references public.system_checks (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  done_by uuid references public.profiles (id) on delete set null,
  done_at timestamptz not null default now(),
  primary key (subject_id, item_id)
);
create index if not exists check_ticks_client on public.check_ticks (client_id);
comment on column public.check_ticks.subject_id is 'The shoot, the video or the client this tick is for.';

create table if not exists public.client_needs (
  client_id uuid primary key references public.clients (id) on delete cascade,
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  missing smallint,
  updated_at timestamptz not null default now()
);

create table if not exists public.camera_people (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  child boolean not null default false,
  ok_by text check (char_length(ok_by) <= 160),
  ok_at timestamptz,
  noted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint camera_people_child_needs_parent check (not child or ok_at is null or nullif(trim(ok_by), '') is not null)
);
create unique index if not exists camera_people_one on public.camera_people (client_id, lower(trim(name)));
comment on column public.camera_people.ok_by is 'Who gave permission. For a child, the parent or guardian.';

create table if not exists public.shoot_packs (
  event_id uuid primary key references public.schedule_events (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  contacts text check (char_length(contacts) <= 1000),
  notes text check (char_length(notes) <= 3000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists shoot_packs_client on public.shoot_packs (client_id);

create table if not exists public.video_packs (
  video_id uuid primary key references public.content_videos (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  shoot_id uuid references public.schedule_events (id) on delete set null,
  shots text check (char_length(shots) <= 4000),
  place text check (char_length(place) <= 160),
  people text[] not null default '{}' check (cardinality(people) <= 20),
  filmed_on date,
  footage_url text check (footage_url ~ '^https?://' and char_length(footage_url) <= 1000),
  music text check (music in ('yes', 'no')),
  music_note text check (char_length(music_note) <= 300),
  first boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists video_packs_client on public.video_packs (client_id);
create index if not exists video_packs_shoot on public.video_packs (shoot_id);
comment on column public.video_packs.first is 'A live moment we said yes to: it goes to the front of the queue.';

create table if not exists public.second_looks (
  submission_id uuid not null references public.submissions (id) on delete cascade,
  version integer not null,
  client_id uuid references public.clients (id) on delete cascade,
  looked_by uuid references public.profiles (id) on delete set null,
  looked_at timestamptz not null default now(),
  alone boolean not null default false,
  primary key (submission_id, version)
);
comment on column public.second_looks.alone is 'The CEO checked their own video because nobody else could.';

create table if not exists public.live_moments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  what text not null check (char_length(what) between 3 and 600),
  when_text text check (char_length(when_text) <= 200),
  where_text text check (char_length(where_text) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  replied_at timestamptz,
  answer text check (answer in ('yes', 'no')),
  note text check (char_length(note) <= 600),
  answered_by uuid references public.profiles (id) on delete set null,
  answered_at timestamptz,
  video_id uuid references public.content_videos (id) on delete set null
);
create index if not exists live_moments_client on public.live_moments (client_id, created_at desc);
create index if not exists live_moments_waiting on public.live_moments (created_at) where answer is null;
comment on column public.live_moments.note is 'What we said back. The client reads this.';

-- ---------------------------------------------------------------- the kick-off call

do $$ begin
  alter table public.sales_script drop constraint if exists sales_script_call_check;
  alter table public.sales_script add constraint sales_script_call_check check (call in ('discovery', 'meeting', 'worry', 'fit', 'kickoff', 'monthly')); -- 'monthly' is 0095's: here so running this again later still works
  alter table public.sales_calls drop constraint if exists sales_calls_call_check;
  alter table public.sales_calls add constraint sales_calls_call_check check (call in ('discovery', 'meeting', 'kickoff', 'monthly'));
  alter table public.sales_calls drop constraint if exists sales_calls_outcome_check;
  alter table public.sales_calls add constraint sales_calls_outcome_check check (outcome in ('good', 'ceo', 'notyet', 'yes', 'thinking', 'no', 'done'));
end $$;

-- ---------------------------------------------------------------- who sees what

do $$
declare t text;
begin
  foreach t in array array['system_checks', 'check_ticks', 'client_needs', 'camera_people', 'shoot_packs', 'video_packs', 'second_looks', 'live_moments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert, update on public.system_checks to authenticated;
grant insert, update, delete on public.camera_people to authenticated;
grant insert, update on public.shoot_packs, public.video_packs to authenticated;

drop policy if exists "system_checks: team reads" on public.system_checks;
create policy "system_checks: team reads" on public.system_checks for select using (public.is_team());
drop policy if exists "system_checks: ceo adds" on public.system_checks;
create policy "system_checks: ceo adds" on public.system_checks for insert with check (public.is_ceo_role());
drop policy if exists "system_checks: ceo changes" on public.system_checks;
create policy "system_checks: ceo changes" on public.system_checks for update using (public.is_ceo_role()) with check (public.is_ceo_role());

drop policy if exists "check_ticks: team on the client" on public.check_ticks;
create policy "check_ticks: team on the client" on public.check_ticks for select using (public.can_see_client(client_id));

drop policy if exists "client_needs: team on the client" on public.client_needs;
create policy "client_needs: team on the client" on public.client_needs for select using (public.can_see_client(client_id));
drop policy if exists "client_needs: client reads own" on public.client_needs;
create policy "client_needs: client reads own" on public.client_needs for select using (public.current_role() = 'client' and client_id = public.current_client_id());

drop policy if exists "camera_people: team on the client" on public.camera_people;
create policy "camera_people: team on the client" on public.camera_people for all using (public.can_see_client(client_id)) with check (public.can_see_client(client_id));

drop policy if exists "shoot_packs: team on the client" on public.shoot_packs;
create policy "shoot_packs: team on the client" on public.shoot_packs for all using (public.can_see_client(client_id))
  with check (public.can_see_client(client_id) and exists (select 1 from public.schedule_events e where e.id = event_id and e.client_id = shoot_packs.client_id));

drop policy if exists "video_packs: team on the client" on public.video_packs;
create policy "video_packs: team on the client" on public.video_packs for all using (public.can_see_client(client_id))
  with check (
    public.can_see_client(client_id)
    and exists (select 1 from public.content_videos v where v.id = video_id and v.client_id = video_packs.client_id)
    and (shoot_id is null or exists (select 1 from public.schedule_events e where e.id = shoot_id and e.client_id = video_packs.client_id))
  );

drop policy if exists "second_looks: team on the client" on public.second_looks;
create policy "second_looks: team on the client" on public.second_looks for select using (public.can_see_client(client_id));

drop policy if exists "live_moments: team on the client" on public.live_moments;
create policy "live_moments: team on the client" on public.live_moments for select using (public.can_see_client(client_id));
drop policy if exists "live_moments: client reads own" on public.live_moments;
create policy "live_moments: client reads own" on public.live_moments for select using (public.current_role() = 'client' and client_id = public.current_client_id());

-- Who changed it is always the person who did.
create or replace function public.pack_stamp() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_table_name = 'camera_people' then
      new.noted_by := auth.uid();
    else
      new.updated_by := auth.uid();
      new.updated_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists shoot_packs_stamp on public.shoot_packs;
create trigger shoot_packs_stamp before insert or update on public.shoot_packs for each row execute function public.pack_stamp();
drop trigger if exists video_packs_stamp on public.video_packs;
create trigger video_packs_stamp before insert or update on public.video_packs for each row execute function public.pack_stamp();
drop trigger if exists camera_people_stamp on public.camera_people;
create trigger camera_people_stamp before insert or update on public.camera_people for each row execute function public.pack_stamp();

-- ---------------------------------------------------------------- ticking a checklist

create or replace function public.check_tick(p_item uuid, p_client uuid, p_subject uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_list text; v_role text := public.current_role();
begin
  select list into v_list from system_checks where id = p_item and active;
  if v_list is null then raise exception 'That line isn''t on the list any more. Refresh the page.'; end if;
  if not coalesce(public.can_see_client(p_client), false) then raise exception 'You can''t open this client.'; end if;
  if v_role = 'videographer' and v_list not in ('kit', 'shoot', 'before_post', 'after_post', 'quality') then raise exception 'The client lead ticks this one.'; end if;
  if v_list = 'second' then raise exception 'Use the second look on the video.'; end if;
  if not (case
    when v_list in ('kit', 'shoot') then exists (select 1 from schedule_events where id = p_subject and client_id = p_client)
    when v_list in ('before_post', 'after_post', 'quality') then exists (select 1 from content_videos where id = p_subject and client_id = p_client)
    else p_subject = p_client end)
  then raise exception 'That isn''t part of this client.'; end if;
  if p_done then
    insert into check_ticks (subject_id, item_id, client_id, done_by) values (p_subject, p_item, p_client, auth.uid()) on conflict do nothing;
  else
    delete from check_ticks where subject_id = p_subject and item_id = p_item;
  end if;
  if p_done and v_list = 'kit' and not exists (select 1 from system_checks c where c.list = 'kit' and c.active and not exists (select 1 from check_ticks t where t.subject_id = p_subject and t.item_id = c.id)) then
    perform system_tell(p_client, 's7-kit', 'Every item was ticked on the shoot pack');
  end if;
  if p_done and v_list in ('handover', 'walkthrough') and not exists (select 1 from system_checks c where c.list in ('handover', 'walkthrough') and c.active and not exists (select 1 from check_ticks t where t.subject_id = p_subject and t.item_id = c.id)) then
    perform system_tell(p_client, 's6-app', 'The app handover is all ticked');
  end if;
end $$;

-- ---------------------------------------------------------------- the "what we need" page

create or replace function public.needs_client(p_client uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.current_role();
begin
  if v_role = 'client' then return public.current_client_id(); end if;
  -- The team can fill it in with them on a call.
  if v_role in ('ceo', 'operations_manager', 'staff') and public.can_see_client(p_client) then return p_client; end if;
  return null;
end $$;

-- What we do for them, so the page only asks what their package needs. The
-- client can't read our own notes on them, so this hands back just the list.
create or replace function public.needs_for(p_client uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select services from client_systems where client_id = public.needs_client(p_client)), '{}'::text[]);
$$;

create or replace function public.needs_save(p_client uuid, p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := public.needs_client(p_client); r jsonb; n text;
begin
  if v is null then raise exception 'You can''t change this list.'; end if;
  if p_key is null or p_key not in ('brand', 'logins', 'people', 'likes', 'never', 'dates', 'offers', 'footage', 'ads') then raise exception 'That question isn''t on the list.'; end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' or char_length(p_value::text) > 12000 then raise exception 'That''s a bit long. Shorten it and try again.'; end if;
  insert into client_needs (client_id, answers) values (v, jsonb_build_object(p_key, p_value))
  on conflict (client_id) do update set answers = client_needs.answers || jsonb_build_object(p_key, p_value), updated_at = now();

  -- What they tell us goes straight where the team already looks. It only adds:
  -- nothing the team wrote is changed or taken away.
  if p_key = 'people' and jsonb_typeof(p_value -> 'list') = 'array' then
    for r in select * from jsonb_array_elements(p_value -> 'list') limit 20 loop
      n := left(trim(r ->> 'name'), 120);
      if coalesce(n, '') <> '' then
        insert into camera_people (client_id, name, child) values (v, n, coalesce((r ->> 'child')::boolean, false)) on conflict (client_id, lower(trim(name))) do nothing;
      end if;
    end loop;
  elsif p_key = 'brand' then
    insert into client_brand_kits (client_id) values (v) on conflict (client_id) do nothing;
    update client_brand_kits k set
      colours = k.colours || array(select left(trim(x), 60) from jsonb_array_elements_text(case when jsonb_typeof(p_value -> 'colours') = 'array' then p_value -> 'colours' else '[]' end) x where trim(x) <> '' and not exists (select 1 from unnest(k.colours) o where lower(o) = lower(left(trim(x), 60))) limit 12),
      fonts = k.fonts || array(select left(trim(x), 60) from jsonb_array_elements_text(case when jsonb_typeof(p_value -> 'fonts') = 'array' then p_value -> 'fonts' else '[]' end) x where trim(x) <> '' and not exists (select 1 from unnest(k.fonts) o where lower(o) = lower(left(trim(x), 60))) limit 12)
    where k.client_id = v;
  elsif p_key = 'footage' and jsonb_typeof(p_value -> 'links') = 'array' then
    for n in select left(trim(x), 1000) from jsonb_array_elements_text(p_value -> 'links') x limit 20 loop
      if n ~* '^https?://[^\s]+$' and not exists (select 1 from client_assets where client_id = v and url = n) then
        insert into client_assets (client_id, kind, title, url, section, visibility, uploaded_by) values (v, 'link', 'Their existing photos and videos', n, 'raw_footage', 'team_and_client', auth.uid());
      end if;
    end loop;
  elsif p_key = 'never' and coalesce(trim(p_value ->> 'text'), '') <> '' then
    insert into client_brand_kits (client_id) values (v) on conflict (client_id) do nothing;
    update client_brand_kits set donts = left(p_value ->> 'text', 2000) where client_id = v and nullif(trim(donts), '') is null;
  end if;
  perform welcome_tells(v);
end $$;

-- Ticks what has already happened. Also runs when a stage opens, because a
-- client can send their list before anyone moves them to that stage.
create or replace function public.welcome_tells(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n client_needs; c sales_calls; v_from timestamptz;
begin
  select min(r.starts_at) - interval '30 days' into v_from from client_stage_runs r where r.client_id = p_client and r.state = 'open';
  if v_from is null then return; end if;
  select * into n from client_needs where client_id = p_client and coalesce(finished_at, started_at) > v_from;
  if found then
    perform system_tell(p_client, 's6-need', 'They''ve started the "what we need" list');
    if n.finished_at is not null and n.missing = 0 then perform system_tell(p_client, 's6-chase', 'They finished the "what we need" list'); end if;
  end if;
  select * into c from sales_calls where client_id = p_client and call = 'kickoff' and finished_at > v_from order by finished_at desc limit 1;
  if found then
    perform system_tell(p_client, 's6-kickoff', 'The kick-off was run in call mode');
    if (select count(distinct a.value ->> 'field') from jsonb_each(coalesce(c.answers, '{}')) a where a.value ->> 'field' in ('goal', 'goal_today') and nullif(trim(a.value ->> 'a'), '') is not null) = 2 then
      perform system_tell(p_client, 's6-goal', 'Agreed on the kick-off, with today''s number');
    end if;
  end if;
end $$;

create or replace function public.steps_then_welcome() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  for v in select distinct client_id from fresh loop perform welcome_tells(v); end loop;
  return null;
end $$;
drop trigger if exists client_steps_then_welcome on public.client_steps;
create trigger client_steps_then_welcome after insert on public.client_steps referencing new table as fresh for each statement execute function public.steps_then_welcome();
revoke all on function public.welcome_tells(uuid), public.steps_then_welcome() from public, anon, authenticated;

create or replace function public.needs_finish(p_client uuid, p_missing integer) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid := public.needs_client(p_client); w record; v_name text; v_first boolean;
begin
  if v is null then raise exception 'You can''t change this list.'; end if;
  select finished_at is null into v_first from client_needs where client_id = v for update;
  if v_first is null then return; end if;
  update client_needs set finished_at = coalesce(finished_at, now()), missing = greatest(0, coalesce(p_missing, 1)) where client_id = v;
  select name into v_name from clients where id = v;
  perform welcome_tells(v);
  if v_first and public.current_role() = 'client' then
    insert into client_activity (client_id, kind, summary, actor_id) values (v, 'needs_done', 'Finished the "what we need" list', auth.uid());
    for w in select id from client_lead(v) id loop
      perform alert_add(w.id, 'needs:' || v, 'needs_done', v_name || ' sent what we need', case when coalesce(p_missing, 0) > 0 then p_missing || ' still missing.' else 'Nothing is missing.' end, '/app/clients/' || v || '?tab=steps', true, null, v);
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------- calls: the kick-off as well

create or replace function public.sales_call_start(p_client uuid, p_call text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.sales_sees(p_client) then raise exception 'You can''t open this client.'; end if;
  if p_call not in ('discovery', 'meeting', 'kickoff') then raise exception 'Pick a call.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text || auth.uid()::text, 90));
  select id into v_id from sales_calls where client_id = p_client and call = p_call and started_by = auth.uid() and finished_at is null and started_at > now() - interval '3 hours' order by started_at desc limit 1;
  if v_id is null then
    insert into sales_calls (client_id, call, started_by) values (p_client, p_call, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.kickoff_finish(p_call uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c sales_calls;
begin
  select * into c from sales_calls where id = p_call for update;
  if not found or c.call <> 'kickoff' or not public.sales_sees(c.client_id) then raise exception 'That call isn''t there any more.'; end if;
  update sales_calls set finished_at = coalesce(finished_at, now()), outcome = 'done' where id = p_call;
  if c.finished_at is null then
    insert into client_activity (client_id, kind, summary, meta, actor_id) values (c.client_id, 'sales_call', 'Kick-off call finished', jsonb_build_object('sales_call_id', p_call), auth.uid());
    update clients set last_contacted_at = now() where id = c.client_id;
  end if;
  perform welcome_tells(c.client_id);
  return 'done';
end $$;

-- ---------------------------------------------------------------- the second look

create or replace function public.second_look(p_submission uuid, p_items uuid[], p_alone boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare s submissions; v_maker uuid;
begin
  select * into s from submissions where id = p_submission;
  if not found or s.client_id is null or not coalesce(public.can_see_client(s.client_id), false) then raise exception 'You can''t open this video.'; end if;
  if coalesce(s.current_version, 0) < 1 then raise exception 'There''s no video to watch yet.'; end if;
  if exists (select 1 from system_checks c where c.list = 'second' and c.active and not (c.id = any (coalesce(p_items, '{}')))) then raise exception 'Tick every line first.'; end if;
  select submitted_by into v_maker from submission_versions where submission_id = s.id and version = s.current_version;
  if v_maker = auth.uid() and not (coalesce(p_alone, false) and public.is_ceo_role()) then raise exception 'You added this version, so someone else needs to watch it.'; end if;
  insert into second_looks (submission_id, version, client_id, looked_by, alone) values (s.id, s.current_version, s.client_id, auth.uid(), v_maker = auth.uid())
  on conflict (submission_id, version) do update set looked_by = excluded.looked_by, looked_at = now(), alone = excluded.alone where second_looks.alone;
end $$;

-- The client never gets a video nobody else has watched. Off until the
-- second-look list has been loaded, so nothing changes before then.
create or replace function public.submissions_second_look() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
    and new.visibility = 'team_and_client' and old.visibility is distinct from 'team_and_client'
    and coalesce(new.kind, 'video') = 'video' and coalesce(new.current_version, 0) >= 1 and new.client_id is not null
    and public.current_role() in ('ceo', 'operations_manager')
    and exists (select 1 from system_checks where list = 'second' and active)
    and not exists (select 1 from second_looks l where l.submission_id = new.id and l.version = new.current_version)
    and not exists (select 1 from content_videos v where v.submission_id = new.id and v.posted_at is not null)
  then
    raise exception 'Watch it through and tick the second look first.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists submissions_then_second_look on public.submissions;
create trigger submissions_then_second_look before update on public.submissions for each row execute function public.submissions_second_look();

-- A new version is a new video: it needs its own second look too. (Someone
-- who's been trusted to share by themselves carries on as before.)
create or replace function public.version_needs_second_look() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.version > 1 and public.current_role() in ('ceo', 'operations_manager', 'staff')
    and exists (select 1 from system_checks where list = 'second' and active)
    and not exists (select 1 from content_videos v where v.submission_id = new.submission_id and v.posted_at is not null)
  then
    update submissions set visibility = 'team_only' where id = new.submission_id and visibility = 'team_and_client' and coalesce(kind, 'video') = 'video';
  end if;
  return new;
end $$;
drop trigger if exists submission_versions_need_second_look on public.submission_versions;
create trigger submission_versions_need_second_look after insert on public.submission_versions for each row execute function public.version_needs_second_look();

-- ---------------------------------------------------------------- live moments

create or replace function public.live_moment_add(p_what text, p_when text, p_where text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid := public.current_client_id(); v_id uuid; v_name text; w record;
begin
  if public.current_role() is distinct from 'client' or v is null then raise exception 'This button is for clients.'; end if;
  if char_length(trim(coalesce(p_what, ''))) < 3 then raise exception 'Tell us what''s happening.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v::text, 93));
  -- Pressed twice, or sent again because the internet dropped.
  select id into v_id from live_moments where client_id = v and what = left(trim(p_what), 600) and created_at > now() - interval '10 minutes' limit 1;
  if v_id is not null then return v_id; end if;
  if (select count(*) from live_moments where client_id = v and created_at > now() - interval '1 day') >= 10 then raise exception 'That''s a lot for one day. Message us and we''ll sort them together.'; end if;
  insert into live_moments (client_id, what, when_text, where_text, created_by) values (v, left(trim(p_what), 600), nullif(left(trim(p_when), 200), ''), nullif(left(trim(p_where), 200), ''), auth.uid()) returning id into v_id;
  select name into v_name from clients where id = v;
  insert into client_activity (client_id, kind, summary, actor_id) values (v, 'live_moment', 'Something''s happening: ' || left(trim(p_what), 200), auth.uid());
  for w in select id from client_lead(v) id loop
    perform alert_add(w.id, 'live:' || v_id, 'live_moment', v_name || ': something''s happening now', left(trim(p_what), 300), '/app/clients/' || v || '?tab=steps', true, null, v);
  end loop;
  return v_id;
end $$;

create or replace function public.live_moment_answer(p_id uuid, p_answer text, p_note text, p_day date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare m live_moments; v_video uuid; v_cycle uuid; v_pos integer; v_note text := nullif(left(trim(p_note), 600), ''); w record; v_day date := coalesce(p_day, (now() at time zone 'Europe/London')::date + 1);
begin
  select * into m from live_moments where id = p_id for update;
  if not found or public.current_role() not in ('ceo', 'operations_manager', 'staff') or not public.can_see_client(m.client_id) then raise exception 'You can''t answer this one.'; end if;
  if m.answer is not null then raise exception 'This one has been answered already.'; end if;
  if p_answer is null or p_answer not in ('seen', 'yes', 'no') then raise exception 'Say yes or no.'; end if;
  if p_answer = 'seen' then
    update live_moments set replied_at = coalesce(replied_at, now()), note = coalesce(v_note, note) where id = p_id;
  else
    if p_answer = 'no' and v_note is null then raise exception 'Tell them why, in a line.'; end if;
    if p_answer = 'yes' then
      if v_day < (now() at time zone 'Europe/London')::date or v_day > current_date + 60 then raise exception 'Pick a day in the next two months.'; end if;
      select id into v_cycle from content_cycles where client_id = m.client_id and v_day between starts_on and ends_on order by number desc limit 1;
      if v_cycle is not null then
        -- To the front: before everything in the month that hasn't gone out yet.
        select coalesce(min(position), 1) into v_pos from content_videos where cycle_id = v_cycle and posted_at is null;
        if not exists (select 1 from content_videos where cycle_id = v_cycle and posted_at is null) then select coalesce(max(position), 0) + 1 into v_pos from content_videos where cycle_id = v_cycle; end if;
        update content_videos set position = position + 1 where cycle_id = v_cycle and position >= v_pos;
      end if;
      insert into content_videos (client_id, cycle_id, position, publish_on, title, description, created_by, updated_by)
      values (m.client_id, v_cycle, v_pos, v_day, left('Live: ' || m.what, 200), concat_ws(E'\n', m.what, 'When: ' || m.when_text, 'Where: ' || m.where_text), auth.uid(), auth.uid()) returning id into v_video;
      insert into video_packs (video_id, client_id, first) values (v_video, m.client_id, true) on conflict (video_id) do update set first = true;
      update tasks set priority = 'urgent' where video_id = v_video;
      for w in select cs.staff_id as id from client_staff cs join profiles p on p.id = cs.staff_id and p.role = 'videographer' where cs.client_id = m.client_id loop
        perform alert_add(w.id, 'first:' || v_video, 'live_first', 'Do this one first', left(m.what, 300), '/app/packs/video/' || v_video, true, null, m.client_id);
      end loop;
    end if;
    update live_moments set replied_at = coalesce(replied_at, now()), answer = p_answer, note = v_note, answered_by = auth.uid(), answered_at = now(), video_id = v_video where id = p_id;
    insert into client_activity (client_id, kind, summary, actor_id) values (m.client_id, 'live_moment', 'Live moment: we said ' || p_answer, auth.uid());
  end if;
  for w in select id from profiles where role = 'client' and client_id = m.client_id loop
    perform alert_add(w.id, 'live-' || p_answer || ':' || p_id, 'live_answer', case p_answer when 'seen' then 'We''ve seen it, and we''re on it' when 'yes' then 'Yes, let''s do it' else 'About what''s happening' end, coalesce(v_note, 'Open it to see.'), '/app/portal#live', true, null, m.client_id);
  end loop;
  return v_video;
end $$;

-- Nobody replied in a working hour, or it's 4pm and there's still no yes or no.
create or replace function public.alerts_live(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare r record; w record; l timestamp := p_now at time zone 'Europe/London';
begin
  for r in select m.id, m.client_id, m.created_at, m.replied_at, c.name from live_moments m join clients c on c.id = m.client_id
    where m.answer is null and m.created_at between p_now - interval '3 days' and p_now loop
    if r.replied_at is null and system_add_hours(r.created_at, 1) <= p_now then
      for w in select id from client_lead(r.client_id) id union select id from profiles where role = 'ceo' loop
        perform alert_add(w.id, 'live-late:' || r.id, 'live_waiting', r.name || ' is waiting: something''s happening now', 'They told us over a working hour ago.', '/app/clients/' || r.client_id || '?tab=steps', true, null, r.client_id);
      end loop;
    elsif l::time >= '16:00' and r.created_at < p_now - interval '1 hour' then
      for w in select id from client_lead(r.client_id) id loop
        perform alert_add(w.id, 'live-decide:' || r.id || ':' || l::date, 'live_waiting', r.name || ' still needs a yes or no today', null, '/app/clients/' || r.client_id || '?tab=steps', true, null, r.client_id);
      end loop;
    end if;
  end loop;
end $$;

create or replace function public.alerts_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.alerts_due();
  perform public.alerts_live();
  update push_keys set ticked_at = now();
  perform public.alerts_ping();
end $$;

-- "Shoot tomorrow" now opens that shoot's pack for the team.
do $$
declare v text := pg_get_functiondef('public.alerts_due(timestamptz)'::regprocedure);
begin
  execute replace(replace(v, '''/app/calendar'', true, r.starts_at', '''/app/packs/shoot/'' || r.id, true, r.starts_at'), '''/app/calendar'', false, r.starts_at', '''/app/packs/shoot/'' || r.id, false, r.starts_at');
end $$;

-- ---------------------------------------------------------------- loading the words

create or replace function public.welcome_load(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare a jsonb; b jsonb; v uuid; i integer; k integer; n integer := 0; m integer; v_how integer := 0;
begin
  i := 0;
  for a in select * from jsonb_array_elements(p -> 'checks') loop
    i := i + 1;
    insert into system_checks (key, list, position, text, hint) values (a ->> 'k', a ->> 'l', i, a ->> 't', a ->> 'h') on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
  end loop;
  i := 0;
  for a in select * from jsonb_array_elements(p -> 'kickoff') loop
    i := i + 10; k := 0;
    insert into sales_script (key, call, position, title, say, tip, minutes) values (a ->> 'k', 'kickoff', i, a ->> 't', a ->> 'say', a ->> 'tip', (a ->> 'm')::smallint) on conflict do nothing;
    get diagnostics m = row_count; n := n + m;
    select id into v from sales_script where key = a ->> 'k';
    for b in select * from jsonb_array_elements(coalesce(a -> 'q', '[]')) loop
      k := k + 1;
      insert into sales_script (key, call, part_id, position, title, tip, field) values (b ->> 'k', 'kickoff', v, i + k, b ->> 't', b ->> 'tip', b ->> 'f') on conflict do nothing;
      get diagnostics m = row_count; n := n + m;
    end loop;
  end loop;
  -- Extra help on the steps, only where there's nothing yet.
  for a in select * from jsonb_array_elements(coalesce(p -> 'how', '[]')) loop
    update system_steps set how = coalesce(nullif(trim(how), ''), a ->> 'how'), link = coalesce(link, a ->> 'link') where key = a ->> 'k' and (nullif(trim(how), '') is null and a ? 'how' or link is null and a ? 'link');
    get diagnostics m = row_count; v_how := v_how + m;
  end loop;
  return 'Added ' || n || ' lines, and help on ' || v_how || ' steps. ' || (select count(*) from system_checks) || ' checklist lines and ' || (select count(*) from sales_script where call = 'kickoff') || ' kick-off lines in total.';
end $$;

-- ---------------------------------------------------------------- who may press what

do $$
declare f text;
begin
  foreach f in array array[
    'check_tick(uuid, uuid, uuid, boolean)', 'needs_client(uuid)', 'needs_for(uuid)', 'needs_save(uuid, text, jsonb)', 'needs_finish(uuid, integer)', 'sales_call_start(uuid, text)', 'kickoff_finish(uuid)',
    'second_look(uuid, uuid[], boolean)', 'live_moment_add(text, text, text)', 'live_moment_answer(uuid, text, text, date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['alerts_live(timestamptz)', 'alerts_tick()', 'welcome_load(jsonb)', 'pack_stamp()', 'submissions_second_look()', 'version_needs_second_look()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
