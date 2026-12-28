-- 0092: Notifications on people's phones, plus the timed ones.
--
-- NOTHING IS DELETED, and it is safe to run twice. Everything uses the
-- notifications the bell already shows: there is no second list.
--
-- push_keys          the keys, the site's address and a pass for the timer.
--                    Made by the server. No login can read this table
-- push_devices       the phones and computers people have switched on. A person
--                    sees their own, the CEO sees whose are on. Never the keys
-- alert_settings     what each person wants, and their quiet hours
-- notifications      + when it reached a phone, and one name per alert so the
--                    same thing is never sent twice
--
-- The timer (pg_cron) checks every 5 minutes for calls, shoots, late steps and
-- unanswered enquiries. pg_net tells the app the moment something new comes in.

do $$ begin
  if to_regclass('public.practice_runs') is null then raise exception 'Run database update 0091 first.'; end if;
end $$;

alter table public.notifications add column if not exists push_pending boolean not null default false;
alter table public.notifications alter column push_pending set default true;
alter table public.notifications add column if not exists pushed_at timestamptz;
alter table public.notifications add column if not exists pushed_to smallint;
alter table public.notifications add column if not exists push_until timestamptz;
alter table public.notifications add column if not exists nudge smallint not null default 0;
alter table public.notifications add column if not exists nudge_at timestamptz;
alter table public.notifications add column if not exists alert_key text;
alter table public.notifications add column if not exists about uuid;
create unique index if not exists notifications_alert_key_idx on public.notifications (user_id, alert_key) where alert_key is not null;
create index if not exists notifications_push_pending_idx on public.notifications (created_at) where push_pending;
create index if not exists notifications_nudge_idx on public.notifications (nudge_at) where nudge_at is not null;
-- People only ever mark their own as read. Nothing else about one can be changed.
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;
revoke all on public.notifications from anon;

alter table public.system_settings add column if not exists enquiry_person uuid references public.profiles(id) on delete set null;
alter table public.system_settings add column if not exists enquiry_backup uuid references public.profiles(id) on delete set null;
alter table public.system_settings add column if not exists urgent_in_quiet boolean not null default false;

create table if not exists public.push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null,
  pass text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  site_url text check (site_url ~ '^https?://'),
  ticked_at timestamptz,
  told_at timestamptz,
  ahead jsonb not null default '{}',
  ahead_on date,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  label text not null default 'A device' check (char_length(label) <= 60),
  fails smallint not null default 0,
  last_error text check (char_length(last_error) <= 200),
  last_ok_at timestamptz,
  seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant select (id, user_id, label, fails, last_error, last_ok_at, seen_at, created_at) on public.push_devices to authenticated;
drop policy if exists "push_devices: own, and the CEO" on public.push_devices;
create policy "push_devices: own, and the CEO" on public.push_devices for select to authenticated using (user_id = auth.uid() or public.is_ceo_role());

create table if not exists public.alert_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  ways jsonb not null default '{}' check (jsonb_typeof(ways) = 'object' and char_length(ways::text) <= 1000),
  quiet boolean not null default true,
  quiet_from time not null default '21:00',
  quiet_to time not null default '08:00',
  updated_at timestamptz not null default now()
);
alter table public.alert_settings enable row level security;
revoke all on public.alert_settings from anon, authenticated;
grant select, insert, update on public.alert_settings to authenticated;
drop policy if exists "alert_settings: own" on public.alert_settings;
create policy "alert_settings: own" on public.alert_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant all on public.push_keys, public.push_devices, public.alert_settings to service_role;

-- ---------------------------------------------------------------- telling the app straight away

create or replace function public.alerts_ping()
returns void language plpgsql security definer set search_path = public as $$
declare k push_keys;
begin
  if to_regnamespace('net') is null then return; end if;
  -- Once for each save, however many people it tells.
  if current_setting('alerts.pinged', true) = pg_current_xact_id()::text then return; end if;
  select * into k from push_keys limit 1;
  if k.site_url is null then return; end if;
  perform set_config('alerts.pinged', pg_current_xact_id()::text, true);
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 25000)'
    using k.site_url || '/api/notifications/flush', jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || k.pass);
exception when others then
  -- Never stop someone's work because an alert couldn't go.
  return;
end $$;

create or replace function public.notifications_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.alerts_ping();
  return null;
