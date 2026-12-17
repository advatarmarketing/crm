-- VERIFY 0086 - run this after 0086_task_order.sql. Every line should say OK.

select '1. to-dos can be put in order' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'position')
            then 'OK' else 'PROBLEM - run 0086 again' end as result
union all
select '2. dragging can save a new order',
       case when to_regprocedure('public.reorder_tasks(uuid[])') is not null then 'OK' else 'PROBLEM - run 0086 again' end
union all
select '3. it runs as the person dragging (their permissions apply)',
       case when exists (select 1 from pg_proc where oid = to_regprocedure('public.reorder_tasks(uuid[])') and not prosecdef)
            then 'OK' else 'PROBLEM - run 0086 again' end
union all
select '4. signed-in people can use it; logged-out visitors cannot',
       case when to_regprocedure('public.reorder_tasks(uuid[])') is not null
             and has_function_privilege('authenticated', 'public.reorder_tasks(uuid[])', 'EXECUTE')
             and not has_function_privilege('anon', 'public.reorder_tasks(uuid[])', 'EXECUTE')
            then 'OK' else 'PROBLEM - run 0086 again' end;
