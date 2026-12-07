-- 0071 - How often each client's social numbers are refreshed
--
-- Until now every client with a profile link was read every day at 5pm.
-- Now each client has its own setting, on its Performance tab next to
-- Refresh now:
--   empty (the default)  only when the team presses Refresh now
--   1                    every day, at the 5pm update
--   2, 3, 7 ...          every that many days, counted from the last
--                        reading (Refresh now counts too)
--
-- The team on the client can change it (the app checks that, then saves
-- with the service key).
--
-- Safe to run twice. Needs 0052.

alter table public.clients add column if not exists social_refresh_days integer;

alter table public.clients drop constraint if exists clients_social_refresh_days_range;
alter table public.clients add constraint clients_social_refresh_days_range
  check (social_refresh_days is null or social_refresh_days between 1 and 60);
