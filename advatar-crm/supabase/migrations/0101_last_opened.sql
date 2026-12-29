-- 0101: "last opened" is when they opened the app themselves.
--
-- "See their CRM" signs in as that person behind the scenes, so their
-- sign-in date moved every time somebody looked. Nothing reads that date
-- any more. The app notes down a real visit instead, for every login, and
-- never when somebody else is only looking.
--
-- The same goes for the "They have logged in" step and the "hasn't opened
-- their app for 3 weeks" warning.
--
-- Safe to run more than once. Needs 0095 and 0100.

create or replace function public.app_opened() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid()) then return; end if;
  insert into app_opens (user_id) values (auth.uid())
    on conflict (user_id) do update set opened_at = now() where app_opens.opened_at < now() - interval '5 minutes';
end $$;

-- Two long functions, one line changed in each.
do $do$
declare f text; was text; begin
  f := pg_get_functiondef((select oid from pg_proc where proname = 'system_auto' and pronamespace = 'public'::regnamespace));
  if f like '%last_sign_in_at%' then
    was := f;
    f := replace(f, 'min(u.last_sign_in_at) into n, t from profiles p join auth.users u on u.id = p.id where',
      'min(least(p.tour_seen_at, o.opened_at)) into n, t from profiles p join auth.users u on u.id = p.id left join app_opens o on o.user_id = p.id where');
    if f = was then raise exception 'Nothing was changed. The step check is not the one this expects, so send this line to Claude.'; end if;
    execute f;
  end if;

  f := pg_get_functiondef((select oid from pg_proc where proname = 'happy_due' and pronamespace = 'public'::regnamespace));
  if f like '%last_sign_in_at%' then
    was := f;
    f := replace(f, 'u.last_sign_in_at', 'p.tour_seen_at');
    f := replace(f, 'They''''ve never opened their app.', 'We haven''''t seen them open their app yet.');
    if f = was or f like '%last_sign_in_at%' then raise exception 'Nothing was changed. Run 0095 again first, then this one.'; end if;
    execute f;
  end if;
end $do$;
