-- 0075 - Website & CRM Builder, step 1: template gallery and briefs
--
-- The CEO picks a template (website, CRM, or both), fills in a brief,
-- asks the builder what else it needs to know, and gets a ready-made
-- build instruction. Building and hosting automatically come in a later
-- step; nothing here talks to GitHub or Vercel yet.
--
-- 1. build_templates: the gallery. Only templates whose licence allows
--    client work (MIT, Apache-2.0, BSD, ISC) can be added; the check
--    constraint refuses anything else.
-- 2. build_projects: one row per website/CRM being made for a client,
--    holding the brief, the builder's questions and their answers.
--
-- CEO only. Safe to run twice. Needs 0002 (set_updated_at) and 0024
-- (is_ceo_role).

-- =================================================================
-- 1. The template gallery
-- =================================================================

create table if not exists public.build_templates (
  id            text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  kind          text not null check (kind in ('website', 'crm', 'both')),
  name          text not null check (char_length(name) between 1 and 80),
  summary       text not null,
  best_for      text,
  source_repo   text not null check (source_repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  licence       text not null check (licence in ('MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC')),
  licence_note  text,
  framework     text,
  features      text[] not null default '{}',
  preview_url   text check (preview_url is null or preview_url like 'https://%'),
  active        boolean not null default true,
  sort          integer not null default 100,
  created_at    timestamptz not null default now()
);

alter table public.build_templates enable row level security;

drop policy if exists "build_templates: ceo" on public.build_templates;
create policy "build_templates: ceo"
  on public.build_templates for all
  using (public.is_ceo_role())
  with check (public.is_ceo_role());

revoke all on public.build_templates from anon;
grant select, insert, update, delete on public.build_templates to authenticated;

-- The starting set. Every one was checked: the licence file in each is
-- MIT, which allows building paid client work on it as long as the
-- licence file stays in the code. Run again to refresh the wording.
insert into public.build_templates (id, kind, name, summary, best_for, source_repo, licence, licence_note, framework, features, preview_url, sort) values
  ('astrowind', 'website', 'AstroWind',
   'A polished all-round business website with lots of ready-made sections: home, services, pricing, about, blog and contact.',
   'Most service businesses', 'arthelokyo/astrowind', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Astro + Tailwind', '{"Many ready-made sections","Blog","Very fast","Search-engine ready","Dark mode"}',
   'https://astrowind.vercel.app', 10),
  ('bigspring', 'website', 'Bigspring',
   'A clean services or agency site with features, pricing, FAQ, blog and contact pages.',
   'Agencies, consultants, B2B services', 'themefisher/bigspring-light-nextjs', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Next.js + Tailwind', '{"Pricing page","FAQ","Blog","Contact form","Fast"}',
   'https://bigspring-light-nextjs.vercel.app', 20),
  ('astro-landing', 'website', 'Simple landing page',
   'A one-page site: headline, benefits, reviews and one clear call to action. Quick to build, ideal for one offer or ad traffic.',
   'One offer, ad campaigns', 'mhyfritz/astro-landing-page', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Astro + Tailwind', '{"One page","Built for ads","Very fast"}',
   null, 30),
  ('personal-brand', 'website', 'Personal brand',
   'A sleek one-page profile for a founder, coach or creator: story, work, projects and contact.',
   'Founders, coaches, creators', 'dillionverma/portfolio', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Next.js + shadcn/ui', '{"One page","Smooth animations","Easy to edit"}',
   null, 40),
  ('content-blog', 'website', 'Content & blog',
   'A fast blog-first site for businesses that publish articles, guides or news, with tags, search and a newsletter sign-up.',
   'Businesses that post articles', 'timlrx/tailwind-nextjs-starter-blog', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Next.js + Tailwind', '{"Blog","Search","Tags","Newsletter sign-up"}',
   null, 50),
  ('online-shop', 'website', 'Online shop',
   'A fast online shop with product pages, search and a basket. Stock and payments run through Shopify.',
   'Selling products online', 'vercel/commerce', 'MIT', 'Free for client work. Keep the licence file in the code. Needs a Shopify store.',
   'Next.js', '{"Product pages","Basket","Search","Shopify"}',
   null, 60),
  ('saas-starter', 'both', 'Website + client login with payments',
   'A marketing site plus a logged-in area with team accounts and Stripe subscriptions. A good base for memberships or paid portals.',
   'Memberships, paid portals', 'nextjs/saas-starter', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Next.js + Postgres + Stripe', '{"Logins","Subscriptions","Team accounts","Dashboard"}',
   'https://next-saas-start.vercel.app', 70),
  ('saas-stripe', 'both', 'Website + dashboard',
   'Landing page, pricing, blog and docs, plus a user dashboard with Stripe billing and an admin area.',
   'Online services with accounts', 'mickasmt/next-saas-stripe-starter', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'Next.js + Postgres + Stripe', '{"Logins","Billing","Admin area","Blog"}',
   null, 80),
  ('atomic-crm', 'crm', 'Atomic CRM',
   'A full CRM: contacts, companies, a deals board, tasks, notes and a clean dashboard. Runs on Supabase, like the Advatar CRM.',
   'Most client CRMs', 'marmelab/atomic-crm', 'MIT', 'Free for client work. Keep the licence file in the code.',
   'React + Supabase', '{"Contacts","Deals board","Tasks","Notes","Dashboard"}',
   'https://marmelab.com/atomic-crm-demo', 90),
  ('custom-crm', 'crm', 'Custom CRM foundation',
   'A solid app base with logins, a database and a dashboard, for a CRM built exactly around the client''s own process.',
   'Unusual processes', 'ixartz/Next-js-Boilerplate', 'MIT', 'Free for client work. Keep the licence file in the code. Uses Clerk for logins (free to start).',
   'Next.js + Postgres', '{"Logins","Database","Dashboard","Tested"}',
   'https://demo.nextjs-boilerplate.com', 100)
on conflict (id) do update set
  kind = excluded.kind, name = excluded.name, summary = excluded.summary, best_for = excluded.best_for,
  source_repo = excluded.source_repo, licence = excluded.licence, licence_note = excluded.licence_note,
  framework = excluded.framework, features = excluded.features, preview_url = excluded.preview_url, sort = excluded.sort;

-- =================================================================
-- 2. Builds (one per website/CRM being made)
-- =================================================================

create table if not exists public.build_projects (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid references public.clients(id) on delete set null,
  name               text not null check (char_length(name) between 1 and 120),
  kind               text not null check (kind in ('website', 'crm', 'both')),
  template_id        text references public.build_templates(id) on delete set null,
  -- For "both" made from two templates: the CRM one.
  crm_template_id    text references public.build_templates(id) on delete set null,
  status             text not null default 'draft'
                     check (status in ('draft', 'needs_info', 'ready', 'building', 'live', 'failed', 'archived')),
  brief              jsonb not null default '{}'::jsonb,
  notes              text check (notes is null or char_length(notes) <= 8000),
  -- The builder's questions: [{id, question, why, type, choices, answer}]
  questions          jsonb not null default '[]'::jsonb,
  plan_summary       text,
  readiness          integer check (readiness is null or readiness between 0 and 100),
  checked_at         timestamptz,
  -- Filled in when building arrives (a later step).
  repo_full_name     text,
  vercel_project_id  text,
  live_url           text,
  preview_url        text,
  custom_domain      text,
  created_by         uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists build_projects_client on public.build_projects (client_id);
create index if not exists build_projects_updated on public.build_projects (updated_at desc);

drop trigger if exists build_projects_updated_at on public.build_projects;
create trigger build_projects_updated_at
  before update on public.build_projects
  for each row execute function public.set_updated_at();

alter table public.build_projects enable row level security;

drop policy if exists "build_projects: ceo" on public.build_projects;
create policy "build_projects: ceo"
  on public.build_projects for all
  using (public.is_ceo_role())
  with check (public.is_ceo_role());

revoke all on public.build_projects from anon;
grant select, insert, update, delete on public.build_projects to authenticated;
