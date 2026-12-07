-- 0068 - A caption on each video
--
-- The caption that goes out with the video (Instagram, TikTok and so on),
-- written by the team or picked from the AI's three suggestions and then
-- edited. Up to 2,200 characters, Instagram's limit.
--
-- The rules already on content_videos decide who can read and change it:
-- the CEO, operations and the staff on the client change it; the
-- videographers on the client and the client themselves can read it.
--
-- Safe to run twice. Needs 0042.

alter table public.content_videos add column if not exists caption text;
alter table public.content_videos add column if not exists caption_updated_at timestamptz;

alter table public.content_videos drop constraint if exists content_videos_caption_length;
alter table public.content_videos add constraint content_videos_caption_length check (caption is null or char_length(caption) <= 2200);
