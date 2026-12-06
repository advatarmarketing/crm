-- VERIFY 0067 - run this after 0067_replier_client_notes.sql. Every line should say OK.

select '1. each client can have notes for replies' as check,
       case when to_regclass('public.client_reply_notes') is not null then 'OK' else 'PROBLEM - 0067 did not run' end as result
union all
select '2. only the team can read and write them',
       case when exists (select 1 from pg_policies where tablename = 'client_reply_notes' and policyname = 'client_reply_notes: write')
             and (select relrowsecurity from pg_class where oid = 'public.client_reply_notes'::regclass)
            then 'OK' else 'PROBLEM - the rules are missing' end
union all
select '3. replies can be written for the in-app chat',
       case when exists (select 1 from pg_constraint where conname = 'replier_runs_channel_check' and pg_get_constraintdef(oid) like '%app%') then 'OK' else 'PROBLEM - 0067 did not run' end
union all
select '4. the playbook no longer says every client approves videos',
       case when not exists (select 1 from public.replier_playbook where facts like '%Clients review and approve videos before they are posted.%') then 'OK' else 'PROBLEM - the old line is still there' end;
