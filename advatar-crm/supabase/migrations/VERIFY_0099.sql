-- VERIFY 0099 - run this after 0099_locks.sql. Every line should say OK.

select '1. nobody can change people through the team list' as check,
       case when has_table_privilege('authenticated', 'public.team_directory', 'select') and not has_table_privilege('authenticated', 'public.team_directory', 'update') and not has_table_privilege('authenticated', 'public.team_directory', 'delete')
             and not has_table_privilege('authenticated', 'public.team_directory', 'insert') and not has_table_privilege('anon', 'public.team_directory', 'select')
            then 'OK' else 'PROBLEM - run 0099 again' end as result
union all
select '2. only the CEO changes what a login can do, and nobody writes "paid", "approved" or messages for somebody else',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname in ('profiles_guard', 'proposals_truth_guard', 'submissions_truth_guard', 'messages_sender_guard')) = 4 then 'OK' else 'PROBLEM - run 0099 again' end
union all
select '3. clients see only their own to-dos',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks: client read own' and qual like '%assigned_to IS NULL%') = 1 then 'OK' else 'PROBLEM - run 0099 again' end
union all
select '4. nobody can send alerts by hand, and visitors can''t run our functions',
       case when not has_function_privilege('authenticated', 'public.notify_user(uuid, text, text, text, text, boolean)', 'execute') and not has_function_privilege('anon', 'public.notify_user(uuid, text, text, text, text, boolean)', 'execute')
             and not has_function_privilege('anon', 'public.record_cash_payment(uuid, numeric, text)', 'execute')
            then 'OK' else 'PROBLEM - run 0099 again' end;
