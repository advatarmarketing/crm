-- VERIFY 0077 - run this after 0077_client_leads.sql. Every line should say OK.

select '1. each site has its own private key' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'ingest_key_hash') then 'OK' else 'PROBLEM - 0077 did not run' end as result
union all
select '2. leads from client sites',
       case when to_regclass('public.client_leads') is not null and to_regclass('public.client_lead_events') is not null then 'OK' else 'PROBLEM - 0077 did not run' end
union all
select '3. a sending limit per site',
       case when to_regclass('public.build_ingest_hits') is not null then 'OK' else 'PROBLEM - 0077 did not run' end
union all
select '4. only the people who manage the client can see its leads',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'client_leads' and policyname = 'client_leads: management reads')
            then 'OK' else 'PROBLEM - 0077 did not run' end;
