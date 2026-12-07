-- VERIFY 0068 - run this after 0068_video_captions.sql. Every line should say OK.

select '1. each video can have a caption' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'content_videos' and column_name = 'caption') then 'OK' else 'PROBLEM - 0068 did not run' end as result
union all
select '2. captions are kept to 2,200 characters',
       case when exists (select 1 from pg_constraint where conname = 'content_videos_caption_length') then 'OK' else 'PROBLEM - 0068 did not run' end;
