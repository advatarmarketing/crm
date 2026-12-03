-- 0063 - Choosing the day a video was posted
--
-- Ticking a video as posted stamped it with the moment of the tick.
-- Going back over older posts, that day is wrong: the video went out
-- days or weeks before. The team can already set the day (they can
-- change the whole video); this lets the videographer on the client
-- do the same, and nothing else, through one function.
--
-- The day is kept at midday UTC, so it reads as the same date in the
-- UK whatever the time of year.
--
-- Safe to run twice. Needs 0061.

create or replace function public.set_video_posted_on(target_video uuid, posted_on date)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
  stamp timestamptz;
begin
  if auth.uid() is null or public.current_role() <> 'videographer' then
    raise exception 'Only a videographer sets the posted day this way.' using errcode = '42501';
  end if;
  if posted_on is null or posted_on > (now() at time zone 'Europe/London')::date then
    raise exception 'Pick a day that isn''t in the future.' using errcode = '22023';
  end if;
  select client_id into cid from public.content_videos where id = target_video;
  if cid is null or not public.is_assigned_staff(cid) then
    raise exception 'You can''t change that video.' using errcode = '42501';
  end if;
  update public.content_videos
     set posted_at = (posted_on::timestamp + interval '12 hours') at time zone 'UTC',
         updated_by = auth.uid()
   where id = target_video
  returning posted_at into stamp;
  return stamp;
end;
$$;

revoke all on function public.set_video_posted_on(uuid, date) from public;
revoke all on function public.set_video_posted_on(uuid, date) from anon;
grant execute on function public.set_video_posted_on(uuid, date) to authenticated;
