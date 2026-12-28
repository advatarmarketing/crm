-- 0100: one alert, not two, when a client asks for changes.
--
-- Also: the team can add to a client's history but no longer rewrite or
-- remove what's in it. (The CEO and operations keep full access.)
--
-- Safe to run more than once. The app works the same before it's run.

CREATE OR REPLACE FUNCTION public.notify_feedback()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  parent record;
  client_name text;
  author_name text;
  author_role text;
  recipient uuid;
  preview text;
  href text;
begin
  select s.id, s.title, s.client_id, s.created_by, s.client_decision, s.client_decided_at
    into parent
  from public.submissions s
  where s.id = new.submission_id;

  if parent.id is null then
    return new;
  end if;

  -- The words that come with "please change this": client_decide_submission
  -- saves both together and tells everyone itself, words included. Without
  -- this, each person got two alerts for one answer.
  if new.audience = 'client' and parent.client_decision = 'changes_requested' and parent.client_decided_at = now() then
    return new;
  end if;

  select name into client_name from public.clients where id = parent.client_id;
  select coalesce(nullif(btrim(full_name), ''), 'Someone'), role into author_name, author_role
  from public.profiles where id = new.author_id;

  preview := case
    when length(new.body) > 90 then left(new.body, 87) || '...'
    else new.body
  end;
  -- Opens the video itself, for whoever clicks (app/app/videos/open).
  href := '/app/videos/open?s=' || parent.id::text;

  -- Whoever made the video: the person who started it and everyone who
  -- added a version of it (notify_user skips the note's own author).
  for recipient in
    select parent.created_by
    union
    select v.submitted_by from public.submission_versions v
    where v.submission_id = parent.id and v.submitted_by is not null
  loop
    perform public.notify_user(
      recipient,
      'upload_feedback',
      case when new.audience = 'team'
        then 'Feedback from ' || coalesce(author_name, 'the team') || ' on ' || parent.title
        else 'Feedback on ' || parent.title
      end,
      preview,
      href
    );
  end loop;

  -- A client's note, or a videographer answering the team: the CEO and
  -- the team running the client.
  if new.audience = 'client' or author_role = 'videographer' then
    for recipient in
      select p.id from public.profiles p where p.role = 'ceo'
      union
      select cs.staff_id
      from public.client_staff cs
      join public.profiles p on p.id = cs.staff_id
      where cs.client_id = parent.client_id
        and p.role in ('operations_manager', 'staff')
    loop
      perform public.notify_user(
        recipient,
        case when new.audience = 'client' then 'upload_client_feedback' else 'upload_feedback' end,
        case when new.audience = 'client'
          then 'Client comment on ' || parent.title
          else coalesce(author_name, 'The videographer') || ' replied on ' || parent.title
        end,
        concat_ws(' ' || chr(183) || ' ', client_name, preview),
        href
      );
    end loop;
  end if;

  return new;
end;
$function$;

do $$
declare p record;
begin
  select qual, with_check into p from pg_policies
   where schemaname = 'public' and tablename = 'client_activity' and policyname = 'client_activity: staff assigned' and cmd = 'ALL';
  if found then
    execute 'drop policy "client_activity: staff assigned" on public.client_activity';
    execute format('create policy "client_activity: staff assigned" on public.client_activity for select using (%s)', p.qual);
    execute 'drop policy if exists "client_activity: staff add" on public.client_activity';
    execute format('create policy "client_activity: staff add" on public.client_activity for insert with check (%s)', p.with_check);
  end if;
end $$;
