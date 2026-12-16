-- 0077 - Website & CRM Builder, step 4: leads from client sites and CRMs
--
-- Every site and CRM the builder makes gets its own private key. With it,
-- the site sends each enquiry (and the CRM each new lead, status change
-- and sale) to the Advatar CRM, where it shows on that client's page
-- under Leads: the list, monthly totals, where they came from, and the
-- commission owed on sales from Advatar's own leads.
--
-- 1. build_sites: the key (only a fingerprint of it is kept) and whether
--    the CEO is told about each new lead.
-- 2. client_leads + client_lead_events: the leads and what happened to
--    them.
-- 3. build_ingest_hits: a per-site limit on how often a site can send.
--
-- Who can see leads: the CEO, and an operations manager on that client
-- (the same people who manage the client). Only the server writes them.
-- Safe to run twice. Needs 0029 (can_manage_client) and 0076.

-- =================================================================
-- 1. Each site's key
-- =================================================================

alter table public.build_sites add column if not exists ingest_key_hash text;
alter table public.build_sites add column if not exists ingest_key_hint text;
alter table public.build_sites add column if not exists ingest_key_at timestamptz;
alter table public.build_sites add column if not exists notify_leads boolean not null default true;

create unique index if not exists build_sites_ingest_key on public.build_sites (ingest_key_hash) where ingest_key_hash is not null;

-- =================================================================
-- 2. Leads
-- =================================================================

create table if not exists public.client_leads (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients(id) on delete cascade,
  site_id         uuid references public.build_sites(id) on delete set null,
  external_id     text not null check (char_length(external_id) between 1 and 200),
  name            text check (name is null or char_length(name) <= 200),
  email           text check (email is null or char_length(email) <= 320),
  phone           text check (phone is null or char_length(phone) <= 50),
  source          text check (source is null or char_length(source) <= 100),
  utm_source      text check (utm_source is null or char_length(utm_source) <= 200),
  utm_medium      text check (utm_medium is null or char_length(utm_medium) <= 200),
  utm_campaign    text check (utm_campaign is null or char_length(utm_campaign) <= 200),
  page            text check (page is null or char_length(page) <= 500),
  message         text check (message is null or char_length(message) <= 5000),
  status          text not null default 'new' check (status in ('new', 'contacted', 'booked', 'won', 'lost')),
  value           numeric(12, 2) check (value is null or value >= 0),
  currency        text not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  -- A lead Advatar brought in directly (its ads or content), for commission.
  from_advatar    boolean not null default false,
  won_at          timestamptz,
  -- The payload as sent, kept 30 days for checking, then cleared.
  raw             jsonb,
  lead_at         timestamptz not null default now(),
  received_at     timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (site_id, external_id)
);

create index if not exists client_leads_client on public.client_leads (client_id, lead_at desc);

drop trigger if exists client_leads_updated_at on public.client_leads;
create trigger client_leads_updated_at
  before update on public.client_leads
  for each row execute function public.set_updated_at();

create table if not exists public.client_lead_events (
  id        bigserial primary key,
  lead_id   uuid not null references public.client_leads(id) on delete cascade,
  kind      text not null check (kind in ('created', 'status', 'sale', 'updated')),
  status    text,
  value     numeric(12, 2),
  at        timestamptz not null default now()
);

create index if not exists client_lead_events_lead on public.client_lead_events (lead_id, id);

-- =================================================================
-- 3. Sending limit
-- =================================================================

create table if not exists public.build_ingest_hits (
  site_id   uuid not null references public.build_sites(id) on delete cascade,
  at        timestamptz not null default now()
);

create index if not exists build_ingest_hits_site on public.build_ingest_hits (site_id, at desc);

-- =================================================================
-- Access
-- =================================================================

alter table public.client_leads enable row level security;
alter table public.client_lead_events enable row level security;
alter table public.build_ingest_hits enable row level security;

drop policy if exists "client_leads: management reads" on public.client_leads;
create policy "client_leads: management reads" on public.client_leads
  for select using (public.can_manage_client(client_id));

drop policy if exists "client_lead_events: management reads" on public.client_lead_events;
create policy "client_lead_events: management reads" on public.client_lead_events
  for select using (exists (select 1 from public.client_leads l where l.id = lead_id and public.can_manage_client(l.client_id)));

-- No policy on build_ingest_hits: only the server uses it.

revoke all on public.client_leads, public.client_lead_events, public.build_ingest_hits from anon;
grant select on public.client_leads, public.client_lead_events to authenticated;
grant all on public.client_leads, public.client_lead_events, public.build_ingest_hits to service_role;
grant usage on sequence public.client_lead_events_id_seq to service_role;
