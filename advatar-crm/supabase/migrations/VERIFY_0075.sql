-- VERIFY 0075 - run this after 0075_builder.sql. Every line should say OK.

select '1. the template gallery' as check,
       case when to_regclass('public.build_templates') is not null then 'OK' else 'PROBLEM - 0075 did not run' end as result
union all
select '2. the starting templates are in the gallery',
       case when to_regclass('public.build_templates') is null then 'PROBLEM - 0075 did not run'
            when (select count(*) from public.build_templates where active) >= 10 then 'OK'
            else 'PROBLEM - run 0075 again' end
union all
select '3. builds (website/CRM projects)',
       case when to_regclass('public.build_projects') is not null then 'OK' else 'PROBLEM - 0075 did not run' end
union all
select '4. only the CEO can see the builder',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'build_projects' and policyname = 'build_projects: ceo')
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'build_templates' and policyname = 'build_templates: ceo')
            then 'OK' else 'PROBLEM - 0075 did not run' end
union all
select '5. only templates that allow client work can be added',
       case when exists (select 1 from pg_constraint where conrelid = to_regclass('public.build_templates') and pg_get_constraintdef(oid) like '%MIT%')
            then 'OK' else 'PROBLEM - 0075 did not run' end;
