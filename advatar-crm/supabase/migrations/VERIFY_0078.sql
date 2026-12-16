-- VERIFY 0078 - run this after 0078_builder_manual.sql. Every line should say OK.

select '1. builds can be automatic, manual (Claude Code) or a linked site' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_projects' and column_name = 'mode') then 'OK' else 'PROBLEM - 0078 did not run' end as result
union all
select '2. every site has a public site ID for the tracker',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'public_id' and is_nullable = 'NO')
            then 'OK' else 'PROBLEM - 0078 did not run' end
union all
select '3. sites remember when they last reported in',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'tracker_seen_at')
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'build_sites' and column_name = 'last_seen_at')
            then 'OK' else 'PROBLEM - 0078 did not run' end
union all
select '4. changes asked for with Claude Code are kept',
       case when to_regclass('public.build_changes') is not null then 'OK' else 'PROBLEM - 0078 did not run' end
union all
select '5. clients get a button to their own site on their portal',
       case when to_regprocedure('public.portal_sites()') is not null then 'OK' else 'PROBLEM - 0078 did not run' end;
