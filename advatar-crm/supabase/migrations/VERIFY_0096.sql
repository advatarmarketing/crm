-- VERIFY 0096 - run this after 0096_extra_services.sql and the extra services words. Every line should say OK.

select '1. the ten tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.client_sales'), to_regclass('public.client_sales_terms'), to_regclass('public.client_offers'), to_regclass('public.client_scripts'),
              to_regclass('public.client_sales_people'), to_regclass('public.client_sales_recordings'), to_regclass('public.client_lead_work'), to_regclass('public.client_lead_tries'), to_regclass('public.client_lead_owed'), to_regclass('public.client_sales_updates'))) = 10
            then 'OK' else 'PROBLEM - run 0096 again' end as result
union all
select '2. signed-out visitors can''t read them',
       case when not has_table_privilege('anon', to_regclass('public.client_offers'), 'select') and not has_table_privilege('anon', to_regclass('public.client_lead_tries'), 'select')
             and not has_table_privilege('anon', to_regclass('public.client_sales_terms'), 'select')
            then 'OK' else 'PROBLEM - run 0096 again' end
union all
select '3. only the CEO reads what a client agreed to pay us',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('client_sales_terms', 'client_lead_owed') and qual like '%is_ceo_role%') = 2
             and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('client_sales_terms', 'client_lead_owed')) = 2
            then 'OK' else 'PROBLEM - run 0096 again' end
union all
select '4. nobody can change a lead''s history or what we''re owed by hand',
       case when not has_table_privilege('authenticated', to_regclass('public.client_lead_tries'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.client_lead_owed'), 'update')
            then 'OK' else 'PROBLEM - run 0096 again' end
union all
select '5. the sales service can''t be switched on without the CEO''s yes',
       case when exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal and p.proname = 'sales_switch_guard') then 'OK' else 'PROBLEM - run 0096 again' end
union all
select '6. reminders for new leads and follow-ups are running',
       case when (select prosrc from pg_proc where proname = 'alerts_tick') like '%leads_due%' then 'OK' else 'PROBLEM - run 0096 again' end
union all
select '7. the set-up steps and the starting script are in',
       case when (select count(*) from public.system_steps where stage_id in (13, 14)) >= 20 and (select count(*) from public.client_scripts where client_id is null) >= 12
            then 'OK' else 'STILL TO DO - run the extra services words' end;
