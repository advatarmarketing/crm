-- 0070 - The Professional Replier for operations managers
--
-- The CEO always had the Professional Replier; everyone else only once
-- the CEO switched it on for them on Team access. Operations managers
-- now always have it too (the tab on Messages, and suggested replies in
-- the client chat), the same as the CEO. Staff and videographers still
-- need the switch. The playbook and the examples stay the CEO's to edit.
--
-- Safe to run twice. Needs 0056.

create or replace function public.can_use_replier()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_ceo_role()
      or public.current_role() = 'operations_manager'
      or exists (select 1 from public.replier_access where profile_id = auth.uid());
$$;

revoke all on function public.can_use_replier() from public;
grant execute on function public.can_use_replier() to authenticated;
