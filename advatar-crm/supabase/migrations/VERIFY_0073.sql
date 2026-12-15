-- VERIFY 0073 - run this after 0073_daily_tasks.sql. Every line should say OK.

select '1. daily task groups' as check,
       case when to_regclass('public.daily_groups') is not null then 'OK' else 'PROBLEM - 0073 did not run' end as result
union all
select '2. daily tasks',
       case when to_regclass('public.daily_tasks') is not null then 'OK' else 'PROBLEM - 0073 did not run' end
union all
select '3. what was done each day',
       case when to_regclass('public.daily_checks') is not null then 'OK' else 'PROBLEM - 0073 did not run' end
union all
select '4. private to each person',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('daily_groups', 'daily_tasks', 'daily_checks') and policyname like '%owner only') = 3
             and coalesce((select bool_and(relrowsecurity) and count(*) = 3 from pg_class where oid in (to_regclass('public.daily_groups'), to_regclass('public.daily_tasks'), to_regclass('public.daily_checks'))), false)
            then 'OK' else 'PROBLEM - run 0073 again' end
union all
select '5. one group in use at a time',
       case when exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'daily_groups_one_active') then 'OK' else 'PROBLEM - run 0073 again' end;
