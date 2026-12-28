-- 0094: The videographer guide. Learning on each level of Your Journey, style
-- guides, reference videos, our own recordings, the quality check before a
-- video is sent, and running several clients.
--
-- NOTHING IS DELETED, and it is safe to run twice. Everything starts EMPTY on
-- purpose: this repository is public, so the content is loaded from a file on
-- Tools, Guide set-up.
--
-- journey_levels    gets a goal, things to learn and practise, and load points
-- journey_learning  what each person has ticked (never waits for sign-off)
-- styles            one guide for each style of video
-- style_refs        videos from the web, checked by the CEO before staff see them
-- style_runs        one checklist, for one client and one video
-- recordings        our own tutorials, kept in Google Drive
-- guide_pages       craft basics, running several clients, AI help
-- guide_private     the folder and how the automatic checks are going (management)
-- quality_passes    who ticked the quality check, and when
-- guide_dead        YouTube videos that stopped working, so they can be hidden
-- client_health_days how far ahead each client was, once a day
-- week_ticks        "I finished inside my hours", and each Monday check
-- handovers         what somebody covering would need to know

do $$ begin
  if to_regclass('public.system_checks') is null then raise exception 'Run database update 0093 first.'; end if;
end $$;

-- ---------------------------------------------------------------- Your Journey

alter table public.journey_levels add column if not exists goal text;
alter table public.journey_levels add column if not exists learn jsonb not null default '[]';
alter table public.journey_levels add column if not exists practise jsonb not null default '[]';
alter table public.journey_levels add column if not exists with_clients jsonb not null default '[]';
alter table public.journey_levels add column if not exists watch jsonb not null default '[]';
alter table public.journey_levels add column if not exists load_text text;
alter table public.journey_levels add column if not exists load_max smallint;
alter table public.journey_levels add column if not exists backlog text;
alter table public.journey_ticks add column if not exists evidence text check (evidence is null or char_length(evidence) <= 1000);

create table if not exists public.journey_learning (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  level_id uuid not null references public.journey_levels (id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 80),
  done_at timestamptz not null default now(),
  primary key (profile_id, level_id, item_id)
);

-- ---------------------------------------------------------------- styles

create table if not exists public.styles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]{2,60}$'),
  position int not null default 0,
  title text not null check (char_length(trim(title)) between 1 and 120),
  used_for text check (used_for is null or char_length(used_for) <= 300),
  example_url text check (example_url is null or char_length(example_url) <= 1000),
  example_title text check (example_title is null or char_length(example_title) <= 300),
  example_channel text check (example_channel is null or char_length(example_channel) <= 200),
  stand_in boolean not null default false,
  plan jsonb not null default '[]' check (jsonb_typeof(plan) = 'array'),
  film jsonb not null default '[]' check (jsonb_typeof(film) = 'array'),
  edit jsonb not null default '[]' check (jsonb_typeof(edit) = 'array'),
  deliver jsonb not null default '[]' check (jsonb_typeof(deliver) = 'array'),
  guidelines jsonb not null default '[]' check (jsonb_typeof(guidelines) = 'array'),
  ai_help boolean not null default false,
  query text check (query is null or char_length(query) <= 200),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.style_refs (
  id uuid primary key default gen_random_uuid(),
  style_id uuid not null references public.styles (id) on delete cascade,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{6,20}$'),
  title text not null check (char_length(title) <= 300),
  channel text,
  position int not null default 0,
  status text not null default 'review' check (status in ('review', 'approved', 'rejected')),
  source text not null default 'search' check (source in ('file', 'search', 'us')),
  found_at timestamptz not null default now(),
  unique (style_id, youtube_id)
);
create index if not exists style_refs_status_idx on public.style_refs (status);

