-- VERIFY 0082 - run this after 0082_seo.sql. Every line should say OK.

select '1. Google search numbers can be kept' as check,
       case when to_regclass('public.search_daily') is not null
            then 'OK' else 'PROBLEM - 0082 did not run' end as result
union all
select '2. SEO audits and scores can be kept',
       case when to_regclass('public.seo_audits') is not null
            then 'OK' else 'PROBLEM - 0082 did not run' end
union all
select '3. each site remembers its Google connection, health and next audit',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'build_sites'
                  and column_name in ('gsc_property', 'gsc_status', 'gsc_backfilled_at', 'gsc_extra', 'seo_next_at', 'seo_ai', 'health', 'health_checked_at', 'seo_alerts')) = 9
            then 'OK' else 'PROBLEM - run 0082 again' end
union all
select '4. both are private (row level security on)',
       case when to_regclass('public.search_daily') is null or to_regclass('public.seo_audits') is null then 'PROBLEM - 0082 did not run'
            when (select bool_and(relrowsecurity) from pg_class where oid in (to_regclass('public.search_daily'), to_regclass('public.seo_audits')))
            then 'OK' else 'PROBLEM - run 0082 again' end
union all
select '5. only the CEO and that client''s operations manager can read them',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'search_daily' and policyname = 'search_daily: management reads')
            and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'seo_audits' and policyname = 'seo_audits: management reads')
            and not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('search_daily', 'seo_audits') and cmd <> 'SELECT')
            then 'OK' else 'PROBLEM - run 0082 again' end
union all
select '6. the top search terms can be added up',
       case when to_regprocedure('public.search_top(uuid, text, date, date, integer)') is not null
            then 'OK' else 'PROBLEM - run 0082 again' end
union all
select '7. operations managers on the client can read them too',
       case when to_regprocedure('public.can_manage_site(uuid)') is not null
            and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'seo_audits' and qual like '%can_manage_site%')
            then 'OK' else 'PROBLEM - run 0082 again' end;
