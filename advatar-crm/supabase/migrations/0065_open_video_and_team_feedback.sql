-- 0065 - Upload notifications open the video; feedback for the team
--
-- 1. "Watch it" on a new upload, a new cut, a corrected link, a
--    client's verdict or a feedback note now opens that video's own
--    page (with the player, the changes to make and the script) instead
--    of the Uploads list. The link goes through /app/videos/open, which
--    sends each person to the right page for them.
--
-- 2. Feedback from the CEO, operations or staff on a video goes to
--    whoever made it: the person who started it and everyone who added
--    a version (it used to reach only the person who started it, often
--    not the videographer). The videographer can answer in the same
--    team-only thread; their answer goes to the CEO and the team, and
--    isn't turned into a new change to make.
--
-- Each function below is its current version with only the link and
-- the people told changed.
--
-- Safe to run twice. Needs 0028, 0030, 0042 and 0061.

-- A new upload or cut: the team is sent to the video.
CREATE OR REPLACE FUNCTION public.notify_new_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  parent record;
  client_name text;
  recipient uuid;
begin
  select s.id, s.title, s.client_id, s.created_by, s.visibility
    into parent
  from public.submissions s
  where s.id = new.submission_id;

  if parent.id is null then
    return new;
  end if;

  select name into client_name from public.clients where id = parent.client_id;

  -- The team: the CEO always, plus whoever is assigned to the client
  -- - except the videographer who just uploaded, whom notify_user()
  -- already refuses to notify about their own action.
  for recipient in
    select p.id
    from public.profiles p
    where p.role = 'ceo'
    union
    select cs.staff_id
    from public.client_staff cs
    join public.profiles p on p.id = cs.staff_id
    where cs.client_id = parent.client_id
      and p.role in ('operations_manager', 'staff')
  loop
    perform public.notify_user(
      recipient,
      'upload_new_version',
      case when new.version = 1
        then 'New upload: ' || parent.title
        else 'New cut (v' || new.version || '): ' || parent.title
      end,
      concat_ws(' ' || chr(183) || ' ', client_name, 'ready to review'),
      '/app/videos/open?s=' || parent.id::text
    );
  end loop;

  -- The client, but only on a video they can already see, and never
  -- on the first version - v1 of a shared submission is covered by
  -- the share itself (submitWorkAction, or submissions_shared_notify),
  -- and sending both would mean two emails for one event.
  if parent.visibility = 'team_and_client' and new.version > 1 then
    for recipient in
      select id from public.profiles
      where role = 'client' and client_id = parent.client_id
    loop
      perform public.notify_user(
        recipient,
        'upload_new_version_client',
        'An updated cut of "' || parent.title || '" is ready',
        'Version ' || new.version || ' is on your Uploads tab.',
        '/app/portal/uploads'
      );
    end loop;
  end if;

  return new;
end;
$function$;

