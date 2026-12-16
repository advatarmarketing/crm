-- VERIFY 0081 - run this after 0081_client_calendar_hidden.sql. Every line should say OK.

select '1. items taken off a client''s calendar are remembered' as check,
       case when to_regclass('public.client_calendar_hidden') is not null
            then 'OK' else 'PROBLEM - 0081 did not run' end as result
union all
select '2. it''s private (row level security on)',
       case when to_regclass('public.client_calendar_hidden') is null then 'PROBLEM - 0081 did not run'
            when (select relrowsecurity from pg_class where oid = to_regclass('public.client_calendar_hidden'))
            then 'OK' else 'PROBLEM - run 0081 again' end
union all
select '3. a client''s own calendar leaves those items out',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'client_calendar_hidden' and policyname = 'client_calendar_hidden: client reads own')
            and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'client_calendar_hidden' and policyname = 'client_calendar_hidden: team reads')
            then 'OK' else 'PROBLEM - run 0081 again' end
union all
select '4. only the CEO and that client''s operations manager can remove or put back',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'client_calendar_hidden' and policyname like 'client_calendar_hidden: management%') = 2
            then 'OK' else 'PROBLEM - run 0081 again' end;
