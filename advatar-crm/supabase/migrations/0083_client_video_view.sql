-- 0083 - Clicking a video in the client's portal opens it
--
-- The client's video boxes now open each video in place (its status,
-- its script while it's still planned, the player once it's made, and
-- feedback only if their package includes it). Two database changes
-- make sure what they open is right:
--
-- 1. A posted video can always be watched. The app already shared a
--    video with the client when someone ticked "posted" (0069), but a
--    video posted first and given its link afterwards, or posted some
--    other way, stayed team-only. Now the database shares it whenever
--    a video is posted and has a cut, however that happened.
--
-- 2. No "please check it" notification for a video that's already
--    out: it's live on their social media, so there's nothing to check.
--    Every other "new video ready" notification now opens that video
--    directly instead of the top of the Videos page.
--
-- Videos already posted but still team-only are shared at the end,
-- quietly (because of change 2, no notifications are sent for them).
--
-- Safe to run twice. Needs 0028, 0042, 0060 and 0065.

-- -----------------------------------------------------------------
-- 1. Posted videos are shared with the client
-- -----------------------------------------------------------------

create or replace function public.share_posted_video()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.posted_at is not null and new.submission_id is not null then
    update public.submissions
       set visibility = 'team_and_client'
     where id = new.submission_id
       and current_version >= 1
       and visibility is distinct from 'team_and_client';
  end if;
  return new;
end;
$$;

revoke all on function public.share_posted_video() from public, anon, authenticated;

-- 0060 lets only the CEO and operations show a video to a client. A
-- posted video is the exception: it's already public on the client's
-- social media, and only the people allowed to tick "posted" can get
-- it there. Without this, staff or a videographer ticking "posted"
-- would be refused by step 1. Otherwise the same as 0060.
create or replace function public.submissions_approve_before_client()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who text := public.current_role();
  approver boolean;
begin
  -- The app's own server jobs and the database's triggers run with no
  -- signed-in person; they are not what this guards against.
  if auth.uid() is null then
    return new;
  end if;

  approver := who in ('ceo', 'operations_manager');

  -- The CEO or operations approving a client's video: it goes to them.
  if tg_op = 'UPDATE'
     and approver
     and new.client_id is not null
     and new.status = 'approved'
     and old.status is distinct from 'approved' then
    new.visibility := 'team_and_client';
  end if;

  -- Anyone else trying to show it to the client, unless it's posted.
  if new.visibility = 'team_and_client'
     and (tg_op = 'INSERT' or old.visibility is distinct from 'team_and_client')
     and not approver
     and not (who = 'videographer' and public.videographer_can_share())
     and not exists (
       select 1 from public.content_videos v
        where v.submission_id = new.id and v.posted_at is not null
     ) then
    raise exception 'Only the CEO or operations can approve a video for the client.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists content_videos_share_posted on public.content_videos;
create trigger content_videos_share_posted
  after insert or update of posted_at, submission_id on public.content_videos
  for each row execute procedure public.share_posted_video();

-- -----------------------------------------------------------------
-- 2. The "new video ready" notification
-- -----------------------------------------------------------------

create or replace function public.notify_submission_shared()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient uuid;
begin
  if new.visibility is not distinct from old.visibility then
    return new;
  end if;

  if new.visibility <> 'team_and_client' then
    return new;
  end if;

  -- Already posted: it's out, there's nothing for them to check.
  if exists (
    select 1 from public.content_videos v
     where v.submission_id = new.id and v.posted_at is not null
  ) then
    return new;
  end if;

  for recipient in
    select id from public.profiles
    where role = 'client' and client_id = new.client_id
  loop
    perform public.notify_user(
      recipient,
      'upload_shared',
      case new.kind when 'thumbnail' then 'New thumbnail ready'
                    when 'graphic' then 'New graphic ready'
                    else 'New video ready to watch' end,
      '"' || new.title || '" - please check it in your Videos.',
      '/app/videos/open?s=' || new.id::text
    );
  end loop;

  return new;
end;
$$;

-- -----------------------------------------------------------------
-- 3. Videos already posted, shared now (no notifications: see 2)
-- -----------------------------------------------------------------

update public.submissions s
   set visibility = 'team_and_client'
  from public.content_videos v
 where v.submission_id = s.id
   and v.posted_at is not null
   and s.current_version >= 1
   and s.visibility is distinct from 'team_and_client';
