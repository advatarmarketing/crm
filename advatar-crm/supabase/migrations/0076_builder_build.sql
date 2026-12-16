-- 0076 - Website & CRM Builder, step 2: building and hosting
--
-- Pressing Build creates, for each part of a build (the website, and the
-- CRM when it's a separate template):
--   a private GitHub code store -> a Supabase database (when the template
--   needs one) -> a Vercel site -> the AI builder's session -> a preview.
-- Publish then puts the preview live.
--
-- 1. build_projects: a new status, 'preview' (built, waiting for you to
--    check it and publish).
-- 2. build_templates.needs_database: which templates need their own
--    database.
-- 3. build_sites: each part's code store, Vercel site, database, preview
--    and live address.
-- 4. build_jobs + build_events: each build/publish run and its progress
--    log, so the page can show what's happening and pick up where it left
--    off.
-- 5. builder_settings: the AI builder's setup (made once from Builder ->
--    Setup) and the spending cap per build.
--
-- CEO only. Safe to run twice. Needs 0075.

-- =================================================================
-- 1. 'preview' status
-- =================================================================

alter table public.build_projects drop constraint if exists build_projects_status_check;
alter table public.build_projects add constraint build_projects_status_check
  check (status in ('draft', 'needs_info', 'ready', 'building', 'preview', 'live', 'failed', 'archived'));

-- =================================================================
-- 2. Templates that need their own database
-- =================================================================

alter table public.build_templates add column if not exists needs_database boolean not null default false;
update public.build_templates set needs_database = true
  where id in ('saas-starter', 'saas-stripe', 'atomic-crm', 'custom-crm');

-- =================================================================
-- 3. The parts of a build
-- =================================================================

create table if not exists public.build_sites (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.build_projects(id) on delete cascade,
  role                  text not null check (role in ('site', 'crm')),
  template_id           text references public.build_templates(id) on delete set null,
  needs_database        boolean not null default false,
  repo_full_name        text,
  vercel_project_id     text,
  vercel_project_name   text,
  supabase_ref          text,
  -- The new database's password, sealed, kept only until it has been put
  -- into the Vercel site's settings.
  db_secret             text,
  env_ready             boolean not null default false,
  applied_migrations    text[] not null default '{}',
  branch                text,
  preview_url           text,
  live_url              text,
  custom_domain         text,
  domain_verified       boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (project_id, role)
);

drop trigger if exists build_sites_updated_at on public.build_sites;
create trigger build_sites_updated_at
  before update on public.build_sites
  for each row execute function public.set_updated_at();

-- =================================================================
-- 4. Build and publish runs, and their progress
-- =================================================================

create table if not exists public.build_jobs (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.build_projects(id) on delete cascade,
  site_id       uuid not null references public.build_sites(id) on delete cascade,
  kind          text not null check (kind in ('build', 'publish', 'edit')),
  status        text not null default 'running' check (status in ('running', 'done', 'failed')),
  step          text not null,
  step_started  timestamptz not null default now(),
  session_id    text,
  branch        text,
  attempt       integer not null default 1,
  request       text check (request is null or char_length(request) <= 4000),
  message       text,
  error         text,
  retry_note    text,
  detail        jsonb not null default '{}'::jsonb,
  cost_usd      numeric(10, 4) not null default 0,
  -- While one request is moving the job on, no other does (until this time).
  lock_until    timestamptz not null default 'epoch',
  created_by    uuid default auth.uid() references public.profiles(id) on delete set null,
  started_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);

create index if not exists build_jobs_project on public.build_jobs (project_id, started_at desc);
create index if not exists build_jobs_running on public.build_jobs (status) where status = 'running';

drop trigger if exists build_jobs_updated_at on public.build_jobs;
create trigger build_jobs_updated_at
  before update on public.build_jobs
  for each row execute function public.set_updated_at();

create table if not exists public.build_events (
  id        bigserial primary key,
  job_id    uuid not null references public.build_jobs(id) on delete cascade,
  at        timestamptz not null default now(),
  kind      text not null check (kind in ('step', 'agent', 'warn', 'error', 'done')),
  message   text not null check (char_length(message) <= 2000)
);

create index if not exists build_events_job on public.build_events (job_id, id);

-- =================================================================
-- 5. The AI builder's setup
-- =================================================================

create table if not exists public.builder_settings (
  id                    boolean primary key default true check (id),
  agent_id              text,
  agent_version         integer,
  agent_config          text,
  environment_id        text,
  budget_usd            numeric(8, 2) not null default 15 check (budget_usd between 1 and 500),
  updated_at            timestamptz not null default now()
);

insert into public.builder_settings (id) values (true) on conflict (id) do nothing;

-- =================================================================
-- CEO only, all of it
-- =================================================================

alter table public.build_sites enable row level security;
alter table public.build_jobs enable row level security;
alter table public.build_events enable row level security;
alter table public.builder_settings enable row level security;

drop policy if exists "build_sites: ceo" on public.build_sites;
create policy "build_sites: ceo" on public.build_sites for all using (public.is_ceo_role()) with check (public.is_ceo_role());
drop policy if exists "build_jobs: ceo" on public.build_jobs;
create policy "build_jobs: ceo" on public.build_jobs for all using (public.is_ceo_role()) with check (public.is_ceo_role());
drop policy if exists "build_events: ceo" on public.build_events;
create policy "build_events: ceo" on public.build_events for all using (public.is_ceo_role()) with check (public.is_ceo_role());
drop policy if exists "builder_settings: ceo" on public.builder_settings;
create policy "builder_settings: ceo" on public.builder_settings for all using (public.is_ceo_role()) with check (public.is_ceo_role());

revoke all on public.build_sites, public.build_jobs, public.build_events, public.builder_settings from anon;
grant select, insert, update, delete on public.build_sites, public.build_jobs, public.build_events, public.builder_settings to authenticated;
grant usage on sequence public.build_events_id_seq to authenticated;

-- The build runner works with the server's own key (service_role), which
-- Supabase normally allows on every table already; said explicitly so it
-- never depends on that default.
grant all on public.build_templates, public.build_projects, public.build_sites, public.build_jobs, public.build_events, public.builder_settings to service_role;
grant usage on sequence public.build_events_id_seq to service_role;
