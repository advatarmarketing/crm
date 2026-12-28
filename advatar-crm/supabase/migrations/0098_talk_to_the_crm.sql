-- 0098: Talk to the CRM (CEO only)
-- Say what's changed, see the list, confirm. Everything on the list is saved together or not at all,
-- each line is checked again against what was shown, and it can all be undone for 24 hours.
-- Only a fixed list of changes is possible here. Deleting a client, a video or a file, and anything
-- about money or passwords, isn't on it.
-- Safe to run twice. Run after 0097.

-- One step can be given to a particular person on the client's team.
alter table public.client_steps add column if not exists given_to uuid references public.profiles(id) on delete set null;

create table if not exists public.voice_runs (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  said text not null check (char_length(said) <= 8000),
  -- What the list said, in plain words: [{what, was, now}]
  lines jsonb not null,
  undo jsonb not null,
  done_at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists voice_runs_user on public.voice_runs (user_id, done_at desc);
alter table public.voice_runs enable row level security;
revoke all on public.voice_runs from anon, authenticated;
grant select (id, user_id, said, lines, done_at, undone_at) on public.voice_runs to authenticated;
drop policy if exists "own, ceo only" on public.voice_runs;
create policy "own, ceo only" on public.voice_runs for select to authenticated using (user_id = auth.uid() and public.is_ceo_role());
grant all on public.voice_runs to service_role;

-- ---------------------------------------------------------------- one change

-- Changes the named columns of one row, if they still hold what the list showed. Gives back how to undo it.
create or replace function public.voice_set(p_table text, p_id uuid, p_was jsonb, p_now jsonb, p_cols text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur jsonb; a jsonb; b jsonb; c text; v_sets text;
begin
  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', p_table) into cur using p_id;
  if cur is null then raise exception 'CHANGED: something on the list isn''t there any more.'; end if;
  execute format('select to_jsonb(jsonb_populate_record(null::public.%I, $1)), to_jsonb(jsonb_populate_record(null::public.%I, $2))', p_table, p_table) into a, b using p_was, p_now;
  for c in select jsonb_object_keys(p_now) loop
    if not c = any (p_cols) then raise exception 'That can''t be changed by voice.'; end if;
    if not p_was ? c or cur -> c is distinct from a -> c then raise exception 'CHANGED: something on the list has changed since you looked.'; end if;
  end loop;
  select string_agg(format('%1$I = n.%1$I', k), ', ') into v_sets from jsonb_object_keys(p_now) k;
  if v_sets is null then raise exception 'There''s nothing to change.'; end if;
  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) n where t.id = $2', p_table, v_sets, p_table) using p_now, p_id;
  return jsonb_build_object('do', 'set', 't', p_table, 'id', p_id,
    'was', (select jsonb_object_agg(k, cur -> k) from jsonb_object_keys(p_now) k), 'now', (select jsonb_object_agg(k, b -> k) from jsonb_object_keys(p_now) k));
end $$;

-- ---------------------------------------------------------------- saving the list

create or replace function public.voice_apply(p_id uuid, p_said text, p_lines jsonb, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  x jsonb; u jsonb := '[]'::jsonb; v_id uuid; v_client uuid; v_new uuid; v_old voice_runs; r record; r2 jsonb; op text; v_stage integer; i integer;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can do this.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  select * into v_old from voice_runs where id = p_id;
  -- The answer got lost on the way back and they pressed it again: it's already done, once.
  if found then
    if v_old.user_id <> auth.uid() then raise exception 'Only the CEO can do this.'; end if;
    return jsonb_build_object('id', p_id, 'again', true);
  end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 80 then raise exception 'There''s nothing on the list to change.'; end if;

  for x in select * from jsonb_array_elements(p) loop
    op := x ->> 'op'; v_id := nullif(x ->> 'id', '')::uuid; v_client := nullif(x ->> 'client_id', '')::uuid;
    if v_client is not null and not public.can_manage_client(v_client) then raise exception 'CHANGED: one of the clients isn''t there any more.'; end if;

    if op = 'event_add' then
      if v_client is null and nullif(x ->> 'assigned_to', '')::uuid is distinct from auth.uid() then raise exception 'Say which client it''s for.'; end if;
      insert into schedule_events (title, starts_at, ends_at, all_day, location, client_id, assigned_to, category_id, created_by)
        values (left(trim(x ->> 'title'), 200), (x ->> 'starts_at')::timestamptz, (x ->> 'ends_at')::timestamptz, coalesce((x ->> 'all_day')::boolean, false), nullif(left(trim(x ->> 'location'), 200), ''), v_client,
          nullif(x ->> 'assigned_to', '')::uuid, (x ->> 'category_id')::uuid, auth.uid()) returning id into v_new;
      u := u || (select jsonb_build_object('do', 'made', 't', 'schedule_events', 'id', v_new, 'now', jsonb_build_object('starts_at', to_jsonb(e) -> 'starts_at', 'title', to_jsonb(e) -> 'title')) from schedule_events e where e.id = v_new);

    elsif op = 'event_move' then
      u := u || voice_set('schedule_events', v_id, x -> 'was', x -> 'now', array['starts_at', 'ends_at', 'all_day']);

    elsif op = 'event_cancel' then
      select to_jsonb(e) into r2 from schedule_events e where e.id = v_id for update;
      if r2 is null or (r2 ->> 'starts_at')::timestamptz is distinct from (x -> 'was' ->> 'starts_at')::timestamptz then raise exception 'CHANGED: something on the list has changed since you looked.'; end if;
      -- Everything that hangs off it, so Undo puts it all back.
      u := u || jsonb_build_object('do', 'gone', 't', 'schedule_events', 'id', v_id, 'row', r2,
        'shoot_packs', (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from shoot_packs k where k.event_id = v_id),
        'call_shows', (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from call_shows k where k.event_id = v_id),
        'work_hours', (select coalesce(jsonb_agg(to_jsonb(k)), '[]') from work_hours k where k.event_id = v_id),
        'video_packs', (select coalesce(jsonb_agg(k.video_id), '[]') from video_packs k where k.shoot_id = v_id),
        'planner_blocks', (select coalesce(jsonb_agg(k.id), '[]') from planner_blocks k where k.schedule_event_id = v_id));
      delete from schedule_events where id = v_id;

    elsif op = 'video' then
      select cv.submission_id, s.visibility into r from content_videos cv left join submissions s on s.id = cv.submission_id where cv.id = v_id;
      -- Posting a video also ticks its jobs and shows the client the video. Undo has to put those back too.
      u := u || jsonb_build_object('do', 'video', 'id', v_id, 'submission', r.submission_id, 'visibility', r.visibility,
        'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'done', t.done)), '[]') from tasks t where t.video_id = v_id));
      u := u || voice_set('content_videos', v_id, x -> 'was', x -> 'now', array['publish_on', 'title', 'description', 'posted_at']);

    elsif op = 'video_order' then
      if jsonb_array_length(x -> 'rows') > 200 then raise exception 'That''s too many at once.'; end if;
      for r2 in select * from jsonb_array_elements(x -> 'rows') loop
        u := u || voice_set('content_videos', (r2 ->> 'id')::uuid, r2 -> 'was', r2 -> 'now', array['position']);
      end loop;

    elsif op = 'step_tick' then
      select done_at, skipped_at into r from client_steps where id = v_id for update;
      if not found or r.done_at is not null or r.skipped_at is not null then raise exception 'CHANGED: that step has already been done.'; end if;
      perform system_tick(v_id, true);
      u := u || jsonb_build_object('do', 'tick', 'id', v_id);

    elsif op = 'step' then
      if x -> 'now' ? 'given_to' and nullif(x -> 'now' ->> 'given_to', '') is not null and not exists (
        select 1 from profiles p where p.id = (x -> 'now' ->> 'given_to')::uuid and (p.role = 'ceo' or exists (select 1 from client_steps s join client_staff t on t.client_id = s.client_id where s.id = v_id and t.staff_id = p.id))) then
        raise exception 'That person isn''t on this client''s team.';
      end if;
      if x -> 'now' ? 'given_to' and exists (select 1 from client_steps s join profiles p on p.id = nullif(x -> 'now' ->> 'given_to', '')::uuid where s.id = v_id and s.stage_id < 5 and p.role = 'videographer') then
        raise exception 'Videographers don''t see steps this early on.';
      end if;
      u := u || voice_set('client_steps', v_id, x -> 'was', x -> 'now', array['due_at', 'given_to']);

    elsif op = 'todo_add' then
      if v_client is null and nullif(x ->> 'assigned_to', '')::uuid is distinct from auth.uid() then raise exception 'Say which client it''s for.'; end if;
      insert into tasks (client_id, assigned_to, text, due_date) values (v_client, nullif(x ->> 'assigned_to', '')::uuid, left(trim(x ->> 'text'), 500), (x ->> 'due_date')::date) returning id into v_new;
      u := u || jsonb_build_object('do', 'made', 't', 'tasks', 'id', v_new, 'now', jsonb_build_object('text', left(trim(x ->> 'text'), 500), 'done', false));

    elsif op = 'todo' then
      if not exists (select 1 from tasks t where t.id = v_id and t.video_id is null and (case when t.client_id is null then t.assigned_to = auth.uid() else public.can_manage_client(t.client_id) end)) then raise exception 'CHANGED: a to-do on the list isn''t there any more.'; end if;
      u := u || voice_set('tasks', v_id, x -> 'was', x -> 'now', array['text', 'due_date', 'done', 'assigned_to']);

    elsif op = 'lead_contact' then
      u := u || voice_set('clients', v_client, x -> 'was', x -> 'now', array['last_contacted_at']);
      insert into client_activity (client_id, kind, summary, meta, actor_id) values (v_client, 'contact_logged', case when nullif(trim(x ->> 'text'), '') is null then 'Contacted' else left('Contacted: ' || trim(x ->> 'text'), 1000) end, '{"voice": true}', auth.uid()) returning id into v_new;
      u := u || jsonb_build_object('do', 'made', 't', 'client_activity', 'id', v_new, 'now', '{}'::jsonb);

    elsif op = 'lead_follow' then
      u := u || voice_set('clients', v_client, x -> 'was', x -> 'now', array['follow_up_date']);
      -- The CRM makes a to-do for the follow-up. It goes with it.
      for r in select id, text from tasks where client_id = v_client and created_at = now() and text like 'Follow up with%' loop
        u := u || jsonb_build_object('do', 'made', 't', 'tasks', 'id', r.id, 'now', jsonb_build_object('done', false));
      end loop;

    elsif op = 'lead_stage' then
      v_stage := (x -> 'now' ->> 'stage_id')::integer;
      if v_stage not between 1 and 4 then raise exception 'Signing someone up is done on their page.'; end if;
      select * into r from client_systems where client_id = v_client for update;
      if not found or r.ended is not null or r.stage_id is distinct from (x -> 'was' ->> 'stage_id')::integer or exists (select 1 from clients where id = v_client and stage = 'active') then raise exception 'CHANGED: that lead has moved since you looked.'; end if;
      u := u || jsonb_build_object('do', 'stage', 'client', v_client, 'to', v_stage, 'row', to_jsonb(r), 'runs', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from client_stage_runs g where g.client_id = v_client));
      perform system_set_stage(v_client, v_stage, null);

    elsif op = 'note_add' then
      if v_client is null then raise exception 'Say which client it''s for.'; end if;
      insert into client_activity (client_id, kind, summary, meta, actor_id) values (v_client, 'note', left(trim(x ->> 'text'), 4000), '{"voice": true}', auth.uid()) returning id into v_new;
      u := u || jsonb_build_object('do', 'made', 't', 'client_activity', 'id', v_new, 'now', '{}'::jsonb);

    else raise exception 'That can''t be done by voice.';
    end if;
  end loop;

  -- Alerts this made in people's bells go too, if it's undone before they're read.
  u := u || jsonb_build_object('do', 'bells', 'ids', (select coalesce(jsonb_agg(id), '[]') from notifications where created_at = now()));
  insert into voice_runs (id, user_id, said, lines, undo) values (p_id, auth.uid(), left(coalesce(p_said, ''), 8000), coalesce(p_lines, '[]'::jsonb), u);
  return jsonb_build_object('id', p_id, 'again', false);
end $$;

-- ---------------------------------------------------------------- undo

create or replace function public.voice_undo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v voice_runs; x jsonb; cur jsonb; k text; e jsonb;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can do this.'; end if;
  select * into v from voice_runs where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'That isn''t there any more.'; end if;
  if v.undone_at is not null then return; end if;
  if v.done_at < now() - interval '24 hours' then raise exception 'It''s been over 24 hours, so this can''t be undone here. Change it on its page.'; end if;

  -- Last change first.
  for x in select value from jsonb_array_elements(v.undo) with ordinality a(value, n) order by n desc loop
    if x ->> 'do' = 'set' then
      begin
        perform voice_set(x ->> 't', (x ->> 'id')::uuid, x -> 'now', x -> 'was', array(select jsonb_object_keys(x -> 'was')));
      exception when raise_exception then raise exception 'Something on that list has been changed again since, so nothing was undone. Change it on its page.';
      end;

    elsif x ->> 'do' = 'made' then
      execute format('select to_jsonb(t) from public.%I t where id = $1 for update', x ->> 't') into cur using (x ->> 'id')::uuid;
      if cur is not null then
        for k in select jsonb_object_keys(x -> 'now') loop
          if cur -> k is distinct from x -> 'now' -> k then raise exception 'Something you added has been changed since, so nothing was undone. Change it on its page.'; end if;
        end loop;
        execute format('delete from public.%I where id = $1', x ->> 't') using (x ->> 'id')::uuid;
      end if;

    elsif x ->> 'do' = 'gone' then
      insert into schedule_events select (jsonb_populate_record(null::schedule_events, x -> 'row')).* on conflict (id) do nothing;
      insert into shoot_packs select r.* from jsonb_populate_recordset(null::shoot_packs, x -> 'shoot_packs') r on conflict do nothing;
      insert into call_shows select r.* from jsonb_populate_recordset(null::call_shows, x -> 'call_shows') r on conflict do nothing;
      insert into work_hours select r.* from jsonb_populate_recordset(null::work_hours, x -> 'work_hours') r on conflict do nothing;
      update video_packs set shoot_id = (x ->> 'id')::uuid where shoot_id is null and video_id in (select value::uuid from jsonb_array_elements_text(x -> 'video_packs'));
      update planner_blocks set schedule_event_id = (x ->> 'id')::uuid where schedule_event_id is null and id in (select value::uuid from jsonb_array_elements_text(x -> 'planner_blocks'));

    elsif x ->> 'do' = 'video' then
      for e in select * from jsonb_array_elements(x -> 'jobs') loop
        update tasks set done = (e ->> 'done')::boolean where id = (e ->> 'id')::uuid and done is distinct from (e ->> 'done')::boolean;
      end loop;
      if x ->> 'submission' is not null then update submissions set visibility = x ->> 'visibility' where id = (x ->> 'submission')::uuid and visibility is distinct from x ->> 'visibility'; end if;

    elsif x ->> 'do' = 'tick' then
      if exists (select 1 from client_steps s join client_stage_runs g on g.id = s.run_id where s.id = (x ->> 'id')::uuid and g.state <> 'open') then raise exception 'That stage has been finished since, so nothing was undone.'; end if;
      perform system_tick((x ->> 'id')::uuid, false);

    elsif x ->> 'do' = 'stage' then
      if (select stage_id from client_systems where client_id = (x ->> 'client')::uuid) is distinct from (x ->> 'to')::smallint then raise exception 'That lead has moved again since, so nothing was undone. Change it on their page.'; end if;
      delete from client_stage_runs g where g.client_id = (x ->> 'client')::uuid and not exists (select 1 from jsonb_array_elements(x -> 'runs') o where (o.value ->> 'id')::uuid = g.id);
      update client_stage_runs g set state = o.state, starts_at = o.starts_at, finished_at = o.finished_at, finished_by = o.finished_by, note = o.note
        from jsonb_populate_recordset(null::client_stage_runs, x -> 'runs') o where o.id = g.id;
      update client_systems c set stage_id = o.stage_id, signed_on = o.signed_on, live_on = o.live_on, joined_at = o.joined_at
        from jsonb_populate_record(null::client_systems, x -> 'row') o where c.client_id = (x ->> 'client')::uuid;

    elsif x ->> 'do' = 'bells' then
      delete from notifications where not read and id in (select value::uuid from jsonb_array_elements_text(x -> 'ids'));
    end if;
  end loop;
  -- Putting things back isn't news.
  delete from notifications where not read and created_at = now();
  update voice_runs set undone_at = now() where id = p_id;
end $$;

-- ---------------------------------------------------------------- a step given to one person

-- Whoever it's given to can tick it, as well as whoever it belongs to.
create or replace function public.system_tick(p_step uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare x client_steps; v_owner text; v_state text; v_role text := public.current_role();
begin
  select * into x from client_steps where id = p_step for update;
  if not found or not public.system_sees(x.client_id, x.stage_id) then raise exception 'That step isn''t there any more.'; end if;
  select owner into v_owner from system_steps where id = x.step_id;
  select state into v_state from client_stage_runs where id = x.run_id;
  if v_state <> 'open' then raise exception 'This stage is finished, so its steps can''t change.'; end if;
  if x.given_to is distinct from auth.uid() then
    if v_owner = 'ceo' and v_role <> 'ceo' then raise exception 'Only the CEO can tick this one.'; end if;
    if v_role = 'videographer' and v_owner <> 'videographer' then raise exception 'This one is for the client lead.'; end if;
  end if;
  if not p_done and x.auto_why is not null then raise exception 'The CRM ticked this itself: %.', x.auto_why; end if;
  update client_steps set done_at = case when p_done then coalesce(done_at, now()) end, done_by = case when p_done then coalesce(done_by, auth.uid()) end, skipped_at = null, skipped_by = null, skip_reason = null where id = p_step;
end $$;

-- Whoever it's given to is told it's theirs.
create or replace function public.step_given_tell() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.given_to is not null and new.given_to is distinct from old.given_to and new.given_to is distinct from auth.uid() then
    perform alert_add(new.given_to, 'given:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MISS'), 'step_given', 'A step is yours: ' || (select left(text, 120) from system_steps where id = new.step_id), (select name from clients where id = new.client_id),
      (select case when role = 'videographer' then '/app/my-dashboard' else '/app/dashboard' end from profiles where id = new.given_to), false, null, new.client_id);
  end if;
  return null;
end $$;
drop trigger if exists step_given_tell on public.client_steps;
create trigger step_given_tell after update of given_to on public.client_steps for each row execute function public.step_given_tell();

-- "Late" and "due today" alerts go to whoever the step was given to.
do $$
declare v text := pg_get_functiondef('public.alerts_due(timestamptz)'::regprocedure);
begin
  if v not like '%x.given_to%' then
    v := replace(v, 'coalesce(cs.lead_id, null) as lead_id', 'coalesce(x.given_to, cs.lead_id) as lead_id');
    v := replace(v, 'select cs.lead_id, count(*) as n', 'select coalesce(x.given_to, cs.lead_id) as lead_id, count(*) as n');
    v := replace(v, 'y.active and y.owner = ''lead''', 'y.active and (y.owner = ''lead'' or x.given_to is not null)');
    v := replace(v, 'and cs.lead_id is not null', 'and coalesce(x.given_to, cs.lead_id) is not null');
    execute v;
  end if;
end $$;

do $$ declare f text;
begin
  foreach f in array array['voice_apply(uuid, text, jsonb, jsonb)', 'voice_undo(uuid)', 'system_tick(uuid, boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['voice_set(text, uuid, jsonb, jsonb, text[])', 'step_given_tell()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
