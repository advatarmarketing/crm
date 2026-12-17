-- 0085: Builder for big apps, and business numbers from client apps.
--
-- Needs 0075, 0076, 0078 and 0079 (the Builder and website numbers).
--
-- 1. A new kind of build: "Website + CRM in one app, with logins"
--    (kind 'app'), e.g. an online school with a public website, a
--    manager's area, teachers' and students' logins, all in one app.
--    It's built with Claude Code, step by step.
-- 2. build_sites.has_crm: this site is also the client's CRM (it holds
--    their leads and logins), so the Website tab shows it as both.
-- 3. site_metrics: daily business totals a client's app sends us, e.g.
--    "students enrolled: 42", "lessons taught: 118", "fees collected:
--    £3,200". Totals only: never a name, email or anything about one
--    person. Only the app (with its private key, through the server)
--    can write them; the CEO and the operations managers on the client
--    can read them.
--
-- Safe to run more than once.

-- 1. The new kind
alter table public.build_projects drop constraint if exists build_projects_kind_check;
alter table public.build_projects add constraint build_projects_kind_check
  check (kind in ('website', 'crm', 'both', 'app'));

-- 2. A site that is also the CRM
alter table public.build_sites add column if not exists has_crm boolean not null default false;
comment on column public.build_sites.has_crm is
  'This site is also the client''s CRM (a website + CRM in one app, kind ''app'').';

-- 3. Business numbers
create table if not exists public.site_metrics (
  site_id     uuid not null references public.build_sites(id) on delete cascade,
  day         date not null,
  key         text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label       text check (label is null or char_length(label) <= 60),
  value       numeric not null check (value >= 0 and value < 1000000000),
  unit        text not null default 'count' check (unit in ('count', 'money', 'hours', 'percent')),
  currency    text check (currency is null or currency ~ '^[A-Z]{3}$'),
  updated_at  timestamptz not null default now(),
  primary key (site_id, day, key)
);

create index if not exists site_metrics_day on public.site_metrics (site_id, day desc);

alter table public.site_metrics enable row level security;

drop policy if exists "site_metrics: management reads" on public.site_metrics;
create policy "site_metrics: management reads" on public.site_metrics
  for select using (exists (
    select 1 from public.build_sites s join public.build_projects p on p.id = s.project_id
    where s.id = site_id and p.client_id is not null and public.can_manage_client(p.client_id)
  ));

-- Only the server (with the app's key checked) writes them.
revoke all on public.site_metrics from anon;
revoke all on public.site_metrics from authenticated;
grant select on public.site_metrics to authenticated;
grant all on public.site_metrics to service_role;

comment on table public.site_metrics is
  'Daily business totals a client''s app sends (POST /api/ingest/v1/metrics). Totals only, no personal data.';
