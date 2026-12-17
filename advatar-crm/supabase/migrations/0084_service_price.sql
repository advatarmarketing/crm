-- 0084: "Your service" can show the client what they pay.
--
-- Needs 0080 (client_service).
--
-- "Your service" now looks like the proposal and, at the end, can show
-- the client how much they pay for it. That's a choice per client, made
-- by the CEO or an operations manager on the client's Package tab, and
-- it starts switched OFF: nobody sees a price until someone turns it on.
--
-- The number itself is never stored here or typed in. It's worked out
-- on the server each time from the proposal they paid, or from the
-- Payment agreement on their Info tab, and only sent to the client's
-- page while this is on.
--
-- Safe to run more than once.

alter table public.client_service
  add column if not exists show_price boolean not null default false;

comment on column public.client_service.show_price is
  'Show the client what they pay, at the end of "Your service". Off by default.';
