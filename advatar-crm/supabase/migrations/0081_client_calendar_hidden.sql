-- 0081: remove things from a client's calendar.
--
-- A client's calendar (their portal, and the Calendar tab on their
-- record) shows some things that aren't saved anywhere as entries:
-- shoot days worked out from each video's filming date, and the days
-- videos went out. This remembers the ones the team has taken off one
-- client's calendar, so they stay off.
--
-- `item` is what was removed: 'shoot:YYYY-MM-DD' for a worked-out
-- shoot day, 'video:<video id>' for a posted video.

create table if not exists public.client_calendar_hidden (
  client_id uuid not null references public.clients (id) on delete cascade,
  item text not null check (item ~ '^(shoot:\d{4}-\d{2}-\d{2}|video:[0-9a-f-]{36})$'),
  hidden_by uuid references public.profiles (id) on delete set null default auth.uid(),
  hidden_at timestamptz not null default now(),
  primary key (client_id, item)
);

alter table public.client_calendar_hidden enable row level security;

-- The client's own calendar needs to know what to leave out.
drop policy if exists "client_calendar_hidden: client reads own" on public.client_calendar_hidden;
create policy "client_calendar_hidden: client reads own" on public.client_calendar_hidden
  for select using (public.current_role() = 'client' and client_id = public.current_client_id());

drop policy if exists "client_calendar_hidden: team reads" on public.client_calendar_hidden;
create policy "client_calendar_hidden: team reads" on public.client_calendar_hidden
  for select using (public.current_role() <> 'client' and public.can_see_client(client_id));

-- The CEO, and operations managers on that client, take things off
-- and put them back.
drop policy if exists "client_calendar_hidden: management adds" on public.client_calendar_hidden;
create policy "client_calendar_hidden: management adds" on public.client_calendar_hidden
  for insert with check (public.can_manage_client(client_id));

drop policy if exists "client_calendar_hidden: management removes" on public.client_calendar_hidden;
create policy "client_calendar_hidden: management removes" on public.client_calendar_hidden
  for delete using (public.can_manage_client(client_id));

grant select, insert, delete on public.client_calendar_hidden to authenticated;
grant all on public.client_calendar_hidden to service_role;
