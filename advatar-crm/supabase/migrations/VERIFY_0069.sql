-- VERIFY 0069 - run this after 0069_posted_videos_to_client.sql. Every line should say OK.

select '1. every posted video with a cut is on the client''s Videos page' as check,
       case when not exists (
         select 1 from public.content_videos v join public.submissions s on s.id = v.submission_id
          where v.posted_at is not null and s.current_version >= 1 and s.visibility is distinct from 'team_and_client'
       ) then 'OK' else 'PROBLEM - some posted videos are still team-only' end as result
union all
select '2. new videos still notify the client when shared',
       case when exists (select 1 from pg_trigger where tgname = 'submissions_shared_notify' and tgenabled <> 'D') then 'OK' else 'PROBLEM - run: alter table public.submissions enable trigger submissions_shared_notify;' end;
