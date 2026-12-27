-- VERIFY 0091 - run this after 0091_sales_training.sql and the training words. Every line should say OK.

select '1. the six training tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.training_items'), to_regclass('public.practice_clients'), to_regclass('public.sales_people'), to_regclass('public.training_progress'), to_regclass('public.script_learned'), to_regclass('public.practice_runs'))) = 6
            then 'OK' else 'PROBLEM - run 0091 again' end as result
union all
select '2. nobody can score or pass themselves',
       case when not has_table_privilege('authenticated', to_regclass('public.practice_runs'), 'insert, update, delete')
             and not has_table_privilege('authenticated', to_regclass('public.sales_people'), 'insert, update, delete')
             and not has_table_privilege('authenticated', to_regclass('public.training_progress'), 'insert, update, delete')
             and not has_function_privilege('authenticated', to_regprocedure('public.practice_finish(uuid, jsonb, text, text, text, text)'), 'execute')
            then 'OK' else 'PROBLEM - run 0091 again' end
union all
select '3. people in training can''t be given real leads',
       case when exists (select 1 from pg_trigger where tgname = 'client_staff_sales_gate' and not tgisinternal and tgenabled <> 'D')
            then 'OK' else 'PROBLEM - run 0091 again' end
union all
select '4. people who aren''t signed in can''t read it',
       case when not has_table_privilege('anon', to_regclass('public.training_items'), 'select') and not has_table_privilege('anon', to_regclass('public.practice_runs'), 'select')
            then 'OK' else 'PROBLEM - run 0091 again' end
union all
select '5. the 14 days are in',
       case when (select count(*) from public.training_items where kind = 'day') >= 14 then 'OK' else 'PROBLEM - run the training words' end
union all
select '6. the 10 points and the practice clients are in',
       case when (select count(*) from public.training_items where kind = 'point') >= 10 and (select count(*) from public.practice_clients) >= 3 then 'OK' else 'PROBLEM - run the training words' end;
