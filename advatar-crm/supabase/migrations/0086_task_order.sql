-- 0086: drag to-dos into your own order.
--
-- NOTHING IS DELETED OR OVERWRITTEN BY THIS FILE. It adds one column to
-- `tasks` (empty for every to-do you already have, so lists look exactly
-- as before until someone drags one) and one function. Safe to run twice.
--
-- `position` is the place in the list of the person the to-do is
-- assigned to: 1 at the top. To-dos nobody has placed yet (empty) sit
-- above the placed ones, in the old order (priority, then due date), so
-- something new is seen before it is put where it belongs.

alter table public.tasks add column if not exists position integer;

create index if not exists tasks_assignee_position on public.tasks (assigned_to, position) where done = false;

-- Saves a whole new order in one go: the first id gets 1, the next 2...
-- security invoker: it runs as the person dragging, so the `tasks`
-- policies decide which rows they may change. A row they can't update is
-- simply left as it was.
create or replace function public.reorder_tasks(task_ids uuid[])
returns integer
language sql
security invoker
set search_path = public
as $$
  with moved as (
    update public.tasks t
       set position = x.ord
      from unnest(task_ids[1:500]) with ordinality as x(id, ord)
     where t.id = x.id
       and t.position is distinct from x.ord
    returning 1
  )
  select count(*)::integer from moved;
$$;

revoke all on function public.reorder_tasks(uuid[]) from public, anon;
grant execute on function public.reorder_tasks(uuid[]) to authenticated;

comment on column public.tasks.position is 'Place in the assignee''s to-do list (1 = top); empty = not placed yet, shown above the placed ones.';
