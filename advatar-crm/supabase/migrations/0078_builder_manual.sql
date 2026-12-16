-- 0078 - Builder, manual mode: build with Claude Code, link existing sites
--
-- Alongside the automatic builder (0076), the CEO can now:
--   * build a site or CRM themselves with Claude Code: the CRM gives a
--     step-by-step pack and a ready prompt, and the finished site is
--     linked back with its address and code store;
--   * link a site that already exists (built elsewhere) to a client;
--   * ask for changes as ready prompts for Claude Code, with a history.
--
-- 1. build_projects.mode: 'auto' (the AI builder), 'manual' (built with
--    Claude Code from a brief) or 'linked' (an existing site).
-- 2. build_sites: a public site ID (for the visitor tracker), the code
--    store's address, when the site last reported in, the checklist
--    progress, and whether the client's portal shows a button to it.
-- 3. build_changes: changes asked for by prompt on manual and linked
--    sites, and whether they've been done.
-- 4. portal_sites(): the client's own live sites, for the buttons on
--    their portal (nothing else about the site).
--
-- CEO only, apart from portal_sites(). Safe to run twice. Needs 0077.

-- =================================================================
-- 1. How a build is made
-- =================================================================

alter table public.build_projects add column if not exists mode text not null default 'auto';
alter table public.build_projects drop constraint if exists build_projects_mode_check;
alter table public.build_projects add constraint build_projects_mode_check check (mode in ('auto', 'manual', 'linked'));

-- =================================================================
-- 2. Site details for manual and linked sites
-- =================================================================

alter table public.build_sites add column if not exists public_id text;
alter table public.build_sites alter column public_id set default ('site_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
update public.build_sites set public_id = 'site_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) where public_id is null;
alter table public.build_sites alter column public_id set not null;
create unique index if not exists build_sites_public_id on public.build_sites (public_id);

alter table public.build_sites add column if not exists repo_url text;
alter table public.build_sites add column if not exists has_code boolean not null default true;
-- The site last reported in with its key (any lead, event or heartbeat).
alter table public.build_sites add column if not exists last_seen_at timestamptz;
-- The visitor tracker last reported in, and from which web address.
alter table public.build_sites add column if not exists tracker_seen_at timestamptz;
alter table public.build_sites add column if not exists tracker_host text;
-- The last "Check connection": was the site up, and was the tracker on it.
alter table public.build_sites add column if not exists check_result jsonb;
alter table public.build_sites add column if not exists checked_at timestamptz;
-- Which steps of the build pack have been ticked off.
alter table public.build_sites add column if not exists pack_done text[] not null default '{}';
-- The client's portal shows a button to this site (stats come later).
alter table public.build_sites add column if not exists portal_button boolean not null default true;
alter table public.build_sites add column if not exists portal_stats boolean not null default false;

alter table public.build_sites drop constraint if exists build_sites_repo_url_check;
alter table public.build_sites add constraint build_sites_repo_url_check check (repo_url is null or char_length(repo_url) <= 300);
alter table public.build_sites drop constraint if exists build_sites_tracker_host_check;
alter table public.build_sites add constraint build_sites_tracker_host_check check (tracker_host is null or char_length(tracker_host) <= 255);

-- =================================================================
-- 3. Changes asked for by prompt (manual and linked sites)
-- =================================================================

create table if not exists public.build_changes (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.build_sites(id) on delete cascade,
  request     text not null check (char_length(request) between 3 and 4000),
  status      text not null default 'open' check (status in ('open', 'done', 'dropped')),
  note        text check (note is null or char_length(note) <= 2000),
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);

create index if not exists build_changes_site on public.build_changes (site_id, created_at desc);

alter table public.build_changes enable row level security;
drop policy if exists "build_changes: ceo" on public.build_changes;
create policy "build_changes: ceo" on public.build_changes for all using (public.is_ceo_role()) with check (public.is_ceo_role());

revoke all on public.build_changes from anon;
grant select, insert, update, delete on public.build_changes to authenticated;
grant all on public.build_changes to service_role;

-- =================================================================
-- 4. The client's own sites, for their portal
-- =================================================================

create or replace function public.portal_sites()
returns table (id uuid, role text, name text, url text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.role,
         p.name,
         case when s.custom_domain is not null and s.domain_verified then 'https://' || s.custom_domain else s.live_url end
  from public.build_sites s
  join public.build_projects p on p.id = s.project_id
  where public.current_client_id() is not null
    and p.client_id = public.current_client_id()
    and p.status <> 'archived'
    and s.portal_button
    and s.live_url is not null
  order by s.role desc, p.name;
$$;

revoke all on function public.portal_sites() from public, anon;
grant execute on function public.portal_sites() to authenticated;
