-- VERIFY 0066 - run this after 0066_video_thumbnails.sql. Every line should say OK.

select '1. each video has a place for its thumbnail' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'content_videos' and column_name = 'thumbnail_path')
            then 'OK' else 'PROBLEM - 0066 did not run' end as result
union all
select '2. the private folder for thumbnails is there',
       case when exists (select 1 from storage.buckets where id = 'video-thumbnails' and not public) then 'OK' else 'PROBLEM - the video-thumbnails bucket is missing' end
union all
select '3. the team uploads, the client only reads',
       case when exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'video-thumbnails: team on the client')
             and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'video-thumbnails: client reads own' and cmd = 'SELECT')
            then 'OK' else 'PROBLEM - the storage rules are missing' end
union all
select '4. the team and videographer can set the thumbnail',
       case when to_regprocedure('public.set_video_thumbnail(uuid, text, text)') is not null then 'OK' else 'PROBLEM - 0066 did not run' end;
