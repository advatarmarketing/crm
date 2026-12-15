-- VERIFY 0074 - run this after 0074_task_links_and_pins.sql. Every line should say OK.

select '1. to-dos can link to what they are about' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'link') then 'OK' else 'PROBLEM - 0074 did not run' end as result
union all
select '2. the Replier''s to-do for the CEO opens the message',
       case when coalesce(pg_get_functiondef(to_regprocedure('public.replier_escalate(uuid)')), '') like '%tab=replier&run=%' then 'OK' else 'PROBLEM - run 0074 again' end
union all
select '3. to-do notifications go to the link',
       case when coalesce(pg_get_functiondef(to_regprocedure('public.notify_task_change()')), '') like '%coalesce(new.link%' then 'OK' else 'PROBLEM - run 0074 again' end
union all
select '4. pinning to-dos to your dashboard',
       case when to_regclass('public.task_pins') is not null
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'task_pins' and policyname = 'task_pins: own')
            then 'OK' else 'PROBLEM - 0074 did not run' end;
