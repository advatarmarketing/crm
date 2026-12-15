-- 0073 - Daily tasks: your own daily habits, with the totals kept
--
-- A "Daily tasks" tab inside To-do. Each person makes a group of things
-- they want to do every day ("Read 2 pages of Qur'an", "10 sales
-- calls"), ticks them off each day, and the "Daily data" tab adds it up
-- ("92 pages of Qur'an read").
--
-- Groups: one is in use at a time. Making a new group (to improve on
-- the last one) puts the old one away: it is kept, with everything that
-- was ticked in it, but no longer shown for ticking. Any old group can
-- be put back in use. The group in use can be pinned to the dashboard.
--
-- Private, like Notes (0032): every policy is owner only. Nobody else,
-- the CEO included, can read anyone's daily tasks.
--
-- Safe to run twice. Needs the profiles table (0001).

-- =================================================================
-- 1. Groups
-- =================================================================

create table if not exists public.daily_groups (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  active      boolean not null default true,
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  -- When it was put away (a newer group took over). Null while in use.
  retired_at  timestamptz
);

-- One group in use per person.
create unique index if not exists daily_groups_one_active
  on public.daily_groups (owner_id) where active;

create index if not exists daily_groups_owner on public.daily_groups (owner_id, created_at desc);

-- =================================================================
-- 2. Tasks in a group
-- =================================================================
-- amount + unit are what one day's tick counts for: "2" "pages". Both
-- empty means a plain yes/no task, counted in days.
--
-- A task that has been ticked is never deleted from the app, only
-- removed (removed_at), so its history still adds up on Daily data.

create table if not exists public.daily_tasks (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.daily_groups(id) on delete cascade,
  owner_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  text        text not null check (char_length(btrim(text)) between 1 and 200),
  amount      numeric check (amount is null or (amount > 0 and amount <= 1000000)),
  unit        text check (unit is null or char_length(unit) <= 40),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  removed_at  timestamptz
);

create index if not exists daily_tasks_group on public.daily_tasks (group_id, position);

-- =================================================================
-- 3. Ticks: one row per task per day done
-- =================================================================
-- amount is copied from the task when ticked, so changing a task from
-- 2 pages to 3 later doesn't rewrite what was already done.

create table if not exists public.daily_checks (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.daily_tasks(id) on delete cascade,
  owner_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day         date not null,
  amount      numeric,
  created_at  timestamptz not null default now(),
  unique (task_id, day)
);

create index if not exists daily_checks_owner_day on public.daily_checks (owner_id, day);

-- =================================================================
-- 4. Row-level security: owner only, everywhere
-- =================================================================

alter table public.daily_groups enable row level security;
alter table public.daily_tasks enable row level security;
alter table public.daily_checks enable row level security;

drop policy if exists "daily_groups: owner only" on public.daily_groups;
create policy "daily_groups: owner only"
  on public.daily_groups for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "daily_tasks: owner only" on public.daily_tasks;
create policy "daily_tasks: owner only"
  on public.daily_tasks for all
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.daily_groups g where g.id = group_id and g.owner_id = auth.uid())
  );

drop policy if exists "daily_checks: owner only" on public.daily_checks;
create policy "daily_checks: owner only"
  on public.daily_checks for all
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.daily_tasks t where t.id = task_id and t.owner_id = auth.uid())
  );

revoke all on public.daily_groups from anon;
revoke all on public.daily_tasks from anon;
revoke all on public.daily_checks from anon;

grant select, insert, update, delete on public.daily_groups to authenticated;
grant select, insert, update, delete on public.daily_tasks to authenticated;
grant select, insert, update, delete on public.daily_checks to authenticated;
