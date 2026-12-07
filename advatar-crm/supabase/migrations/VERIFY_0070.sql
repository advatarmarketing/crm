-- VERIFY 0070 - run this after 0070_replier_for_operations.sql. The line should say OK.

select '1. operations managers always have the Professional Replier' as check,
       case when pg_get_functiondef('public.can_use_replier()'::regprocedure) like '%operations_manager%' then 'OK' else 'PROBLEM - 0070 did not run' end as result;
