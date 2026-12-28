-- VERIFY 0088 - run this after 0088_the_system.sql and the starting words. Every line should say OK.

select '1. the System''s six tables are there' as check,
       case when (select count(*) from pg_tables where schemaname = 'public' and tablename in ('system_settings', 'system_stages', 'system_steps', 'client_systems', 'client_stage_runs', 'client_steps')) = 6
            then 'OK' else 'PROBLEM - run 0088 again' end as result
union all
select '2. every table is locked to the right people',
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.system_settings'), to_regclass('public.system_stages'), to_regclass('public.system_steps'), to_regclass('public.client_systems'), to_regclass('public.client_stage_runs'), to_regclass('public.client_steps'))) = 6
            then 'OK' else 'PROBLEM - run 0088 again' end
union all
select '3. nobody can tick around the rules',
       case when not has_table_privilege('authenticated', to_regclass('public.client_steps'), 'insert, update, delete') and not has_table_privilege('authenticated', to_regclass('public.client_stage_runs'), 'insert, update, delete')
            then 'OK' else 'PROBLEM - run 0088 again' end
union all
select '4. ticking, skipping and finishing work',
       case when to_regprocedure('public.system_tick(uuid, boolean)') is not null and to_regprocedure('public.system_skip(uuid, text)') is not null and to_regprocedure('public.system_finish(uuid)') is not null
            then 'OK' else 'PROBLEM - run 0088 again' end
union all
select '5. people who aren''t signed in can''t use it',
       case when not has_function_privilege('anon', to_regprocedure('public.system_refresh_all()'), 'execute') and not has_table_privilege('anon', to_regclass('public.system_steps'), 'select')
            then 'OK' else 'PROBLEM - run 0088 again' end
union all
select '6. the old 7-item list has stopped (existing ones are kept)',
       case when not exists (select 1 from pg_trigger where tgname = 'create_onboarding_checklist' and not tgisinternal)
            then 'OK' else 'PROBLEM - run 0088 again' end
union all
select '7. the starting words are in',
       case when (select count(*) from public.system_stages) >= 12 and (select count(*) from public.system_steps) >= 89
            then 'OK' else 'PROBLEM - run PASTE THE WORDS' end;
