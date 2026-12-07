-- 0069 - Videos that have been posted show on the client's Videos page
--
-- A video only reached the client's Videos page once someone pressed
-- "Approve and send to the client" (0060). Videos that were posted
-- without that press stayed team-only, so a client could see ten
-- posted videos in their content plan and none on their Videos page.
--
-- From now on the app shares a video with the client the moment it is
-- marked posted (it's public on their social media anyway). This puts
-- the ones already posted on their Videos page too.
--
-- Done quietly: the "New video ready to watch" notification is paused
-- for this one update, so a client isn't sent one for every video that
-- went out weeks ago. It's switched back on straight after, in the same
-- run, and if anything fails nothing changes at all.
--
-- Safe to run twice. Needs 0028 and 0042.

alter table public.submissions disable trigger submissions_shared_notify;

update public.submissions s
   set visibility = 'team_and_client'
  from public.content_videos v
 where v.submission_id = s.id
   and v.posted_at is not null
   and s.current_version >= 1
   and s.visibility is distinct from 'team_and_client';

alter table public.submissions enable trigger submissions_shared_notify;