end $$;
drop trigger if exists notifications_added on public.notifications;
create trigger notifications_added after insert on public.notifications for each statement execute function public.notifications_added();

-- One alert, once. The key is its name: a second one with the same name is dropped.
create or replace function public.alert_add(p_user uuid, p_key text, p_kind text, p_title text, p_body text, p_href text, p_email boolean default true, p_until timestamptz default null, p_about uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  insert into notifications (user_id, alert_key, kind, title, body, href, email_pending, push_until, about)
    values (p_user, left(p_key, 200), p_kind, left(p_title, 300), left(p_body, 500), p_href, p_email, p_until, p_about)
    on conflict (user_id, alert_key) where alert_key is not null do nothing;
end $$;

create or replace function public.client_lead(p_client uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  -- Whoever is named as the lead, else the team on the client, else the CEO.
  with named as (select lead_id as id from client_systems where client_id = p_client and lead_id is not null),
       staff as (select cs.staff_id as id from client_staff cs join profiles p on p.id = cs.staff_id where cs.client_id = p_client and p.role = 'staff'),
       ops as (select cs.staff_id as id from client_staff cs join profiles p on p.id = cs.staff_id where cs.client_id = p_client and p.role = 'operations_manager')
  select id from named
  union select id from staff where not exists (select 1 from named)
  union select id from ops where not exists (select 1 from named) and not exists (select 1 from staff)
  union select id from profiles where role = 'ceo' and not exists (select 1 from named) and not exists (select 1 from staff) and not exists (select 1 from ops);
$$;

-- ---------------------------------------------------------------- things that happen

-- A message in the chat: the client's lead hears about it, and the client hears we replied.
create or replace function public.messages_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_client uuid; r record; v_name text;
begin
  select t.client_id, c.name into v_client, v_name from message_threads t join clients c on c.id = t.client_id where t.id = new.thread_id;
  if v_client is null then return new; end if;
  if new.sender_role = 'client' then
    for r in select id from client_lead(v_client) id loop
      -- Several in a row while they're typing is one alert.
      if not exists (select 1 from notifications n where n.user_id = r.id and n.kind = 'message' and n.about = v_client and not n.read and n.created_at > now() - interval '15 minutes') then
        perform alert_add(r.id, 'message:' || new.id, 'message', v_name || ' sent a message', left(new.body, 140), '/app/messages', true, null, v_client);
      end if;
    end loop;
  else
    for r in select id from profiles where role = 'client' and client_id = v_client loop
      if not exists (select 1 from notifications n where n.user_id = r.id and n.kind = 'message_reply' and not n.read and n.created_at > now() - interval '15 minutes') then
        perform alert_add(r.id, 'reply:' || new.id, 'message_reply', 'We replied to your message', left(new.body, 140), '/app/portal/messages', false, null, v_client);
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists messages_alert on public.messages;
create trigger messages_alert after insert on public.messages for each row execute function public.messages_alert();

-- Reading the chat clears its alert too.
create or replace function public.messages_seen()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.read and not old.read and auth.uid() is not null then
    update notifications set read = true where user_id = auth.uid() and not read and kind in ('message', 'message_reply', 'message_waiting')
      and about = (select client_id from message_threads where id = new.thread_id);
  end if;
  return new;
end $$;
drop trigger if exists messages_seen on public.messages;
create trigger messages_seen after update of read on public.messages for each row execute function public.messages_seen();

-- A video is live. If the client only gets to see it because it went live, that's one alert, not two.
create or replace function public.video_live_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.posted_at is null or (tg_op = 'UPDATE' and old.posted_at is not null) or new.posted_at < now() - interval '2 days' or new.posted_at > now() + interval '1 hour' then return new; end if;
  for r in select id from profiles where role = 'client' and client_id = new.client_id loop
    delete from notifications where user_id = r.id and kind in ('upload_shared', 'submission_shared') and created_at = now() and new.submission_id is not null and href like '%' || new.submission_id;
    perform alert_add(r.id, 'live:' || new.id, 'video_live', 'Your video is live', '"' || coalesce(nullif(trim(new.title), ''), 'Your new video') || '" is out now.', '/app/portal/videos', false, null, new.client_id);
  end loop;
  return new;
end $$;
drop trigger if exists zz_video_live_alert on public.content_videos;
create trigger zz_video_live_alert after insert or update of posted_at on public.content_videos for each row execute function public.video_live_alert();

create or replace function public.report_ready_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.sent_at is null or (tg_op = 'UPDATE' and old.sent_at is not null) or new.sent_at < now() - interval '2 days' then return new; end if;
  for r in select id from profiles where role = 'client' and client_id = new.client_id loop
    perform alert_add(r.id, 'report:' || new.id, 'report_ready', 'Your report is ready', new.title, '/app/portal/reports/' || new.id, false, null, new.client_id);
  end loop;
  return new;
end $$;
drop trigger if exists report_ready_alert on public.performance_reports;
create trigger report_ready_alert after insert or update of sent_at on public.performance_reports for each row execute function public.report_ready_alert();

-- The team approved a videographer's video.
create or replace function public.video_approved_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and exists (select 1 from profiles where id = new.created_by and role = 'videographer') then
    perform alert_add(new.created_by, 'approved:' || new.id || ':' || new.current_version, 'video_approved', 'Approved: ' || new.title, 'No changes needed.', '/app/videos/open?s=' || new.id, true, null, new.client_id);
  end if;
  return new;
end $$;
drop trigger if exists video_approved_alert on public.submissions;
create trigger video_approved_alert after update of status on public.submissions for each row execute function public.video_approved_alert();

create or replace function public.journey_signed_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    perform alert_add(new.profile_id, 'signed:' || new.level_id || ':' || new.step_id || ':' || coalesce(new.confirmed_at::text, ''), 'journey', 'Signed off', 'One of your steps in Your Journey was signed off.', '/app/journey');
  end if;
  return new;
end $$;
drop trigger if exists journey_signed_alert on public.journey_ticks;
create trigger journey_signed_alert after insert or update of status on public.journey_ticks for each row execute function public.journey_signed_alert();

create or replace function public.journey_level_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Not for where they start.
  if exists (select 1 from journey_reached where profile_id = new.profile_id and level_id <> new.level_id) then
    perform alert_add(new.profile_id, 'level:' || new.level_id, 'journey', 'You reached ' || coalesce((select title from journey_levels where id = new.level_id), 'a new level'), 'Well done. See what''s next in Your Journey.', '/app/journey');
  end if;
  return new;
end $$;
drop trigger if exists journey_level_alert on public.journey_reached;
create trigger journey_level_alert after insert on public.journey_reached for each row execute function public.journey_level_alert();

-- Being put on a client. Quiet when an enquiry put them there: they've had that alert.
create or replace function public.notify_client_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare client_name text;
begin
  if current_setting('alerts.enquiry', true) = new.client_id::text then return new; end if;
  select name into client_name from public.clients where id = new.client_id;
  perform public.notify_user(new.staff_id, 'client_assigned', 'You have been added to ' || coalesce(client_name, 'a client'),
    'Their brand kit, content plan and documents are on their page.', '/app/my-clients/' || new.client_id::text);
  return new;
end $$;

-- ---------------------------------------------------------------- new enquiries

-- Puts someone on the enquiry (so they can open it) and tells them.
create or replace function public.enquiry_tell(p_client uuid, p_user uuid, p_key text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select role from profiles where id = p_user) in ('staff', 'operations_manager') then
    perform set_config('alerts.enquiry', p_client::text, true);
    insert into client_staff (client_id, staff_id, role_on_client) values (p_client, p_user, 'New enquiry') on conflict do nothing;
  end if;
  insert into notifications (user_id, alert_key, kind, title, body, href, email_pending, about)
    values (p_user, p_key || p_client, 'website_enquiry', left(p_title, 300), left(p_body, 500), '/app/prospects?tab=enquiries&enquiry=' || p_client, true, p_client)
    on conflict (user_id, alert_key) where alert_key is not null do nothing;
end $$;

create or replace function public.enquiry_arrived(p_client uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare v_who uuid; r record;
begin
  select p.id into v_who from system_settings s join profiles p on p.id = s.enquiry_person and p.role in ('ceo', 'operations_manager', 'staff');
  if v_who is not null then
    perform enquiry_tell(p_client, v_who, 'enquiry:', p_title, p_body);
  else
    for r in select id from profiles where role = 'ceo' loop perform enquiry_tell(p_client, r.id, 'enquiry:', p_title, p_body); end loop;
  end if;
end $$;

create or replace function public.enquiry_answered(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.last_contacted_at is not null or c.stage <> 'lead' or exists (select 1 from client_messages m where m.client_id = c.id) from clients c where c.id = p_client), true);
$$;

-- ---------------------------------------------------------------- every 5 minutes

create or replace function public.alerts_due(p_now timestamptz default now())
returns void language plpgsql security definer set search_path = public as $$
declare
  l timestamp := p_now at time zone 'Europe/London';
  d date := l::date;
  s system_settings;
  r record; w record;
  v_words text[]; v_late integer; v_today integer; v_wait integer;
begin
  -- Two runs at once would both look before either had written.
  if not pg_try_advisory_xact_lock(9200092) then return; end if;
  select * into s from system_settings limit 1;

  -- An enquiry nobody has opened: remind once, then tell the backup.
  for r in select * from notifications where nudge_at <= p_now and kind = 'website_enquiry' loop
    if r.read or r.about is null or enquiry_answered(r.about) then
      update notifications set nudge_at = null where id = r.id;
    elsif r.nudge = 0 then
      update notifications set nudge = 1, nudge_at = null, push_pending = true where id = r.id;
    else
      update notifications set nudge = 2, nudge_at = null where id = r.id;
      if r.alert_key like 'enquiry:%' then
        for w in select p.id from profiles p where p.id <> r.user_id and (p.id = s.enquiry_backup and p.role in ('ceo', 'operations_manager', 'staff') or (p.role = 'ceo' and not exists (select 1 from profiles b where b.id = s.enquiry_backup and b.id <> r.user_id))) loop
          perform enquiry_tell(r.about, w.id, 'enquiry-backup:', r.title, 'Nobody has opened this one yet.');
        end loop;
      end if;
    end if;
  end loop;

  -- Not answered in one working hour: the CEO.
  for r in select c.id, c.name from clients c where c.lead_source like 'Website enquiry%' and c.created_at between p_now - interval '4 days' and p_now and not enquiry_answered(c.id) and system_add_hours(c.created_at, 1) <= p_now loop
    for w in select id from profiles where role = 'ceo' loop
      perform alert_add(w.id, 'enquiry-late:' || r.id, 'enquiry_waiting', r.name || ' is still waiting for a reply', 'Their enquiry hasn''t been answered in a working hour.', '/app/prospects?tab=enquiries&enquiry=' || r.id, true, null, r.id);
    end loop;
  end loop;

  -- A client's message with no answer in one working hour.
  for r in select t.client_id, c.name, m.id, m.created_at from message_threads t join clients c on c.id = t.client_id
      cross join lateral (select x.id, x.sender_role, x.created_at from messages x where x.thread_id = t.id order by x.created_at desc limit 1) m
      where m.sender_role = 'client' and m.created_at between p_now - interval '4 days' and p_now and system_add_hours(m.created_at, 1) <= p_now loop
    for w in select id from client_lead(r.client_id) id loop
      perform alert_add(w.id, 'waiting:' || r.id, 'message_waiting', r.name || ' is waiting for an answer', 'They wrote over a working hour ago.', '/app/messages', true, null, r.client_id);
    end loop;
  end loop;

  -- A call or meeting in about 15 minutes.
  for r in select e.*, c.name as client from schedule_events e join event_categories k on k.id = e.category_id left join clients c on c.id = e.client_id
      where not e.all_day and e.starts_at > p_now and e.starts_at <= p_now + interval '18 minutes' and (k.name ilike 'call%' or k.name ilike 'meeting%') loop
    for w in select r.assigned_to as id where r.assigned_to is not null union select id from client_lead(r.client_id) id where r.assigned_to is null and r.client_id is not null loop
      perform alert_add(w.id, 'soon:' || r.id || ':' || r.starts_at, 'meeting_soon', r.title || ' at ' || to_char(r.starts_at at time zone 'Europe/London', 'HH24:MI'), r.client, case when r.client_id is null then '/app/calendar' else '/app/clients/' || r.client_id || '?tab=steps' end, false, r.starts_at + interval '10 minutes', r.client_id);
    end loop;
  end loop;

  -- Shoots: 5pm the day before, and 2 hours before.
  for r in select e.*, c.name as client, (e.starts_at at time zone 'Europe/London') as at from schedule_events e join event_categories k on k.id = e.category_id left join clients c on c.id = e.client_id
      where k.name ilike '%shoot%' and ((l::time >= '17:00' and (e.starts_at at time zone 'Europe/London')::date = d + 1) or (not e.all_day and e.starts_at > p_now and e.starts_at <= p_now + interval '2 hours')) loop
    for w in
      select r.assigned_to as id where r.assigned_to is not null
      union select cs.staff_id from client_staff cs join profiles p on p.id = cs.staff_id and p.role = 'videographer' where cs.client_id = r.client_id and r.assigned_to is null
    loop
      if r.at::date = d + 1 then
        perform alert_add(w.id, 'shoot-tomorrow:' || r.id || ':' || r.starts_at, 'shoot_tomorrow', 'Shoot tomorrow' || case when r.all_day then '' else ' at ' || to_char(r.at, 'HH24:MI') end, coalesce(nullif(trim(r.location), ''), 'No address yet. Ask the client lead.'), '/app/calendar', true, r.starts_at, r.client_id);
      else
        perform alert_add(w.id, 'shoot-soon:' || r.id || ':' || r.starts_at, 'shoot_soon', 'Shoot today at ' || to_char(r.at, 'HH24:MI'), coalesce(nullif(trim(r.location), ''), 'No address yet. Ask the client lead.'), '/app/calendar', false, r.starts_at, r.client_id);
      end if;
    end loop;
    if r.at::date = d + 1 and r.client_id is not null then
      for w in select id from profiles where role = 'client' and client_id = r.client_id loop
        perform alert_add(w.id, 'shoot-tomorrow:' || r.id || ':' || r.starts_at, 'shoot_tomorrow', 'Your shoot is tomorrow' || case when r.all_day then '' else ' at ' || to_char(r.at, 'HH24:MI') end, 'See your calendar for the details.', '/app/portal/calendar', false, r.starts_at, r.client_id);
      end loop;
    end if;
  end loop;

  -- A must step that's just gone late: whoever leads the client.
  for r in select x.id, x.client_id, y.text, coalesce(cs.lead_id, null) as lead_id, c.name from client_steps x join system_steps y on y.id = x.step_id join client_stage_runs g on g.id = x.run_id join client_systems cs on cs.client_id = x.client_id join clients c on c.id = x.client_id
      where y.must and y.active and y.owner = 'lead' and g.state = 'open' and cs.ended is null and c.internal_kind is null and x.done_at is null and x.skipped_at is null and x.due_at > p_now - interval '1 day' and x.due_at <= p_now and cs.lead_id is not null loop
    perform alert_add(r.lead_id, 'step-late:' || r.id, 'step_late', 'Late: ' || r.text, r.name, '/app/clients/' || r.client_id || '?tab=steps', true, null, r.client_id);
  end loop;

  -- Mornings.
  if l::time between '08:30' and '12:00' and (s.days is null or extract(isodow from l)::smallint = any (s.days)) then
    for r in select cs.lead_id, count(*) as n from client_steps x join system_steps y on y.id = x.step_id join client_stage_runs g on g.id = x.run_id join client_systems cs on cs.client_id = x.client_id join clients c on c.id = x.client_id
        where y.active and y.owner = 'lead' and g.state = 'open' and cs.ended is null and c.internal_kind is null and x.done_at is null and x.skipped_at is null and (x.due_at at time zone 'Europe/London')::date = d and cs.lead_id is not null group by 1 loop
      perform alert_add(r.lead_id, 'steps:' || d, 'steps_today', case when r.n = 1 then '1 step due today' else r.n || ' steps due today' end, 'They''re on your dashboard, in order.', '/app/dashboard', false, (d + time '18:00') at time zone 'Europe/London');
    end loop;

    for r in select t.assigned_to, count(distinct t.video_id) as n from tasks t join profiles p on p.id = t.assigned_to and p.role = 'videographer' where t.video_id is not null and t.step is distinct from 'post' and not t.done and t.due_date = d + 1 group by 1 loop
      perform alert_add(r.assigned_to, 'due:' || d, 'videos_due', case when r.n = 1 then '1 video due tomorrow' else r.n || ' videos due tomorrow' end, 'See My work.', '/app/my-work', false, (d + time '20:00') at time zone 'Europe/London');
    end loop;

    if exists (select 1 from profiles p where p.role = 'ceo' and not exists (select 1 from notifications n where n.user_id = p.id and n.alert_key = 'morning:' || d)) then
      select count(*) filter (where x.due_at < p_now), count(*) filter (where x.due_at >= p_now and (x.due_at at time zone 'Europe/London')::date = d) into v_late, v_today
        from client_steps x join system_steps y on y.id = x.step_id join client_stage_runs g on g.id = x.run_id join client_systems cs on cs.client_id = x.client_id join clients c on c.id = x.client_id
        where y.active and y.must and g.state = 'open' and cs.ended is null and c.internal_kind is null and x.done_at is null and x.skipped_at is null;
      select (select count(*) from proposals where approval_asked_at is not null and approved_at is null and status = 'draft')
           + (select count(*) from call_reviews where points is not null and checked_at is null)
           + (select count(*) from clients c where c.lead_source like 'Website enquiry%' and c.created_at > p_now - interval '14 days' and not enquiry_answered(c.id)) into v_wait;
      v_words := array[case when v_late = 0 then 'Nothing late.' else v_late || ' late.' end,
        case when v_today = 0 then null else v_today || ' due today.' end,
        case when v_wait = 0 then 'Nobody is waiting for you.' when v_wait = 1 then '1 thing needs you.' else v_wait || ' things need you.' end];
      for w in select id from profiles where role = 'ceo' loop
        perform alert_add(w.id, 'morning:' || d, 'morning', 'Good morning', array_to_string(v_words, ' '), '/app/dashboard', false, (d + time '12:00') at time zone 'Europe/London');
      end loop;
    end if;
  end if;
end $$;

create or replace function public.alerts_tick()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alerts_due();
  update push_keys set ticked_at = now();
  perform public.alerts_ping();
end $$;

revoke all on function public.alerts_ping(), public.notifications_added(), public.alert_add(uuid, text, text, text, text, text, boolean, timestamptz, uuid), public.client_lead(uuid), public.enquiry_tell(uuid, uuid, text, text, text), public.enquiry_arrived(uuid, text, text), public.enquiry_answered(uuid), public.alerts_due(timestamptz), public.alerts_tick(),
  public.messages_alert(), public.messages_seen(), public.video_live_alert(), public.report_ready_alert(), public.video_approved_alert(), public.journey_signed_alert(), public.journey_level_alert() from public, anon, authenticated;
grant execute on function public.enquiry_arrived(uuid, text, text), public.alerts_due(timestamptz), public.enquiry_answered(uuid) to service_role;

-- Can the instant alerts and the timer be switched on here? Shown on the CEO's page.
create or replace function public.alerts_health()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_job boolean := false;
begin
  if not public.is_ceo_role() then raise exception 'Only the CEO can see this.'; end if;
  begin
    execute 'select exists (select 1 from cron.job where jobname = ''advatar-alerts'' and active)' into v_job;
  exception when others then v_job := false; end;
  select jsonb_build_object('instant', to_regnamespace('net') is not null, 'timer', v_job, 'ticked_at', (select ticked_at from push_keys), 'told_at', (select told_at from push_keys), 'ready', exists (select 1 from push_keys where site_url is not null)) into v;
  return v;
end $$;
revoke all on function public.alerts_health() from public, anon;
grant execute on function public.alerts_health() to authenticated;

-- ---------------------------------------------------------------- switching the two Supabase parts on
-- If Supabase says no, the rest still works, and VERIFY 0092 says what to click.

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
exception when others then raise notice 'pg_net is not on yet: %', sqlerrm; end $$;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron; end if;
exception when others then raise notice 'pg_cron is not on yet: %', sqlerrm; end $$;

do $$ begin
  if to_regnamespace('cron') is not null then
    execute 'select cron.schedule(''advatar-alerts'', ''*/5 * * * *'', ''select public.alerts_tick()'')';
    execute 'select cron.schedule(''advatar-alerts-tidy'', ''17 3 * * *'', ''delete from cron.job_run_details where end_time < now() - interval ''''7 days'''' and jobid in (select jobid from cron.job where jobname like ''''advatar-alerts%'''')'')';
  end if;
exception when others then raise notice 'The timer is not on yet: %', sqlerrm; end $$;

notify pgrst, 'reload schema';
