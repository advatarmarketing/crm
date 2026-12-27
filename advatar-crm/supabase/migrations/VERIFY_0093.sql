-- VERIFY 0093 - run this after 0093_welcome_to_posting.sql and the welcome words. Every line should say OK.

select '1. the eight tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.system_checks'), to_regclass('public.check_ticks'), to_regclass('public.client_needs'), to_regclass('public.camera_people'),
              to_regclass('public.shoot_packs'), to_regclass('public.video_packs'), to_regclass('public.second_looks'), to_regclass('public.live_moments'))) = 8
            then 'OK' else 'PROBLEM - run 0093 again' end as result
union all
select '2. signed-out visitors can''t read them',
       case when not has_table_privilege('anon', to_regclass('public.client_needs'), 'select') and not has_table_privilege('anon', to_regclass('public.live_moments'), 'select')
            then 'OK' else 'PROBLEM - run 0093 again' end
union all
select '3. a client can''t change what was saved, only through their page',
       case when not has_table_privilege('authenticated', to_regclass('public.client_needs'), 'update') and not has_table_privilege('authenticated', to_regclass('public.live_moments'), 'update')
             and not has_table_privilege('authenticated', to_regclass('public.second_looks'), 'insert')
            then 'OK' else 'PROBLEM - run 0093 again' end
union all
select '4. nothing reaches a client without a second look',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname in ('submissions_then_second_look', 'submission_versions_need_second_look')) = 2
            then 'OK' else 'PROBLEM - run 0093 again' end
union all
select '5. steps tick themselves',
       case when exists (select 1 from pg_trigger where tgname = 'client_steps_then_welcome') then 'OK' else 'PROBLEM - run 0093 again' end
union all
select '6. the words are loaded (checklists and kick-off call)',
       case when (select count(*) from public.system_checks) >= 40 and (select count(*) from public.sales_script where call = 'kickoff') >= 15
            then 'OK' else 'STILL TO DO - run the welcome words' end;
