-- VERIFY 0092 - run this after 0092_phone_alerts.sql. Every line should say OK.
-- Lines 5 and 6 say what to click if Supabase hasn't switched its two parts on.

select '1. the three tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.push_keys'), to_regclass('public.push_devices'), to_regclass('public.alert_settings'))) = 3
            then 'OK' else 'PROBLEM - run 0092 again' end as result
union all
select '2. nobody can read the keys or a phone''s address',
       case when not has_table_privilege('authenticated', to_regclass('public.push_keys'), 'select') and not has_table_privilege('anon', to_regclass('public.push_keys'), 'select')
             and not has_column_privilege('authenticated', to_regclass('public.push_devices'), 'endpoint', 'select')
            then 'OK' else 'PROBLEM - run 0092 again' end
union all
select '3. people can only mark their notifications as read',
       case when not has_table_privilege('authenticated', to_regclass('public.notifications'), 'insert') and not has_column_privilege('authenticated', to_regclass('public.notifications'), 'title', 'update')
             and has_column_privilege('authenticated', to_regclass('public.notifications'), 'read', 'update')
            then 'OK' else 'PROBLEM - run 0092 again' end
union all
select '4. the new alerts are connected',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname in ('notifications_added', 'messages_alert', 'zz_video_live_alert', 'report_ready_alert', 'video_approved_alert', 'journey_signed_alert', 'journey_level_alert')) = 7
            then 'OK' else 'PROBLEM - run 0092 again' end
union all
select '5. straight away (pg_net)',
       case when to_regnamespace('net') is not null then 'OK' else 'CLICK: Database, Extensions, find pg_net, switch it on. That''s all' end
union all
select '6. the 5 minute timer (pg_cron)',
       case when to_regclass('cron.job') is null then 'CLICK: Database, Extensions, find pg_cron, switch it on. Then run TIMER_0092'
            when query_to_xml('select 1 from cron.job where jobname = ''advatar-alerts''', false, true, '')::text = '' then 'TO DO - run TIMER_0092'
            else 'OK' end;
