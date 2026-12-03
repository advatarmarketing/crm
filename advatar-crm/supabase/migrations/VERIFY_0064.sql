-- VERIFY 0064 - run this after 0064_report_sending.sql. Every line should say OK.

select '1. reports remember when they were sent' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'performance_reports' and column_name = 'sent_at')
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'performance_reports' and column_name = 'edited_at')
            then 'OK' else 'PROBLEM - 0064 did not run' end as result
union all
select '2. a client can read a report only once it is sent to them',
       case when exists (select 1 from pg_policies where tablename = 'performance_reports' and policyname = 'performance_reports: client reads sent' and qual like '%sent_at IS NOT NULL%')
            then 'OK' else 'PROBLEM - the client rule is missing' end;