create table if not exists public.style_runs (
  id uuid primary key default gen_random_uuid(),
  style_id uuid not null references public.styles (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  video_id uuid not null references public.content_videos (id) on delete cascade,
  done_items text[] not null default '{}',
  started_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (style_id, video_id)
);
create index if not exists style_runs_video_idx on public.style_runs (video_id);

create table if not exists public.recordings (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  title text not null check (char_length(trim(title)) between 1 and 200),
  style_id uuid references public.styles (id) on delete set null,
  filename text,
  drive_id text,
  length text,
  stops_early boolean not null default false,
  note text check (note is null or char_length(note) <= 600),
  chapters jsonb not null default '[]' check (jsonb_typeof(chapters) = 'array'),
  hidden boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists recordings_filename_idx on public.recordings (lower(filename)) where filename is not null;

-- Videos that stopped working on YouTube. Hidden everywhere until they're back.
create table if not exists public.guide_dead (
  youtube_id text primary key,
  why text not null,
  found_at timestamptz not null default now()
);

create table if not exists public.guide_pages (
  key text primary key check (key in ('basics', 'several', 'ai')),
  sections jsonb not null default '[]' check (jsonb_typeof(sections) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists public.guide_private (
  id boolean primary key default true check (id),
  drive_folder text,
  drive_mode text check (drive_mode in ('folder', 'paste')),
  ignore_files text[] not null default '{}',
  drive_ok boolean,
  drive_note text,
  drive_at timestamptz,
  youtube_ok boolean,
  youtube_note text,
  youtube_at timestamptz,
  searched_at timestamptz,
  loaded_at timestamptz,
  loaded_by uuid references public.profiles (id) on delete set null
);
insert into public.guide_private (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------- the quality check

create table if not exists public.quality_passes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  done_by uuid not null references public.profiles (id) on delete cascade,
  done_at timestamptz not null default now(),
  items int not null,
  submission_id uuid references public.submissions (id) on delete cascade,
  version int
);
create index if not exists quality_passes_submission_idx on public.quality_passes (submission_id, version);

-- ---------------------------------------------------------------- running several clients

create table if not exists public.client_health_days (
  client_id uuid not null references public.clients (id) on delete cascade,
  day date not null,
  health text not null check (health in ('ahead', 'on-target', 'behind', 'late')),
  weeks int not null default 0,
  primary key (client_id, day)
);

create table if not exists public.week_ticks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  week date not null check (extract(isodow from week) = 1),
  item text not null check (char_length(item) between 1 and 80),
  done_at timestamptz not null default now(),
  primary key (profile_id, week, item)
);

create table if not exists public.handovers (
  client_id uuid primary key references public.clients (id) on delete cascade,
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object' and char_length(answers::text) <= 12000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- who sees what

do $$
declare t text;
begin
  foreach t in array array['journey_learning', 'styles', 'style_refs', 'style_runs', 'recordings', 'guide_dead', 'guide_pages', 'guide_private', 'quality_passes', 'client_health_days', 'week_ticks', 'handovers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert, delete on public.journey_learning, public.week_ticks to authenticated;
grant insert, update, delete on public.styles, public.style_refs, public.recordings to authenticated;
grant insert, update on public.guide_pages, public.style_runs, public.handovers to authenticated;
grant update (drive_folder, drive_mode, ignore_files) on public.guide_private to authenticated;

-- Your own ticks. Management can see everyone's, not tick for them.
drop policy if exists "journey_learning: own or management reads" on public.journey_learning;
create policy "journey_learning: own or management reads" on public.journey_learning for select using (profile_id = auth.uid() or public.is_management());
drop policy if exists "journey_learning: own ticks" on public.journey_learning;
create policy "journey_learning: own ticks" on public.journey_learning for insert with check (profile_id = auth.uid() and public.is_team());
drop policy if exists "journey_learning: own unticks" on public.journey_learning;
create policy "journey_learning: own unticks" on public.journey_learning for delete using (profile_id = auth.uid());

drop policy if exists "week_ticks: own or management reads" on public.week_ticks;
create policy "week_ticks: own or management reads" on public.week_ticks for select using (profile_id = auth.uid() or public.is_management());
drop policy if exists "week_ticks: own ticks" on public.week_ticks;
create policy "week_ticks: own ticks" on public.week_ticks for insert with check (profile_id = auth.uid() and public.is_team());
drop policy if exists "week_ticks: own unticks" on public.week_ticks;
create policy "week_ticks: own unticks" on public.week_ticks for delete using (profile_id = auth.uid());

drop policy if exists "styles: team reads" on public.styles;
create policy "styles: team reads" on public.styles for select using (public.is_management() or (active and public.is_team()));
drop policy if exists "styles: management writes" on public.styles;
create policy "styles: management writes" on public.styles for all using (public.is_management()) with check (public.is_management());

-- Staff see only what's been approved.
drop policy if exists "style_refs: team reads approved" on public.style_refs;
create policy "style_refs: team reads approved" on public.style_refs for select using (public.is_management() or (status = 'approved' and public.is_team()));
drop policy if exists "style_refs: management writes" on public.style_refs;
create policy "style_refs: management writes" on public.style_refs for all using (public.is_management()) with check (public.is_management());

-- Staff see a recording once it has a video and a style.
drop policy if exists "recordings: team reads ready" on public.recordings;
create policy "recordings: team reads ready" on public.recordings for select using (public.is_management() or (drive_id is not null and style_id is not null and not hidden and public.is_team()));
drop policy if exists "recordings: management writes" on public.recordings;
create policy "recordings: management writes" on public.recordings for all using (public.is_management()) with check (public.is_management());

drop policy if exists "guide_dead: team reads" on public.guide_dead;
create policy "guide_dead: team reads" on public.guide_dead for select using (public.is_team());

drop policy if exists "guide_pages: team reads" on public.guide_pages;
create policy "guide_pages: team reads" on public.guide_pages for select using (public.is_team());
drop policy if exists "guide_pages: management adds" on public.guide_pages;
create policy "guide_pages: management adds" on public.guide_pages for insert with check (public.is_management());
drop policy if exists "guide_pages: management changes" on public.guide_pages;
create policy "guide_pages: management changes" on public.guide_pages for update using (public.is_management()) with check (public.is_management());

drop policy if exists "guide_private: management reads" on public.guide_private;
create policy "guide_private: management reads" on public.guide_private for select using (public.is_management());
drop policy if exists "guide_private: management changes" on public.guide_private;
create policy "guide_private: management changes" on public.guide_private for update using (public.is_management()) with check (public.is_management());

drop policy if exists "style_runs: team on the client" on public.style_runs;
create policy "style_runs: team on the client" on public.style_runs for all using (public.can_see_client(client_id))
  with check (public.can_see_client(client_id) and exists (select 1 from public.content_videos v where v.id = video_id and v.client_id = style_runs.client_id));

drop policy if exists "quality_passes: team on the client" on public.quality_passes;
create policy "quality_passes: team on the client" on public.quality_passes for select using (public.can_see_client(client_id));

drop policy if exists "client_health_days: team on the client" on public.client_health_days;
create policy "client_health_days: team on the client" on public.client_health_days for select using (public.can_see_client(client_id));

drop policy if exists "handovers: team on the client" on public.handovers;
create policy "handovers: team on the client" on public.handovers for all using (public.can_see_client(client_id)) with check (public.can_see_client(client_id));

-- A handover card must never hold a password.
create or replace function public.handover_check() returns trigger language plpgsql set search_path = public as $$
begin
  if new.answers::text ~* '\m(passwords?|passcode|pass word|pwd|pw|pin)\M\s*(is|=|:|-)\s*\S' then
    raise exception 'That looks like a password. Keep it in Passwords, and just say where it is.';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
drop trigger if exists handover_check on public.handovers;
create trigger handover_check before insert or update on public.handovers for each row execute function public.handover_check();

create or replace function public.style_runs_stamp() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.started_by := coalesce(auth.uid(), new.started_by); else new.started_by := old.started_by; new.client_id := old.client_id; new.style_id := old.style_id; new.video_id := old.video_id; end if;
  return new;
end $$;
drop trigger if exists style_runs_stamp on public.style_runs;
create trigger style_runs_stamp before insert or update on public.style_runs for each row execute function public.style_runs_stamp();

-- A Monday check is for a client you can open, and ticks it on their steps too.
create or replace function public.monday_check() returns trigger language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if new.item !~ '^mon:' then return new; end if;
  c := substr(new.item, 5)::uuid;
  if not coalesce(public.can_see_client(c), false) then raise exception 'You can''t open this client.'; end if;
  perform system_tell(c, 's10-mon', 'Ticked on the Monday check');
  return new;
end $$;
drop trigger if exists monday_check on public.week_ticks;
create trigger monday_check before insert on public.week_ticks for each row execute function public.monday_check();

-- ---------------------------------------------------------------- the quality check, enforced

create or replace function public.quality_done(p_client uuid, p_items uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n integer;
begin
  if not coalesce(public.can_see_client(p_client), false) then raise exception 'You can''t open this client.'; end if;
  select count(*) into n from system_checks where list = 'quality' and active;
  if exists (select 1 from system_checks c where c.list = 'quality' and c.active and not (c.id = any (coalesce(p_items, '{}')))) then raise exception 'Tick every line of the quality check first.'; end if;
  -- One waiting tick for each person and client: pressing twice doesn't stack them up.
  delete from quality_passes where client_id = p_client and done_by = auth.uid() and submission_id is null;
  insert into quality_passes (client_id, done_by, items) values (p_client, auth.uid(), n) returning id into v_id;
  return v_id;
end $$;

-- A videographer's video needs the check, whichever page it's sent from.
create or replace function public.submission_versions_quality() returns trigger
language plpgsql security definer set search_path = public as $$
declare s submissions; v uuid;
begin
  if auth.uid() is null or public.current_role() is distinct from 'videographer' then return new; end if;
  if not exists (select 1 from system_checks where list = 'quality' and active) then return new; end if;
  select * into s from submissions where id = new.submission_id;
  if not found or s.client_id is null or coalesce(s.kind, 'video') <> 'video' then return new; end if;
  update quality_passes set submission_id = new.submission_id, version = new.version
    where id = (select q.id from quality_passes q where q.client_id = s.client_id and q.done_by = auth.uid() and q.submission_id is null and q.done_at > now() - interval '2 hours' order by q.done_at desc limit 1)
    returning id into v;
  if v is null then raise exception 'Tick the quality check first, then send it.'; end if;
  return new;
end $$;
drop trigger if exists aa_submission_versions_quality on public.submission_versions;
create trigger aa_submission_versions_quality before insert on public.submission_versions for each row execute function public.submission_versions_quality();

-- ---------------------------------------------------------------- alerts

-- Every step signed off: worth a look at moving them up. Nobody is moved by itself.
create or replace function public.journey_ready_alert() returns trigger
language plpgsql security definer set search_path = public as $$
declare l journey_levels; w record; v_name text;
begin
  if new.status <> 'confirmed' or (tg_op = 'UPDATE' and old.status = 'confirmed') then return new; end if;
  select * into l from journey_levels where id = new.level_id;
  if jsonb_array_length(l.steps) = 0 or not exists (select 1 from journey_members where profile_id = new.profile_id and level_id = l.id) then return new; end if;
  if exists (select 1 from jsonb_array_elements(l.steps) st where not exists (select 1 from journey_ticks t where t.profile_id = new.profile_id and t.level_id = l.id and t.step_id = st ->> 'id' and t.status = 'confirmed')) then return new; end if;
  select coalesce(nullif(trim(full_name), ''), 'Someone') into v_name from profiles where id = new.profile_id;
  for w in select id from profiles where role = 'ceo' loop
    perform alert_add(w.id, 'ready:' || new.profile_id || ':' || l.id, 'journey_ready', v_name || ' is ready for review', 'Everything at ' || l.title || ' is signed off.', '/app/journey/' || new.profile_id, true, null, new.profile_id);
  end loop;
  return new;
end $$;
drop trigger if exists journey_ready_alert on public.journey_ticks;
create trigger journey_ready_alert after insert or update of status on public.journey_ticks for each row execute function public.journey_ready_alert();

-- 0092 looked for the level's name in the wrong place, which stopped anyone being moved up.
create or replace function public.journey_level_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from journey_reached where profile_id = new.profile_id and level_id <> new.level_id) then
    perform alert_add(new.profile_id, 'level:' || new.level_id, 'journey', 'You reached ' || coalesce((select title from journey_levels where id = new.level_id), 'a new level'), 'Well done. See what''s next in Your Journey.', '/app/journey');
  end if;
  return new;
end $$;

-- Something for the CEO to look at in the guide: at most once a day each.
create or replace function public.guide_alert(p_key text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare w record;
begin
  for w in select id from profiles where role = 'ceo' loop
    perform alert_add(w.id, 'guide:' || p_key || ':' || current_date, 'guide_review', left(p_title, 200), left(p_body, 300), '/app/tools/guide', false);
  end loop;
end $$;

-- ---------------------------------------------------------------- The System points here

update public.system_steps set link = '/app/tools/several' where key = 's10-mon' and (link is null or link = '/app/tools?stage=several');
update public.system_steps set link = '/app/uploads' where key = 's8-quality' and link is null;

do $$
declare f text;
begin
  execute 'revoke all on function public.quality_done(uuid, uuid[]) from public, anon';
  execute 'grant execute on function public.quality_done(uuid, uuid[]) to authenticated';
  foreach f in array array['guide_alert(text, text, text)', 'monday_check()', 'journey_ready_alert()', 'submission_versions_quality()', 'handover_check()', 'style_runs_stamp()', 'journey_level_alert()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  grant execute on function public.guide_alert(text, text, text) to service_role;
end $$;

notify pgrst, 'reload schema';
