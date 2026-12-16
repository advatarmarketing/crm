-- VERIFY 0080 - run this after 0080_client_service.sql. Every line should say OK.

select '1. "Your service" can be saved for each client' as check,
       case when to_regclass('public.client_service') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_service' and column_name = 'shown')
            then 'OK' else 'PROBLEM - 0080 did not run' end as result
union all
select '2. it''s private (row level security on)',
       case when to_regclass('public.client_service') is null then 'PROBLEM - 0080 did not run'
            when (select relrowsecurity from pg_class where oid = to_regclass('public.client_service'))
            then 'OK' else 'PROBLEM - run 0080 again' end
union all
select '3. clients read only their own, and only when it''s switched on',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'client_service' and policyname = 'client_service: client reads own')
            and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'client_service' and policyname = 'client_service: team reads')
            then 'OK' else 'PROBLEM - run 0080 again' end
union all
select '4. only the CEO and that client''s operations manager can set it up',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'client_service' and policyname like 'client_service: management%') = 3
            then 'OK' else 'PROBLEM - run 0080 again' end
union all
select '5. it records who changed it and when',
       case when exists (select 1 from pg_trigger where tgname = 'client_service_touch' and not tgisinternal)
            then 'OK' else 'PROBLEM - run 0080 again' end;
