-- VERIFY 0089 - run this after 0089_message_library.sql and the message words. Every line should say OK.

select '1. the three message tables are there and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.system_messages'), to_regclass('public.system_message_versions'), to_regclass('public.client_messages'))) = 3
            then 'OK' else 'PROBLEM - run 0089 again' end as result
union all
select '2. nobody can fake a sent record',
       case when not has_table_privilege('authenticated', to_regclass('public.client_messages'), 'insert, update, delete')
            then 'OK' else 'PROBLEM - run 0089 again' end
union all
select '3. people who aren''t signed in can''t read it',
       case when not has_table_privilege('anon', to_regclass('public.system_messages'), 'select') and not has_table_privilege('anon', to_regclass('public.client_messages'), 'select')
            then 'OK' else 'PROBLEM - run 0089 again' end
union all
select '4. old versions are kept',
       case when exists (select 1 from pg_trigger where tgname = 'system_message_keep_version' and not tgisinternal)
            then 'OK' else 'PROBLEM - run 0089 again' end
union all
select '5. the messages are in',
       case when (select count(*) from public.system_messages) >= 44 then 'OK' else 'PROBLEM - run the message words' end
union all
select '6. they show inside the steps',
       case when (select count(*) from public.system_messages where cardinality(steps) > 0) >= 30 then 'OK' else 'PROBLEM - tell Claude' end;
