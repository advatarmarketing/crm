-- 0072 - The Professional Replier can write a new message from scratch
--
-- Besides replying to something a client sent, the team can now ask it
-- for a new message ("let Hayaat know the shoot has moved to Thursday
-- and ask for their logo"). Each saved run says which it was, so the
-- history shows "You asked for" rather than "They said".
--
-- Safe to run twice. Needs 0056.

alter table public.replier_runs add column if not exists mode text not null default 'reply';

alter table public.replier_runs drop constraint if exists replier_runs_mode_check;
alter table public.replier_runs add constraint replier_runs_mode_check check (mode in ('reply', 'compose'));
