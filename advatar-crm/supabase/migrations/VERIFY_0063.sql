-- VERIFY 0063 - run this after 0063_posted_date.sql. Every line should say OK.

select '1. videographers can set the day a video was posted' as check,
       case when to_regprocedure('public.set_video_posted_on(uuid, date)') is not null then 'OK' else 'PROBLEM - 0063 did not run' end as result
union all
select '2. only signed-in people can use it',
       case when to_regprocedure('public.set_video_posted_on(uuid, date)') is not null
             and not has_function_privilege('anon', 'public.set_video_posted_on(uuid, date)', 'execute')
             and has_function_privilege('authenticated', 'public.set_video_posted_on(uuid, date)', 'execute')
            then 'OK' else 'PROBLEM - check the grants, or 0063 did not run' end;
