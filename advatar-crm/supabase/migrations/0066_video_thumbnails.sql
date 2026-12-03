-- 0066 - A thumbnail on each video
--
-- Each video on the schedule can have its thumbnail: an image uploaded
-- on the video's page, which anyone who can see it can download.
--
--   * The CEO, operations, staff and the videographer on the client
--     upload, replace and remove it.
--   * The client sees it and downloads it on their Videos page, once
--     the video itself has been shown to them.
--
-- The image is kept in the private `video-thumbnails` bucket at
-- <client id>/<video id>/<file>, the same "first folder is the client"
-- shape as the other buckets (storage_path_client_id, 0016).
--
-- Safe to run twice. Needs 0042.

alter table public.content_videos
  add column if not exists thumbnail_path text check (thumbnail_path is null or char_length(thumbnail_path) <= 500),
  add column if not exists thumbnail_name text check (thumbnail_name is null or char_length(thumbnail_name) <= 200);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'video-thumbnails', 'video-thumbnails', false, 15728640,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types,
      public = false;

-- The team and the videographer on the client: everything.
drop policy if exists "video-thumbnails: team on the client" on storage.objects;
create policy "video-thumbnails: team on the client"
  on storage.objects for all
  using (
    bucket_id = 'video-thumbnails'
    and public.can_see_client(public.storage_path_client_id(name))
  )
  with check (
    bucket_id = 'video-thumbnails'
    and public.can_see_client(public.storage_path_client_id(name))
  );

-- The client: read their own, nothing else.
drop policy if exists "video-thumbnails: client reads own" on storage.objects;
create policy "video-thumbnails: client reads own"
  on storage.objects for select
  using (
    bucket_id = 'video-thumbnails'
    and public.current_role() = 'client'
    and public.storage_path_client_id(name) = public.current_client_id()
  );

-- Saving which image is the video's thumbnail. One function for
-- everyone allowed, because a videographer can't change the video
-- otherwise (0042). A null path removes it.
create or replace function public.set_video_thumbnail(target_video uuid, path text, file_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
begin
  if auth.uid() is null or public.current_role() not in ('ceo', 'operations_manager', 'staff', 'videographer') then
    raise exception 'Only the team can change a thumbnail.' using errcode = '42501';
  end if;
  select client_id into cid from public.content_videos where id = target_video;
  if cid is null or not public.can_see_client(cid) then
    raise exception 'You can''t change that video.' using errcode = '42501';
  end if;
  if path is not null and path not like cid::text || '/' || target_video::text || '/%' then
    raise exception 'That image isn''t stored with this video.' using errcode = '22023';
  end if;
  update public.content_videos
     set thumbnail_path = path,
         thumbnail_name = case when path is null then null else left(coalesce(nullif(btrim(file_name), ''), 'thumbnail'), 200) end,
         updated_by = auth.uid()
   where id = target_video;
end;
$$;

revoke all on function public.set_video_thumbnail(uuid, text, text) from public;
revoke all on function public.set_video_thumbnail(uuid, text, text) from anon;
grant execute on function public.set_video_thumbnail(uuid, text, text) to authenticated;
