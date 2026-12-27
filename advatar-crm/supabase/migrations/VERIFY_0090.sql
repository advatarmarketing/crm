-- VERIFY 0090 - run this after 0090_sales.sql and the sales words. Every line should say OK.

select '1. the four sales tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.sales_script'), to_regclass('public.sales_calls'), to_regclass('public.proposal_sources'), to_regclass('public.call_reviews'))) = 4
            then 'OK' else 'PROBLEM - run 0090 again' end as result
union all
select '2. no proposal goes out without your approval',
       case when exists (select 1 from pg_trigger where tgname = 'proposals_approval' and not tgisinternal and tgenabled <> 'D')
            then 'OK' else 'PROBLEM - run 0090 again' end
union all
select '3. nobody can fake a call or a review',
       case when not has_table_privilege('authenticated', to_regclass('public.sales_calls'), 'insert, update, delete')
             and not has_table_privilege('authenticated', to_regclass('public.call_reviews'), 'insert, update, delete')
            then 'OK' else 'PROBLEM - run 0090 again' end
union all
select '4. people who aren''t signed in can''t read it',
       case when not has_table_privilege('anon', to_regclass('public.sales_script'), 'select')
             and not has_table_privilege('anon', to_regclass('public.sales_calls'), 'select')
             and not has_table_privilege('anon', to_regclass('public.proposal_sources'), 'select')
             and not has_table_privilege('anon', to_regclass('public.call_reviews'), 'select')
            then 'OK' else 'PROBLEM - run 0090 again' end
union all
select '5. the call scripts are in',
       case when (select count(*) from public.sales_script) >= 40 then 'OK' else 'PROBLEM - run the sales words' end
union all
select '6. the steps open the scripts',
       case when (select count(*) from public.system_steps where link like '/app/clients/{id}/call%') >= 2 then 'OK' else 'PROBLEM - run the step words from Prompt 1, then the sales words again' end;
