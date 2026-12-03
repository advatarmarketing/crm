-- 0064 - Sending a performance report to the client
--
-- A report is made, read over (and its words changed if need be), then
-- sent to the client by someone on the team. Sending emails it and
-- puts it in their portal, under Content Hub. Until then it is the
-- team's alone, as before.
--
-- Safe to run twice. Needs 0046.

alter table public.performance_reports
  add column if not exists sent_at timestamptz,
  add column if not exists sent_to text check (sent_to is null or char_length(sent_to) <= 1000),
  add column if not exists sent_by uuid references public.profiles (id) on delete set null,
  add column if not exists edited_at timestamptz;

-- The client reads their own reports once they have been sent, and
-- nothing else; they never change them.
drop policy if exists "performance_reports: client reads sent" on public.performance_reports;
create policy "performance_reports: client reads sent" on public.performance_reports
  for select using (
    public.current_role() = 'client'
    and sent_at is not null
    and client_id = public.current_client_id()
  );
