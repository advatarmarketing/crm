-- VERIFY 0083 - run this after 0083_client_video_view.sql. Every line should say OK.

select '1. posting a video shares it with the client' as check,
       case when exists (select 1 from pg_trigger where tgname = 'content_videos_share_posted' and tgrelid = to_regclass('public.content_videos') and not tgisinternal)
            then 'OK' else 'PROBLEM - run 0083 again' end as result
union all
select '2. every posted video with a cut can be watched by the client',
       case when to_regclass('public.content_videos') is null or to_regclass('public.submissions') is null then 'PROBLEM - run 0042 first'
            when (xpath('/row/n/text()', query_to_xml(
                   'select count(*) as n from public.content_videos v join public.submissions s on s.id = v.submission_id
                     where v.posted_at is not null and s.current_version >= 1 and s.visibility is distinct from ''team_and_client''',
                   false, true, '')))[1]::text = '0'
            then 'OK' else 'PROBLEM - run 0083 again' end
union all
select '3. no "please check it" notification for a video that''s already posted',
       case when coalesce(position('posted_at is not null' in pg_get_functiondef(to_regprocedure('public.notify_submission_shared()'))), 0) > 0
            then 'OK' else 'PROBLEM - run 0083 again' end
union all
select '4. "new video ready" opens that video',
       case when coalesce(position('/app/videos/open?s=' in pg_get_functiondef(to_regprocedure('public.notify_submission_shared()'))), 0) > 0
            then 'OK' else 'PROBLEM - run 0083 again' end
union all
select '5. staff and videographers can still tick a video as posted',
       case when coalesce(position('posted_at is not null' in pg_get_functiondef(to_regprocedure('public.submissions_approve_before_client()'))), 0) > 0
            then 'OK' else 'PROBLEM - run 0083 again' end
union all
select '6. only the database itself can run the sharing step',
       case when to_regprocedure('public.share_posted_video()') is null then 'PROBLEM - 0083 did not run'
            when not has_function_privilege('authenticated', 'public.share_posted_video()', 'execute')
             and not has_function_privilege('anon', 'public.share_posted_video()', 'execute')
            then 'OK' else 'PROBLEM - run 0083 again' end;
