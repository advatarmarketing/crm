-- VERIFY 0098 - run this after 0098_talk_to_the_crm.sql and its words. Every line should say OK.

select '1. what was said and done is kept, and locked' as check,
       case when (select count(*) from pg_class where relrowsecurity and oid = to_regclass('public.voice_runs')) = 1 then 'OK' else 'PROBLEM - run 0098 again' end as result
union all
select '2. only the CEO reads it, and only their own',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'voice_runs' and qual like '%is_ceo_role()%' and qual like '%auth.uid()%') = 1
             and not has_table_privilege('anon', to_regclass('public.voice_runs'), 'select')
             and not has_table_privilege('authenticated', to_regclass('public.voice_runs'), 'insert, update, delete')
            then 'OK' else 'PROBLEM - run 0098 again' end
union all
select '3. signed-out visitors can''t save or undo anything',
       case when not has_function_privilege('anon', to_regprocedure('public.voice_apply(uuid, text, jsonb, jsonb)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.voice_undo(uuid)'), 'execute')
             and not has_function_privilege('authenticated', to_regprocedure('public.voice_set(text, uuid, jsonb, jsonb, text[])'), 'execute')
            then 'OK' else 'PROBLEM - run 0098 again' end
union all
select '4. a step can be given to one person, and their alerts follow it',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_steps' and column_name = 'given_to')
             and (select prosrc from pg_proc where oid = to_regprocedure('public.alerts_due(timestamptz)')) like '%x.given_to%'
            then 'OK' else 'PROBLEM - run 0098 again' end
union all
select '5. the two "a date has changed" messages are in',
       case when (select count(*) from public.system_messages where key in ('m46', 'm47')) = 2 then 'OK' else 'STILL TO DO - run the words for 0098' end;
