-- 0087: how urgent, when it's due and which client, for the to-do items
-- inside notes (so they can be edited the same way as other to-dos).
--
-- NOTHING IS DELETED OR OVERWRITTEN BY THIS FILE. It adds three columns
-- to `note_checklist_items`. Every item you already have reads as
-- Normal, with no due date and no client, so lists look exactly as
-- before until someone changes one. Safe to run twice.
--
-- The items stay private to the person who wrote the note: the existing
-- "owner only" rule still decides who can see and change them.

alter table public.note_checklist_items
  add column if not exists priority text not null default 'normal';

alter table public.note_checklist_items
  add column if not exists due_date date;

alter table public.note_checklist_items
  add column if not exists client_id uuid references public.clients(id) on delete set null;

-- Added separately so that re-running this file can't skip it.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = to_regclass('public.note_checklist_items')
      and conname = 'note_checklist_items_priority_check'
  ) then
    alter table public.note_checklist_items
      add constraint note_checklist_items_priority_check
      check (priority in ('urgent', 'high', 'normal', 'low'));
  end if;
end
$$;

create index if not exists note_checklist_items_client on public.note_checklist_items (client_id) where client_id is not null;

comment on column public.note_checklist_items.priority is 'How urgent: urgent, high, normal or low (same as tasks.priority).';
comment on column public.note_checklist_items.due_date is 'When it is due; empty = no deadline.';
comment on column public.note_checklist_items.client_id is 'Which client it is for, if any. Cleared if the client is deleted.';