-- A corrected link.
CREATE OR REPLACE FUNCTION public.fix_video_link(target_video uuid, link text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v record;
  sub record;
  clean text := btrim(coalesce(link, ''));
  recipient uuid;
begin
  if auth.uid() is null or public.current_role() <> 'videographer' then
    raise exception 'Only a videographer corrects links this way.' using errcode = '42501';
  end if;
  if clean !~* '^https?://' or length(clean) > 1000 then
    raise exception 'That doesn''t look like a video link.' using errcode = '22023';
  end if;

  select cv.id, cv.client_id, cv.submission_id into v
  from public.content_videos cv
  where cv.id = target_video;
  if v.id is null or not public.is_assigned_staff(v.client_id) then
    raise exception 'You can''t change that video.' using errcode = '42501';
  end if;

  select s.id, s.title, s.client_id, s.current_version, s.visibility into sub
  from public.submissions s
  where s.id = v.submission_id
  for update;
  if sub.id is null or coalesce(sub.current_version, 0) < 1 then
    raise exception 'That video has no link to correct yet. Add one first.' using errcode = '22023';
  end if;

  update public.submission_versions
     set url = clean, stream_url = null
   where submission_id = sub.id and version = sub.current_version;

  -- A link the client could see is a video nobody has approved any
  -- more: back to the CEO and operations, who are told.
  if sub.visibility = 'team_and_client' and not public.videographer_can_share() then
    update public.submissions
       set visibility = 'team_only', status = 'submitted', updated_at = now()
     where id = sub.id;
  end if;

  for recipient in
    select p.id from public.profiles p where p.role = 'ceo'
    union
    select cs.staff_id from public.client_staff cs
    join public.profiles p on p.id = cs.staff_id
    where cs.client_id = sub.client_id and p.role in ('operations_manager', 'staff')
  loop
    perform public.notify_user(
      recipient,
      'upload_new_version',
      'Link corrected: ' || sub.title,
      concat_ws(' ' || chr(183) || ' ', (select name from public.clients where id = sub.client_id), 'ready to review'),
      '/app/videos/open?s=' || sub.id::text
    );
  end loop;

  return sub.current_version;
end;
$function$;

-- The client's verdict.
CREATE OR REPLACE FUNCTION public.client_decide_submission(target_submission_id uuid, decision text, note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  sub record;
  mode text;
  rounds integer;
  client_name text;
  manager record;
begin
  if public.current_role() <> 'client' then
    raise exception 'Only the client can approve or ask for changes here.';
  end if;

  if decision not in ('approved', 'changes_requested') then
    raise exception 'Unknown decision.';
  end if;

  select id, client_id, title, visibility, current_version, created_by, client_change_rounds
    into sub
    from public.submissions
   where id = target_submission_id;

  if sub.id is null
     or sub.client_id is distinct from public.current_client_id()
     or sub.visibility <> 'team_and_client'
     or sub.current_version < 1 then
    raise exception 'That video is not available to review.';
  end if;

  mode := public.client_revision_mode(sub.client_id);
  rounds := (select revision_rounds from public.client_packages where client_id = sub.client_id);

  if mode = 'none' then
    raise exception 'Reviews are not part of your package.';
  end if;

  if decision = 'changes_requested' then
    if mode = 'approve' then
      raise exception 'Your package includes approval but not change requests.';
    end if;
    if rounds is not null and sub.client_change_rounds >= rounds then
      raise exception 'You have used all % round(s) of changes for this video.', rounds;
    end if;
  end if;

  update public.submissions
     set client_decision = decision,
         client_decided_at = now(),
         client_change_rounds = client_change_rounds + (case when decision = 'changes_requested' then 1 else 0 end)
   where id = sub.id;

  -- A note only travels with a change request; approving is a tick.
  if decision = 'changes_requested' and coalesce(btrim(note), '') <> '' then
    insert into public.submission_feedback (submission_id, version, body, author_id, audience)
    values (sub.id, sub.current_version, left(btrim(note), 4000), auth.uid(), 'client');
  end if;

  select name into client_name from public.clients where id = sub.client_id;

  -- Tell whoever made it, and everyone managing this client.
  perform public.notify_user(
    sub.created_by,
    'client_decision',
    case when decision = 'approved'
         then coalesce(client_name, 'The client') || ' approved "' || sub.title || '"'
         else coalesce(client_name, 'The client') || ' asked for changes on "' || sub.title || '"' end,
    nullif(btrim(note), ''),
    '/app/videos/open?s=' || sub.id::text
  );

  for manager in
    select p.id from public.profiles p
     where p.id is distinct from sub.created_by
       and (p.role = 'ceo'
            or (p.role in ('operations_manager', 'staff')
                and exists (select 1 from public.client_staff cs
                             where cs.client_id = sub.client_id and cs.staff_id = p.id)))
  loop
    perform public.notify_user(
      manager.id,
      'client_decision',
      case when decision = 'approved'
           then coalesce(client_name, 'The client') || ' approved "' || sub.title || '"'
           else coalesce(client_name, 'The client') || ' asked for changes on "' || sub.title || '"' end,
      nullif(btrim(note), ''),
      '/app/videos/open?s=' || sub.id::text
    );
  end loop;

  return decision;
end;
$function$;

-- Feedback notes.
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
  select s.id, s.title, s.client_id, s.created_by
    into parent
  from public.submissions s
  where s.id = new.submission_id;

  if parent.id is null then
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

-- Changes to make from notes, but not from a videographer's answer.
CREATE OR REPLACE FUNCTION public.build_checklist_from_feedback()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  submission_owner uuid;
  chunk text;
  cleaned text;
  parts text[];
  made integer := 0;
begin
  select created_by into submission_owner from public.submissions where id = new.submission_id;

  -- Their own note on their own work: nothing to action.
  if submission_owner is not null and new.author_id = submission_owner then
    return new;
  end if;

  -- A videographer answering the team's feedback ("done, the colour
  -- is fixed") is a reply, not a new change to make (0065).
  if exists (select 1 from public.profiles where id = new.author_id and role = 'videographer') then
    return new;
  end if;

  if new.body is null or btrim(new.body) = '' then
    return new;
  end if;

  if position(e'\n' in new.body) > 0 then
    parts := regexp_split_to_array(new.body, e'\n');
  elsif length(new.body) > 180 then
    -- Split after . ! or ? followed by a space. Done by first marking
    -- those boundaries with a newline and then splitting on it, rather
    -- than with a lookbehind - the back-reference is supported
    -- everywhere and keeps the punctuation on its own sentence.
    parts := regexp_split_to_array(
      regexp_replace(new.body, '([.!?])\s+', e'\\1\n', 'g'),
      e'\n'
    );
  else
    parts := array[new.body];
  end if;

  foreach chunk in array parts loop
    -- Strip a leading bullet, dash, or "1." numbering.
    cleaned := btrim(regexp_replace(
      chunk,
      -- Built with chr() rather than written literally so this file
      -- stays pure ASCII. A migration is copied through clipboards,
      -- chat windows and the Supabase editor before it ever reaches
      -- Postgres, and a bullet or a curly quote is exactly the sort of
      -- character one of those quietly rewrites. chr(8226) is a
      -- bullet, chr(8211) an en dash.
      '^\s*([-*' || chr(8226) || chr(8211) || ']|\d+[.)])\s*',
      ''
    ));

    -- One- and two-character leftovers are punctuation, not tasks.
    if length(cleaned) < 3 then
      continue;
    end if;

    insert into public.submission_checklist
      (submission_id, feedback_id, version, text, source)
    values
      (new.submission_id, new.id, new.version, cleaned, new.audience);

    made := made + 1;
  end loop;

  if made > 0 then
    update public.submission_feedback set checklist_built = true where id = new.id;
  end if;

  return new;
end;
$function$;

-- The videographer on the client answers the team's feedback.
drop policy if exists "submission_feedback: videographer answers the team" on public.submission_feedback;
create policy "submission_feedback: videographer answers the team" on public.submission_feedback
  for insert with check (
    public.current_role() = 'videographer'
    and audience = 'team'
    and author_id = auth.uid()
    and (public.films_submission(submission_id) or public.owns_submission(submission_id))
  );
