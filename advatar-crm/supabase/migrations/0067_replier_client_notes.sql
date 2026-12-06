-- 0067 - Replies that respect what each client pays for
--
-- 1. Notes for replies, per client: key facts the reply writer must
--    respect, written by the team ("Not paying for approval before
--    posting: we quality-check and post everything ourselves. Approval
--    is a paid extra and the contract says it isn't included.").
--    Read by anyone who can use the reply writer and see the client;
--    written by the CEO, operations and staff who can see the client.
--
-- 2. Replies written for the in-app chat with the client ('app').
--
-- 3. The reply writer's starting facts said "Clients review and approve
--    videos before they are posted." That isn't true for every client:
--    it depends on their package. Corrected only if that line is still
--    there word for word; a playbook the CEO has rewritten is left alone.
--
-- Safe to run twice. Needs 0056.

create table if not exists public.client_reply_notes (
  client_id uuid primary key references public.clients (id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 4000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.client_reply_notes enable row level security;

drop policy if exists "client_reply_notes: read" on public.client_reply_notes;
create policy "client_reply_notes: read" on public.client_reply_notes
  for select using (
    public.current_role() in ('ceo', 'operations_manager', 'staff', 'videographer')
    and public.can_see_client(client_id)
  );

drop policy if exists "client_reply_notes: write" on public.client_reply_notes;
create policy "client_reply_notes: write" on public.client_reply_notes
  for all using (
    public.current_role() in ('ceo', 'operations_manager', 'staff')
    and public.can_see_client(client_id)
  )
  with check (
    public.current_role() in ('ceo', 'operations_manager', 'staff')
    and public.can_see_client(client_id)
  );

alter table public.replier_runs drop constraint if exists replier_runs_channel_check;
alter table public.replier_runs add constraint replier_runs_channel_check
  check (channel in ('whatsapp', 'instagram', 'email', 'text', 'app'));

update public.replier_playbook
   set facts = replace(
         facts,
         'Clients review and approve videos before they are posted.',
         'Whether a client reviews and approves videos before they are posted depends on their package. On most packages they don''t: Advatar quality-checks and posts every video itself. Approval before posting is a paid extra.'
       ),
       updated_at = now()
 where facts like '%Clients review and approve videos before they are posted.%';
