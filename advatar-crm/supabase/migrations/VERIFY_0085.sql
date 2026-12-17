-- VERIFY 0085 - run this after 0085_builder_apps.sql. Every line should say OK.

select '1. the Builder is set up (0075, 0078)' as check,
       case when to_regclass('public.build_sites') is not null
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'public_id')
            then 'OK' else 'PROBLEM - run 0075 to 0079 first' end as result
union all
select '2. builds can be "Website + CRM in one app"',
       case when exists (select 1 from pg_constraint where conname = 'build_projects_kind_check'
                          and pg_get_constraintdef(oid) like '%''app''%')
            then 'OK' else 'PROBLEM - run 0085 again' end
union all
select '3. a site can also be the CRM',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'build_sites' and column_name = 'has_crm')
            then 'OK' else 'PROBLEM - run 0085 again' end
union all
select '4. the business numbers table exists',
       case when to_regclass('public.site_metrics') is not null then 'OK' else 'PROBLEM - run 0085 again' end
union all
select '5. business numbers are private (row level security on)',
       case when coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.site_metrics')), false)
            then 'OK' else 'PROBLEM - run 0085 again' end
union all
select '6. only the CEO and their operations managers can read them',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'site_metrics' and policyname = 'site_metrics: management reads')
            then 'OK' else 'PROBLEM - run 0085 again' end
union all
select '7. nobody signed in can write them directly',
       case when to_regclass('public.site_metrics') is not null
             and not has_table_privilege('authenticated', 'public.site_metrics', 'INSERT')
             and not has_table_privilege('anon', 'public.site_metrics', 'SELECT')
            then 'OK' else 'PROBLEM - run 0085 again' end;
