-- VERIFY 0076 - run this after 0076_builder_build.sql. Every line should say OK.

select '1. builds can be previewed before going live' as check,
       case when exists (select 1 from pg_constraint where conname = 'build_projects_status_check' and pg_get_constraintdef(oid) like '%preview%') then 'OK' else 'PROBLEM - 0076 did not run' end as result
union all
select '2. templates say whether they need a database',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_templates' and column_name = 'needs_database') then 'OK' else 'PROBLEM - 0076 did not run' end
union all
select '3. each part of a build (code store, hosting, database)',
       case when to_regclass('public.build_sites') is not null then 'OK' else 'PROBLEM - 0076 did not run' end
union all
select '4. build progress',
       case when to_regclass('public.build_jobs') is not null and to_regclass('public.build_events') is not null then 'OK' else 'PROBLEM - 0076 did not run' end
union all
select '5. the AI builder''s setup',
       case when to_regclass('public.builder_settings') is null then 'PROBLEM - 0076 did not run'
            when exists (select 1 from public.builder_settings where id) then 'OK'
            else 'PROBLEM - run 0076 again' end
union all
select '6. only the CEO can see any of it',
       case when (select count(*) from pg_policies where schemaname = 'public'
                  and policyname in ('build_sites: ceo', 'build_jobs: ceo', 'build_events: ceo', 'builder_settings: ceo')) = 4
            then 'OK' else 'PROBLEM - 0076 did not run' end;
