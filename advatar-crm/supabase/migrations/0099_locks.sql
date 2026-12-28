-- 0099: Locks (run this one first if you can)
-- Tightens who can change what in the database, so it matches the app.
-- Nothing changes in the app. No data is changed. Safe to run twice, and at any time.

-- ---------------------------------------------------------------- the team list
-- For reading only.
revoke all on public.team_directory from public, anon, authenticated;
grant select on public.team_directory to authenticated;

-- ---------------------------------------------------------------- who is who
create or replace function public.profiles_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Only somebody signed in and working straight on the table. The server makes and changes logins itself.
  if current_user <> 'authenticated' or coalesce(public.is_ceo_role(), false) then return new; end if;
  if new.id is distinct from old.id or new.role is distinct from old.role or new.client_id is distinct from old.client_id then
    raise exception 'Only the CEO can change what a login can do.';
  end if;
  if old.id <> auth.uid() and old.role = 'ceo' then raise exception 'Only the CEO can change this.'; end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------- proposals
-- What the client chose, agreed and paid is only ever written by the CRM itself.
create or replace function public.proposals_truth_guard() returns trigger
language plpgsql set search_path = public as $$
declare a jsonb := to_jsonb(new); b jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end; k text;
begin
  if current_user <> 'authenticated' then return new; end if;
  foreach k in array array['choice', 'accepted_email', 'accepted_at', 'amount', 'invoice_number', 'payment_method', 'stripe_session_id', 'stripe_subscription_id', 'paid_at', 'login_profile_id', 'first_opened_at', 'finished_at'] loop
    if a -> k is distinct from coalesce(b -> k, 'null'::jsonb) then raise exception 'What the client chose, agreed and paid can''t be changed by hand.'; end if;
  end loop;
  if new.status is distinct from (b ->> 'status') and new.status in ('awaiting_payment', 'awaiting_cash', 'paid') then raise exception 'What the client chose, agreed and paid can''t be changed by hand.'; end if;
  return new;
end $$;
drop trigger if exists proposals_truth_guard on public.proposals;
create trigger proposals_truth_guard before insert or update on public.proposals for each row execute function public.proposals_truth_guard();

-- ---------------------------------------------------------------- videos
-- "The client approved it" is only written when the client says so.
create or replace function public.submissions_truth_guard() returns trigger
language plpgsql set search_path = public as $$
declare a jsonb := to_jsonb(new); b jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end; k text;
begin
  if current_user <> 'authenticated' then return new; end if;
  foreach k in array array['client_decision', 'client_decided_at'] loop
    if a -> k is distinct from coalesce(b -> k, 'null'::jsonb) then raise exception 'Only the client can say what they think of a video.'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists submissions_truth_guard on public.submissions;
create trigger submissions_truth_guard before insert or update on public.submissions for each row execute function public.submissions_truth_guard();

-- ---------------------------------------------------------------- to-dos
-- A client sees what's theirs to do: a to-do on them that nobody on the team is down for. Not the team's own work.
drop policy if exists "tasks: client read own" on public.tasks;
create policy "tasks: client read own" on public.tasks for select
  using (public.current_role() = 'client' and client_id = public.current_client_id() and assigned_to is null and video_id is null);

-- ---------------------------------------------------------------- messages
-- You can only write as yourself.
create or replace function public.messages_sender_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and new.sender_id is distinct from auth.uid() then raise exception 'You can only write as yourself.'; end if;
  return new;
end $$;
drop trigger if exists messages_sender_guard on public.messages;
create trigger messages_sender_guard before insert on public.messages for each row execute function public.messages_sender_guard();

-- ---------------------------------------------------------------- functions
-- Alerts are made by the CRM, never by a person calling this.
revoke all on function public.notify_user(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.notify_user(uuid, text, text, text, text, boolean) to service_role;

-- Signed-out visitors have no business with any of these.
do $$ declare f text;
begin
  foreach f in array array['ai_spend_report(timestamptz, timestamptz, timestamptz)', 'attach_script(uuid, uuid)', 'client_account_summary()', 'client_decide_submission(uuid, text, text)', 'clients_needing_team()',
    'mark_tour_seen()', 'record_cash_payment(uuid, numeric, text)', 'replier_escalate(uuid)', 'set_own_content_access(uuid, boolean)', 'set_replier_access(uuid, boolean)', 'sync_video_steps(uuid)', 'client_revision_mode(uuid)', 'video_step_assignee(uuid)'] loop
    if to_regprocedure('public.' || f) is not null then
      execute 'revoke all on function public.' || f || ' from public, anon';
      execute 'grant execute on function public.' || f || ' to authenticated, service_role';
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
