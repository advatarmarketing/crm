-- VERIFY 0097 - run this after 0097_the_business.sql and the Business words. Every line should say OK.

select '1. the twelve tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.business_words'), to_regclass('public.business_true'), to_regclass('public.business_costs'), to_regclass('public.business_spend'), to_regclass('public.business_plans'), to_regclass('public.business_plan_checks'),
              to_regclass('public.ceo_time'), to_regclass('public.call_shows'), to_regclass('public.work_hours'), to_regclass('public.decisions'), to_regclass('public.hires'), to_regclass('public.hire_people'))) = 12
            then 'OK' else 'PROBLEM - run 0097 again' end as result
union all
select '2. signed-out visitors can''t read them',
       case when not has_table_privilege('anon', to_regclass('public.business_costs'), 'select') and not has_table_privilege('anon', to_regclass('public.decisions'), 'select')
             and not has_table_privilege('anon', to_regclass('public.hire_people'), 'select')
            then 'OK' else 'PROBLEM - run 0097 again' end
union all
select '3. only the CEO reads the costs, the plan and the people who apply',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('business_words', 'business_true', 'business_costs', 'business_spend', 'business_plans', 'business_plan_checks', 'ceo_time', 'call_shows', 'hires', 'hire_people') and qual = 'is_ceo_role()') = 10
             and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('business_words', 'business_true', 'business_costs', 'business_spend', 'business_plans', 'business_plan_checks', 'ceo_time', 'call_shows', 'hires', 'hire_people')) = 10
            then 'OK' else 'PROBLEM - run 0097 again' end
union all
select '4. nobody can write an answer or hours by hand',
       case when not has_table_privilege('authenticated', to_regclass('public.decisions'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.decisions'), 'update')
             and not has_table_privilege('authenticated', to_regclass('public.work_hours'), 'insert')
            then 'OK' else 'PROBLEM - run 0097 again' end
union all
select '5. only the CEO ends a client or moves someone up a level',
       case when (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal and p.proname in ('system_end_guard', 'journey_up_guard')) = 2 then 'OK' else 'PROBLEM - run 0097 again' end
union all
select '6. the sizes, the 8 fixes and the hiring steps are in',
       case when (select count(*) from public.business_words where kind = 'size') >= 4 and (select count(*) from public.business_words where kind = 'fix') = 8 and (select count(*) from public.business_words) >= 19
            then 'OK' else 'STILL TO DO - run the Business words' end;
