-- 0080: "Your service" for every client.
--
-- What each client sees on their "Your service" page: everything we
-- deliver, grouped and laid out, with no prices. Before this only a
-- client who paid through a proposal had the page (and it showed the
-- prices). Now the team can set it up for any client, from any
-- proposal (whatever business name it was made under), from a
-- proposal template, or by typing it in, and edit every line.
--
-- `content` is the finished list the client sees (lib/service-view.ts
-- checks its shape before it's saved). It never holds a price.
-- A client with no row still gets the page automatically from the
-- proposal they paid, as before.

create table if not exists public.client_service (
  client_id uuid primary key references public.clients (id) on delete cascade,
  source text not null default 'manual' check (source in ('proposal', 'template', 'manual')),
  proposal_id uuid references public.proposals (id) on delete set null,
  template_id uuid references public.proposal_templates (id) on delete set null,
  package_id text check (package_id is null or char_length(package_id) <= 40),
  content jsonb not null default '{}'::jsonb
    check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 100000),
  shown boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);

create index if not exists client_service_proposal_idx on public.client_service (proposal_id);

alter table public.client_service enable row level security;

-- The client reads their own, only while it's switched on.
drop policy if exists "client_service: client reads own" on public.client_service;
create policy "client_service: client reads own" on public.client_service
  for select using (
    public.current_role() = 'client'
    and client_id = public.current_client_id()
    and shown
  );

-- Anyone on the team who can see the client can read it.
drop policy if exists "client_service: team reads" on public.client_service;
create policy "client_service: team reads" on public.client_service
  for select using (public.current_role() <> 'client' and public.can_see_client(client_id));

-- The CEO, and operations managers on that client, set it up.
drop policy if exists "client_service: management adds" on public.client_service;
create policy "client_service: management adds" on public.client_service
  for insert with check (public.can_manage_client(client_id));

drop policy if exists "client_service: management changes" on public.client_service;
create policy "client_service: management changes" on public.client_service
  for update using (public.can_manage_client(client_id)) with check (public.can_manage_client(client_id));

drop policy if exists "client_service: management removes" on public.client_service;
create policy "client_service: management removes" on public.client_service
  for delete using (public.can_manage_client(client_id));

create or replace function public.client_service_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

drop trigger if exists client_service_touch on public.client_service;
create trigger client_service_touch before update on public.client_service
  for each row execute procedure public.client_service_touch();

grant select, insert, update, delete on public.client_service to authenticated;
grant all on public.client_service to service_role;
