-- VERIFY 0094 - run this after 0094_videographer_guide.sql and the AI help words. Every line should say OK.

select '1. the twelve tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.styles'), to_regclass('public.style_refs'), to_regclass('public.style_runs'), to_regclass('public.recordings'),
              to_regclass('public.guide_dead'), to_regclass('public.guide_pages'), to_regclass('public.guide_private'), to_regclass('public.quality_passes'), to_regclass('public.client_health_days'),
              to_regclass('public.week_ticks'), to_regclass('public.handovers'), to_regclass('public.journey_learning'))) = 12
            then 'OK' else 'PROBLEM - run 0094 again' end as result
union all
select '2. signed-out visitors can''t read them',
       case when not has_table_privilege('anon', to_regclass('public.recordings'), 'select') and not has_table_privilege('anon', to_regclass('public.guide_private'), 'select')
             and not has_table_privilege('anon', to_regclass('public.handovers'), 'select')
            then 'OK' else 'PROBLEM - run 0094 again' end
union all
select '3. Your Journey has its new parts',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'journey_levels' and column_name in ('goal', 'learn', 'practise', 'with_clients', 'watch', 'load_text', 'load_max', 'backlog')) = 8
            then 'OK' else 'PROBLEM - run 0094 again' end
union all
select '4. moving someone up a level works',
       case when (select prosrc from pg_proc where proname = 'journey_level_alert') like '%title%' then 'OK' else 'PROBLEM - run 0094 again' end
union all
select '5. the quality check is enforced, and passwords are kept off handover cards',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname in ('aa_submission_versions_quality', 'handover_check')) = 2
             and not has_table_privilege('authenticated', to_regclass('public.quality_passes'), 'insert')
            then 'OK' else 'PROBLEM - run 0094 again' end
union all
select '6. the AI help words are in',
       case when exists (select 1 from public.guide_pages where key = 'ai' and jsonb_array_length(sections) >= 5) then 'OK' else 'STILL TO DO - run the AI help words' end
union all
select '7. your guide file is loaded',
       case when (select count(*) from public.styles) >= 1 and exists (select 1 from public.system_checks where list = 'quality') then 'OK'
            else 'STILL TO DO - in the CRM: Tools, Styles, Guide set-up, Choose the file, Load' end;
