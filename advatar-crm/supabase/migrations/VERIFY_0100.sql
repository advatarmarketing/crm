-- Read-only. Every line should say OK.
select 'One alert when a client asks for changes' as check,
       case when prosrc like '%client_decided_at = now()%' then 'OK' else 'PROBLEM: run 0100' end as result
  from pg_proc where oid = 'public.notify_feedback()'::regprocedure
union all
select 'Staff can read a client''s history and add to it, not change it',
       case when (select string_agg(cmd, ',' order by cmd) from pg_policies where schemaname = 'public' and tablename = 'client_activity' and policyname like 'client_activity: staff%') = 'INSERT,SELECT'
            then 'OK' else 'PROBLEM: run 0100' end
union all
select 'No older update has been run again on top of a newer one',
       case when (select replace(string_agg(proname || ':' || left(md5(prosrc), 8), ',' order by proname), 'system_auto:578f1986', 'system_auto:bb814397') from pg_proc
                   where pronamespace = 'public'::regnamespace and proname in ('system_auto', 'system_due', 'system_sync', 'system_tick', 'sales_call_start', 'alerts_due', 'alerts_tick'))
               = 'alerts_due:78db0052,alerts_tick:44adabc3,sales_call_start:ea4f5d39,system_auto:bb814397,system_due:3d38c2a4,system_sync:2f710f46,system_tick:b12a4ed5'
            then 'OK' else 'TO DO - run every update again, in order, from the top of the page to the bottom' end;
