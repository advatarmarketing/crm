-- VERIFY 0079 - run this after 0079_site_analytics.sql. Every line should say OK.

select '1. leads keep the CRM''s own stage and extra fields' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_leads' and column_name = 'stage')
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_leads' and column_name = 'extra')
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'lead_link')
            then 'OK' else 'PROBLEM - 0079 did not run' end as result
union all
select '2. visitor events and daily totals are stored',
       case when to_regclass('public.site_events') is not null and to_regclass('public.site_daily') is not null
            and to_regclass('public.site_rate') is not null and to_regclass('public.tracker_salts') is not null
            then 'OK' else 'PROBLEM - 0079 did not run' end
union all
select '3. only the server can see raw visitor events',
       case when to_regclass('public.site_events') is null or to_regclass('public.tracker_salts') is null then 'PROBLEM - 0079 did not run'
            when (select relrowsecurity from pg_class where oid = to_regclass('public.site_events'))
            and not has_table_privilege('authenticated', 'public.site_events', 'select')
            and not has_table_privilege('anon', 'public.tracker_salts', 'select')
            then 'OK' else 'PROBLEM - run 0079 again' end
union all
select '4. the CEO and operations can read the daily totals (no one else)',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'site_daily' and policyname = 'site_daily: management reads')
            then 'OK' else 'PROBLEM - run 0079 again' end
union all
select '5. the tracker and daily totals functions exist (server only)',
       case when to_regprocedure('public.site_upkeep()') is null then 'PROBLEM - 0079 did not run'
            when to_regprocedure('public.track_hits(text, text, boolean, jsonb)') is not null
            and to_regprocedure('public.site_rollup(uuid, date)') is not null
            and to_regprocedure('public.site_refresh(uuid, date, date)') is not null
            and to_regprocedure('public.site_upkeep()') is not null
            and not has_function_privilege('authenticated', 'public.site_upkeep()', 'execute')
            then 'OK' else 'PROBLEM - run 0079 again' end
union all
select '6. the client''s portal card can show visitors and leads this month',
       case when exists (select 1 from information_schema.routines r join information_schema.parameters p on p.specific_name = r.specific_name
                         where r.routine_schema = 'public' and r.routine_name = 'portal_sites' and p.parameter_name = 'visitors_month')
            then 'OK' else 'PROBLEM - run 0079 again' end;
