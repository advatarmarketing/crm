-- VERIFY 0087 - run this after 0087_note_item_details.sql. Every line should say OK.

select '1. notes to-dos can say how urgent they are' as check,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_checklist_items' and column_name = 'priority')
            then 'OK' else 'PROBLEM - run 0087 again' end as result
union all
select '2. notes to-dos can have a due date',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_checklist_items' and column_name = 'due_date')
            then 'OK' else 'PROBLEM - run 0087 again' end
union all
select '3. notes to-dos can be linked to a client',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_checklist_items' and column_name = 'client_id')
            then 'OK' else 'PROBLEM - run 0087 again' end
union all
select '4. only Urgent, High, Normal or Low can be saved',
       case when exists (select 1 from pg_constraint where conrelid = to_regclass('public.note_checklist_items') and conname = 'note_checklist_items_priority_check')
            then 'OK' else 'PROBLEM - run 0087 again' end
union all
select '5. notes to-dos are still private to their owner',
       case when exists (select 1 from pg_class where oid = to_regclass('public.note_checklist_items') and relrowsecurity)
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'note_checklist_items' and policyname = 'note_checklist_items: owner only')
            then 'OK' else 'PROBLEM - ask for help' end;
