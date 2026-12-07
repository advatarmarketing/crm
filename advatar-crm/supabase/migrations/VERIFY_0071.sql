-- VERIFY 0071 - run this after 0071_social_refresh_schedule.sql. Every line should say OK.

select '1. each client can have its own refresh schedule' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'clients' and column_name = 'social_refresh_days') then 'OK' else 'PROBLEM - 0071 did not run' end as result
union all
select '2. the schedule is kept between 1 and 60 days',
       case when exists (select 1 from pg_constraint where conname = 'clients_social_refresh_days_range') then 'OK' else 'PROBLEM - 0071 did not run' end;
