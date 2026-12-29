-- Every line should say OK.
select '1. Your choices of guide videos have somewhere to live' as check,
       case when exists (select 1 from pg_class where oid = to_regclass('public.guide_video_choices') and relrowsecurity) then 'OK' else 'PROBLEM: run 0102' end as result
union all
select '2. Only you and the operations manager can choose',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'guide_video_choices') = 2
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'guide_video_choices' and cmd = 'ALL' and with_check like '%is_management%')
             and not has_table_privilege('anon', to_regclass('public.guide_video_choices'), 'select')
            then 'OK' else 'PROBLEM: run 0102' end;
