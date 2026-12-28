-- VERIFY 0095 - run this after 0095_happy_clients.sql and the happy clients words. Every line should say OK.

select '1. the ten tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_opens'), to_regclass('public.client_scores'), to_regclass('public.client_rescues'), to_regclass('public.client_flags'),
              to_regclass('public.client_actions'), to_regclass('public.client_wins'), to_regclass('public.client_reviews'), to_regclass('public.client_stories'), to_regclass('public.month_packs'), to_regclass('public.message_moods'))) = 10
            then 'OK' else 'PROBLEM - run 0095 again' end as result
union all
select '2. signed-out visitors can''t read them',
       case when not has_table_privilege('anon', to_regclass('public.client_scores'), 'select') and not has_table_privilege('anon', to_regclass('public.client_rescues'), 'select')
             and not has_table_privilege('anon', to_regclass('public.client_stories'), 'select')
            then 'OK' else 'PROBLEM - run 0095 again' end
union all
select '3. nobody can change a score or a flag by hand',
       case when not has_table_privilege('authenticated', to_regclass('public.client_scores'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.client_flags'), 'update')
            then 'OK' else 'PROBLEM - run 0095 again' end
union all
select '4. a review can''t be asked for with a gift, or during a rescue plan',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname = 'review_send_guard') = 1 then 'OK' else 'PROBLEM - run 0095 again' end
union all
select '5. the month-end report only counts once a person has checked it',
       case when (select prosrc from pg_proc where proname = 'system_auto') like '%p.auto then p.checked_at%' then 'OK' else 'PROBLEM - run 0095 again' end
union all
select '6. the early warnings are running',
       case when (select prosrc from pg_proc where proname = 'alerts_due') like '%happy_due%' or (select prosrc from pg_proc where proname = 'alerts_tick') like '%happy%' then 'OK' else 'PROBLEM - run 0095 again' end
union all
select '7. the rescue plan and the monthly meeting words are in',
       case when (select count(*) from public.system_checks where key like 'rs-%') >= 7 and (select count(*) from public.sales_script where call = 'monthly' and part_id is null) = 7
            then 'OK' else 'STILL TO DO - run the happy clients words' end
union all
select '8. your Google review link',
       case when nullif(trim((select review_link from public.system_settings limit 1)), '') is not null then 'OK' else 'STILL TO DO - in the CRM: System, Messages, add your Google review link' end;
