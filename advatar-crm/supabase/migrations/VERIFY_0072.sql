-- VERIFY 0072 - run this after 0072_replier_new_messages.sql. The line should say OK.

select '1. the replier can save new messages written from scratch' as check,
       case when exists (select 1 from pg_constraint where conname = 'replier_runs_mode_check') then 'OK' else 'PROBLEM - 0072 did not run' end as result;
