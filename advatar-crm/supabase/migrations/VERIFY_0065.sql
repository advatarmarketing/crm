-- VERIFY 0065 - run this after 0065_open_video_and_team_feedback.sql. Every line should say OK.

select '1. a new upload opens the video' as check,
       case when pg_get_functiondef('public.notify_new_version()'::regprocedure) like '%/app/videos/open?s=%' then 'OK' else 'PROBLEM - 0065 did not run' end as result
union all
select '2. feedback reaches whoever made the video, and opens it',
       case when pg_get_functiondef('public.notify_feedback()'::regprocedure) like '%submission_versions%'
             and pg_get_functiondef('public.notify_feedback()'::regprocedure) like '%/app/videos/open?s=%' then 'OK' else 'PROBLEM - 0065 did not run' end
union all
select '3. a corrected link and the client''s verdict open the video',
       case when pg_get_functiondef('public.fix_video_link(uuid, text)'::regprocedure) like '%/app/videos/open?s=%'
             and pg_get_functiondef('public.client_decide_submission(uuid, text, text)'::regprocedure) like '%/app/videos/open?s=%' then 'OK' else 'PROBLEM - 0065 did not run' end
union all
select '4. the videographer can answer the team',
       case when exists (select 1 from pg_policies where tablename = 'submission_feedback' and policyname = 'submission_feedback: videographer answers the team') then 'OK' else 'PROBLEM - 0065 did not run' end
union all
select '5. an answer is not turned into a change to make',
       case when (select pg_get_functiondef(tgfoid) from pg_trigger where tgname = 'submission_feedback_checklist') like '%role = ''videographer''%' then 'OK' else 'PROBLEM - 0065 did not run' end;
