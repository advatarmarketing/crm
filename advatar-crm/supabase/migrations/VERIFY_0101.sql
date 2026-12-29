-- Every line should say OK.
select '1. Every login''s own visits are noted, not only clients''' as check,
       case when exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_opened' and prosrc like '%5 minutes%' and prosrc not like '%current_role%')
            then 'OK' else 'PROBLEM: run 0101' end as result
union all
select '2. Looking at someone''s CRM never counts as them opening it',
       case when not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%last_sign_in_at%')
            then 'OK' else 'PROBLEM: run 0101 again' end
union all
select '3. Only the server can read who opened the app',
       case when not has_table_privilege('authenticated', 'public.app_opens', 'select') and not has_table_privilege('anon', 'public.app_opens', 'select')
            then 'OK' else 'PROBLEM: run 0101' end;
