-- 0074 - To-dos that open what they're about, and pinning to-dos to your dashboard
--
-- 1. A to-do can carry a link to the thing it's about. The Professional
--    Replier's "Decide on <client>'s message" to-do for the CEO now links
--    to the drafted message, and so does its notification (before, both
--    only went to the to-do list). Ones already made are fixed too.
--
-- 2. Pin a to-do to your dashboard. Pins are personal: pinning a to-do
--    puts it on YOUR dashboard only, so they live in their own table
--    (task_pins), private to whoever pinned.
--
-- Safe to run twice. Needs 0025, 0037 (task priority), 0053 and 0056.

-- =================================================================
-- 1. A link on a to-do (inside the app only)
-- =================================================================

alter table public.tasks add column if not exists link text;

alter table public.tasks drop constraint if exists tasks_link_internal;
alter table public.tasks add constraint tasks_link_internal
  check (link is null or (link like '/app/%' and char_length(link) <= 300));

-- The to-do's notification goes to its link when it has one. The same
-- as 0053's version otherwise.
create or replace function public.notify_task_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  client_name text;
  due_text text;
begin
  if new.video_id is not null then
    return new;
  end if;

  if new.assigned_to is null then
    return new;
  end if;

  if new.client_id is not null then
    select name into client_name from public.clients where id = new.client_id;
  end if;

  due_text := case
    when new.due_date is null then null
    else 'Due ' || to_char(new.due_date, 'FMDD FMMonth')
  end;

  if tg_op = 'INSERT' then
    perform public.notify_user(
      new.assigned_to,
      'task_assigned',
      'New task: ' || new.text,
      concat_ws(' ' || chr(183) || ' ', client_name, due_text),
      coalesce(new.link, '/app/my-work')
    );
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    perform public.notify_user(
      new.assigned_to,
      'task_assigned',
      'A task was passed to you: ' || new.text,
      concat_ws(' ' || chr(183) || ' ', client_name, due_text),
      coalesce(new.link, '/app/my-work')
    );
  elsif new.due_date is distinct from old.due_date then
    perform public.notify_user(
      new.assigned_to,
      'task_deadline_changed',
      'Deadline changed: ' || new.text,
      case when new.due_date is null then 'The due date was removed.' else due_text end,
      coalesce(new.link, '/app/my-work')
    );
  elsif new.text is distinct from old.text then
    perform public.notify_user(
      new.assigned_to,
      'task_updated',
      'A task of yours was reworded',
      new.text,
      coalesce(new.link, '/app/my-work')
    );
  end if;

  return new;
end;
$$;

-- The Replier's to-do for the CEO links to the drafted message. The same
-- as 0056's version otherwise.
create or replace function public.replier_escalate(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.replier_runs;
  who text;
  client_name text;
  ceo record;
begin
  select * into r from public.replier_runs where id = target;
  if r.id is null or not r.needs_ceo or r.escalated_at is not null then return; end if;
  if r.created_by <> auth.uid() and not public.is_ceo_role() then
    raise exception 'Not your reply.';
  end if;
  select coalesce(nullif(btrim(full_name), ''), 'Someone on the team') into who from public.profiles where id = r.created_by;
  select name into client_name from public.clients where id = r.client_id;
  for ceo in select id from public.profiles where role = 'ceo' loop
    if ceo.id = r.created_by then continue; end if;
    -- The to-do's own notification (tasks_notify) tells the CEO.
    insert into public.tasks (client_id, assigned_to, text, due_date, priority, link)
    values (
      r.client_id,
      ceo.id,
      left(concat('Decide on ', coalesce(client_name, 'a client'), '''s message (', who, '): ', coalesce(r.ceo_reason, 'needs you')), 500),
      current_date,
      'high',
      '/app/messages?tab=replier&run=' || r.id
    );
  end loop;
  update public.replier_runs set escalated_at = now() where id = r.id;
end;
$$;
revoke all on function public.replier_escalate(uuid) from public;
grant execute on function public.replier_escalate(uuid) to authenticated;

-- The ones already made: find the message each "Decide on" to-do was
-- made for (same wording, same client), and link the to-do and its
-- notification to it.
with made as (
  select distinct on (t.id) t.id as task_id, t.assigned_to, t.text, r.id as run_id
  from public.tasks t
  join public.replier_runs r on r.escalated_at is not null and r.client_id is not distinct from t.client_id
  left join public.clients c on c.id = r.client_id
  left join public.profiles p on p.id = r.created_by
  where t.link is null
    and t.text like 'Decide on %'
    and t.text = left(concat('Decide on ', coalesce(c.name, 'a client'), '''s message (', coalesce(nullif(btrim(p.full_name), ''), 'Someone on the team'), '): ', coalesce(r.ceo_reason, 'needs you')), 500)
  order by t.id, r.escalated_at desc
),
linked as (
  update public.tasks t set link = '/app/messages?tab=replier&run=' || m.run_id
  from made m where t.id = m.task_id
  returning t.id, t.assigned_to, t.text, t.link
)
update public.notifications n set href = l.link
from linked l
where n.user_id = l.assigned_to and n.href = '/app/my-work' and n.title = 'New task: ' || l.text;

-- =================================================================
-- 2. Pinning a to-do to your own dashboard
-- =================================================================

create table if not exists public.task_pins (
  task_id     uuid not null references public.tasks(id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (task_id, user_id)
);

create index if not exists task_pins_user on public.task_pins (user_id, created_at desc);

alter table public.task_pins enable row level security;

-- Your own pins only, and only on to-dos you can see.
drop policy if exists "task_pins: own" on public.task_pins;
create policy "task_pins: own"
  on public.task_pins for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id));

revoke all on public.task_pins from anon;
grant select, insert, delete on public.task_pins to authenticated;
