import { StepsTab } from "@/components/system/StepsTab";
import { loadClientSystem } from "@/lib/system";
import { HappyPanel } from "@/components/happy/HappyPanel";
import { loadHappy } from "@/lib/happy/load";
import { requestOrigin } from "@/lib/proposals/origin";
import { SalesPanel } from "@/components/sales/SalesPanel";
import { loadSales } from "@/lib/sales/load";
import { WelcomePanel } from "@/components/welcome/WelcomePanel";
import { DeliveredCard } from "@/components/welcome/DeliveredCard";
import { loadWelcome } from "@/lib/welcome/load";
import { loadDelivered } from "@/lib/delivered";
import { loadVariety } from "@/lib/variety";
import { todayKey } from "@/lib/videos";
import { early } from "@/lib/early";
import { notFound } from "next/navigation";
import { ClientFilesTab } from "@/components/uploads/ClientFilesTab";
import { loadAssets } from "@/lib/uploads";
import { documentSection } from "@/lib/files";
import { loadMyAccess } from "@/lib/team-access";
import { clientGaps, planGaps, type Gap } from "@/lib/onboarding/gaps";
import type { PlannerContent } from "@/lib/planner/content";
import { createClient } from "@/lib/supabase/server";
import { ClientDetailTabs } from "@/components/ClientDetailTabs";
import { ClientLeadsPanel } from "@/components/leads/ClientLeadsPanel";
import type { LeadRow } from "@/lib/leads";
import { SalesServicePanel } from "@/components/extra/SalesServicePanel";
import { loadSalesService } from "@/lib/extra/load";
import { WebsitePanel } from "@/components/website/WebsitePanel";
import { loadWebsite } from "@/lib/site-analytics";
import { SeoPanel } from "@/components/seo/SeoPanel";
import { loadSeo } from "@/lib/seo/view";
import { trackerTag } from "@/lib/builder/manual";
import { siteUrl } from "@/lib/site-url";
import { ClientWebsiteTab, type WebsiteSubTab } from "@/components/website/ClientWebsiteTab";
import { loadClientWebsite } from "@/lib/client-website";
import { loadView } from "@/lib/builder/jobs";
import type { SiteView } from "@/lib/builder/jobs";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadClientService } from "@/lib/proposals/service";
import { ServiceBreakdown } from "@/components/proposals/ServiceBreakdown";
import { ServiceSetup, type SetupOption } from "@/components/service/ServiceSetup";
import { loadService, serviceOptions, suggestFor } from "@/lib/client-service";
import { credentialsKeyProblem, currentKeyId, suggestKey } from "@/lib/credentials";
import type { CredentialSummary } from "./credential-actions";
import { packageFromRow, type ClientPackage, type PackagePreset } from "@/lib/packages";
import type { AssignedTeamMember, AssignableProfile } from "@/components/AssignedTeamPanel";
import type { BrandKit } from "@/components/BrandKitPanel";
import type { TeamMessage } from "@/components/ClientTeamThread";
import { loadDashboard } from "@/lib/social/dashboard";
import { loadTeamSide } from "@/lib/social/team";
import { parseRange } from "@/lib/social";
import { SocialDashboard } from "@/components/social/SocialDashboard";
import { ClientWorkDashboard } from "@/components/clientwork/ClientWorkDashboard";
import { ScriptsPanel } from "@/components/clientwork/ScriptsPanel";
import { loadClientWork } from "@/lib/client-work";
import { loadScripts } from "@/lib/scripts";

// "Run audit now" on the Search & SEO tab checks the whole site (0082).
export const maxDuration = 300;

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: {
    tab?: string;
    added?: string;
    missing?: string;
    range?: string;
    wr?: string;
    ws?: string;
    ss?: string;
    sr?: string;
    wt?: string;
  };
}) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: client },
    { data: documents },
    { data: finance },
    { data: assignments },
    { data: assignableProfiles },
    { data: invoices },
    { data: meetings },
    { data: activity },
    { data: checklist },
    { data: templates },
    { data: brandKit },
    { data: teamMessages },
    { data: allProfiles },
    { data: credentialRows, error: credentialsError },
    { data: packageRow, error: packageError },
    { data: presetRows },
    { data: accountRow, error: accountError },
    { data: plannerRow },
    { data: clientLogins },
  ] = await Promise.all([
      supabase.from("clients").select("*").eq("id", params.id).single(),
      supabase
        .from("documents")
        .select("*")
        .eq("client_id", params.id)
        .order("created_at", { ascending: false }),
      // ceo-only under RLS — `finance` is null for anyone else.
      supabase
        .from("client_finance")
        .select("monthly_value, billing_amount, billing_frequency, billing_notes")
        .eq("client_id", params.id)
        .maybeSingle(),
      // client_staff: ceo/staff full access (Phase 3) — a
      // videographer never reaches this page anyway (see the note in
      // AssignedTeamPanel.tsx), so this query is never even attempted
      // by anyone whose RLS would return something different.
      supabase
        .from("client_staff")
        .select("staff_id, role_on_client, profiles(full_name, role, phone)")
        .eq("client_id", params.id),
      // Everyone on the team, not just staff and videographers.
      // Operations managers were missing, which mattered more than it
      // looks: since 0024 an operations manager only sees the clients
      // they are ON, so leaving them out of this list meant there was
      // no way to give one a client at all. CEOs are here too, so the
      // account lead can be recorded — their access doesn't depend on
      // it (is_ceo_role() in 0024 sees everything regardless), but who
      // owns the relationship is worth writing down.
      supabase
        .from("profiles")
        .select("id, full_name, role")
        .in("role", ["ceo", "operations_manager", "staff", "videographer"])
        .order("full_name"),
      // Phase 14. "invoices: management full access"
      // (0011_invoices_finance.sql) means this comes back empty for
      // staff and videographers rather than erroring, so the finance
      // section below simply doesn't render for them — same pattern as
      // the client_finance query above.
      supabase
        .from("invoices")
        .select("id, client_id, number, service, amount, invoice_date, due_date, paid_at, status")
        .eq("client_id", params.id)
        .order("invoice_date", { ascending: false, nullsFirst: false }),
      // Phase 15: meetings attached to this client, whether they
      // arrived through the webhook or were attached by hand.
      supabase
        .from("fathom_calls")
        .select("id, title, meeting_url, summary, received_at, source")
        .eq("client_id", params.id)
        .order("received_at", { ascending: false, nullsFirst: false }),
      // Newest 50 timeline entries. Capped rather than unbounded
      // because this grows forever and nobody scrolls past the first
      // screenful of history on a page they opened to do something
      // else.
      supabase
        .from("client_activity")
        .select("id, kind, summary, created_at, profiles(full_name)")
        .eq("client_id", params.id)
        .order("created_at", { ascending: false })
        .limit(50),
      // Phase 17: onboarding checklist, created automatically when a
      // client becomes Active (0014_onboarding_templates.sql).
      supabase
        .from("client_checklist_items")
        .select("id, label, done, position")
        .eq("client_id", params.id)
        .order("position"),
      supabase.from("task_templates").select("id, name").order("name"),
      supabase.from("client_brand_kits").select("*").eq("client_id", params.id).maybeSingle(),
      supabase
        .from("client_team_messages")
        .select("id, body, created_at, author_id")
        .eq("client_id", params.id)
        .order("created_at", { ascending: true }),
      // Names for the team thread. assignableProfiles above is only
      // staff and videographers, and a CEO or ops manager posting here
      // would otherwise show as "Someone".
      supabase.from("profiles").select("id, full_name, role"),
      // 0039. Its own query rather than part of anything above, so
      // that a database where 0039 has not been run yet reports
      // "Passwords aren't switched on" on that one tab instead of
      // taking the whole client page down with it.
      //
      // The ciphertext is selected but never passed on: the page
      // needs to know whether a password is saved and which key it
      // was saved with, and the browser needs neither the password
      // nor its encrypted form. See the mapping below.
      supabase
        .from("client_credentials")
        .select("id, platform, label, username, url, secret_cipher, notes_cipher, key_id, updated_at")
        .eq("client_id", params.id)
        .order("platform"),
      // 0041. Their own queries for the same reason: before the
      // migration they fail, and only the Package tab says so.
      supabase.from("client_packages").select("*").eq("client_id", params.id).maybeSingle(),
      // Management only under RLS — empty for staff, who never edit.
      supabase.from("package_presets").select("*").order("name"),
      // 0043 — management only under RLS.
      supabase.from("client_accounts").select("payment_day, note").eq("client_id", params.id).maybeSingle(),
      // For the "Still to fill in" list on the Info tab.
      supabase.from("planners").select("content").eq("client_id", params.id).maybeSingle(),
      supabase.from("profiles").select("id").eq("role", "client").eq("client_id", params.id).limit(1),
    ]);

  // A missing client here means either it doesn't exist, or RLS
  // filtered it out for this session (e.g. a videographer not
  // assigned to it) — both cases should look like "not found", not
  // leak which one it was.
  if (!client) {
    notFound();
  }

  type AssignmentRow = { staff_id: string; role_on_client: string | null; profiles: { full_name: string | null; role: string; phone: string | null } | null };
  const assignmentRows = (assignments ?? []) as unknown as AssignmentRow[];
  const teamMembers: AssignedTeamMember[] = assignmentRows.map((a) => ({
    staffId: a.staff_id,
    fullName: a.profiles?.full_name ?? null,
    role: a.profiles?.role ?? "staff",
    roleOnClient: a.role_on_client,
    phone: a.profiles?.phone ?? null,
  }));

  type ActivityRow = {
    id: string;
    kind: string;
    summary: string;
    created_at: string;
    profiles: { full_name: string | null } | null;
  };
  const activityEntries = ((activity ?? []) as unknown as ActivityRow[]).map((a) => ({
    id: a.id,
    kind: a.kind,
    summary: a.summary,
    created_at: a.created_at,
    actorName: a.profiles?.full_name ?? null,
  }));

  const nameById = new Map(
    ((allProfiles ?? []) as unknown as { id: string; full_name: string | null }[]).map((p) => [
      p.id,
      p.full_name?.trim() || null,
    ])
  );

  const teamThread: TeamMessage[] = ((teamMessages ?? []) as unknown as TeamMessage[]).map((m) => ({
    ...m,
    authorName: m.author_id ? nameById.get(m.author_id) ?? null : null,
  }));

  const assignable: AssignableProfile[] = (assignableProfiles ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    role: p.role,
  }));

  // Who may change the assignments, and over whom.
  //
  // 0024 narrowed `client_staff` writes to the CEO so an operations
  // manager could not hand themselves a client. 0027 gives them back
  // the everyday half of the job: they may add and remove staff and
  // videographers on a client they already run, but not themselves,
  // another manager, or the CEO.
  //
  // This mirrors that split rather than enforcing it — the database
  // refuses the write either way. Rendering a name they cannot assign
  // would just produce a row-level-security error on the first click.
  const callerRole = ((allProfiles ?? []) as unknown as { id: string; role?: string }[]).find(
    (p) => p.id === user?.id
  )?.role;

  const canAssign = callerRole === "ceo" || callerRole === "operations_manager";

  // Mirrors client_credentials' policies in 0039. The database is
  // what actually enforces this — a videographer gets an empty list
  // and a refused write whatever this says — but there is no sense
  // showing somebody a tab that will always be empty for them.
  // 0044: for staff, the CEO's switches on Team access decide.
  // Everything the tabs below need, all asked for at once: one after
  // another they were over 30 trips to the database for one page.
  const cid = (client as unknown as { id: string }).id;
  const seesResults = canAssign || callerRole === "staff";
  const leadCols = "id, external_id, name, email, phone, source, utm_source, utm_medium, status, value, currency, from_advatar, won_at, lead_at, message, site_id";
  const readLeads = (cols: string) =>
    (supabase as any).from("client_leads").select(cols).eq("client_id", cid).order("lead_at", { ascending: false }).limit(500);
  const soon = {
    access: early(user ? loadMyAccess(supabase, user.id, callerRole) : Promise.resolve(null)),
    service: early(loadClientService(cid)),
    // stage arrives with 0079, test leads and existing customers with 0096; without them, load the rest.
    leads: canAssign ? early<{ data: unknown[] | null; error: unknown }>(readLeads(`${leadCols}, stage, is_test, existing_customer`)) : null,
    sites: canAssign ? early<{ data: unknown[] | null }>((createAdminClient() as any).from("build_sites").select("*, build_projects!inner(client_id)").eq("build_projects.client_id", cid)) : null,
    // What they agreed when they paid: for our share of their sales.
    paid: canAssign ? early<{ data: { content: unknown }[] | null }>((createAdminClient() as any).from("proposals").select("content").eq("client_id", cid).not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(1)) : null,
    visitors: early(canAssign ? loadWebsite(supabase, cid, { range: searchParams?.wr, site: searchParams?.ws }).catch(() => null) : Promise.resolve(null)),
    seo: early(canAssign ? loadSeo(supabase, cid, { site: searchParams?.ss, range: searchParams?.sr }).catch(() => null) : Promise.resolve(null)),
    website: canAssign ? early(loadClientWebsite(cid)) : null,
    view: early(loadService(cid, { story: true })),
    options: early(canAssign ? serviceOptions(supabase).catch(() => ({ proposals: [], templates: [] })) : Promise.resolve({ proposals: [], templates: [] })),
    results: seesResults ? early(loadDashboard(supabase, cid, parseRange(searchParams?.range))) : null,
    team: seesResults ? early(loadTeamSide(supabase, cid)) : null,
    work: early(
      Promise.all([
        loadClientWork(supabase, cid),
        loadScripts(supabase, cid),
        loadDelivered(supabase, cid).catch(() => null),
        loadVariety(supabase, cid, todayKey()).catch(() => []),
      ])
    ),
    system: early((client as { internal_kind?: string | null }).internal_kind ? Promise.resolve(null) : loadClientSystem(supabase, cid, callerRole ?? "")),
    files: canAssign ? early(loadAssets(supabase, { clientId: cid })) : null,
  };
  const myAccess = await soon.access;
  const canSeeCredentials =
    callerRole === "ceo" || callerRole === "operations_manager" || (callerRole === "staff" && !!myAccess?.logins);
  const canSeeDocuments = callerRole !== "staff" || !!myAccess?.contracts;

  // What is still missing for this client (lib/onboarding/gaps.ts).
  const gaps: Gap[] = [
    ...clientGaps(
      { contact_name: (client as { contact_name?: string | null } | null)?.contact_name ?? null, contact_email: (client as { contact_email?: string | null } | null)?.contact_email ?? null },
      Boolean(packageRow) || Boolean(packageError),
      ((clientLogins ?? []) as unknown[]).length > 0
    ),
    ...planGaps(((plannerRow as { content?: PlannerContent } | null)?.content ?? null) as PlannerContent | null),
  ];

  const keyId = currentKeyId();

  const credentials: CredentialSummary[] = (
    (credentialRows ?? []) as unknown as {
      id: string;
      platform: string;
      label: string | null;
      username: string | null;
      url: string | null;
      secret_cipher: string | null;
      notes_cipher: string | null;
      key_id: string | null;
      updated_at: string;
    }[]
  ).map((row) => ({
    id: row.id,
    platform: row.platform,
    label: row.label,
    username: row.username,
    url: row.url,
    hasPassword: Boolean(row.secret_cipher),
    hasNotes: Boolean(row.notes_cipher),
    // Saved under a key that is no longer the one in Vercel, so it
    // cannot be unlocked and needs typing in again. Only worth
    // flagging when there is something to unlock.
    staleKey: Boolean(
      (row.secret_cipher || row.notes_cipher) && keyId && row.key_id && row.key_id !== keyId
    ),
    updatedAt: row.updated_at,
  }));

  const clientPackage: ClientPackage | null = packageRow
    ? {
        ...packageFromRow(packageRow as Record<string, unknown>),
        client_id: params.id,
        preset_id: (packageRow as { preset_id?: string | null }).preset_id ?? null,
        updated_at: (packageRow as { updated_at?: string | null }).updated_at ?? null,
      }
    : null;
  const presets: PackagePreset[] = ((presetRows ?? []) as Record<string, unknown>[]).map((row) => ({
    ...packageFromRow(row),
    id: String(row.id),
    name: String(row.name),
  }));

  const assignableHere =
    callerRole === "ceo"
      ? assignable
      : assignable.filter((p) => p.id !== user?.id && (p.role === "staff" || p.role === "videographer"));

  // The client's social results, shown on the Performance tab. Only
  // loaded for the people who can open that tab.
  const showsPerformance = callerRole === "ceo" || callerRole === "operations_manager" || callerRole === "staff";
  const socialRange = parseRange(searchParams?.range);
  // What they signed up for, if they came through a proposal. The
  // client was loaded under the viewer's own rules above, so the
  // service-key read only ever shows a client they can already see.
  const service = await soon.service;

  // 0077: leads their website or CRM sends in. For the people who manage
  // the client (the database only shows them to those people anyway).
  let leadsPanel: React.ReactNode = null;
  const leadsClientId = (client as unknown as { id: string }).id;
  if (canAssign) {
    let { data: leadRows, error: leadsError } = (await soon.leads) ?? { data: null, error: true };
    if (leadsError) ({ data: leadRows, error: leadsError } = await readLeads(`${leadCols}, stage`));
    if (leadsError) ({ data: leadRows, error: leadsError } = await readLeads(leadCols));
    if (!leadsError) {
      const siteRows = (await soon.sites)?.data;
      const sitesHere = (siteRows ?? []) as { id: string; ingest_key_hash: string | null; lead_link?: string | null }[];
      const leadLinks = Object.fromEntries(sitesHere.filter((x) => x.lead_link).map((x) => [x.id, x.lead_link as string]));
      if ((leadRows ?? []).length || sitesHere.length) {
        const paid = (await soon.paid)?.data;
        const commission = (paid?.[0]?.content as { commission?: { enabled?: boolean; salePct?: number } } | undefined)?.commission;
        leadsPanel = (
          <ClientLeadsPanel
            leads={(leadRows ?? []) as LeadRow[]}
            // What we earn is the CEO's to see, nobody else's.
            salePct={callerRole === "ceo" && commission?.enabled && Number(commission.salePct) > 0 ? Number(commission.salePct) : null}
            connected={sitesHere.some((x) => !!x.ingest_key_hash)}
            leadLinks={leadLinks}
          />
        );
      }
    }
  }
  // 0079: visitors to their website (CEO and operations managers).
  let visitorsPanel: React.ReactNode = null;
  if (canAssign) {
    const web = await soon.visitors;
    if (web) visitorsPanel = <WebsitePanel data={web} basePath={`/app/clients/${leadsClientId}?tab=website&wt=visitors`} trackerTag={trackerTag(siteUrl(), web.site.publicId)} />;
  }
  // 0082: Google search, the SEO score and site health (CEO and operations managers).
  let seoPanel: React.ReactNode = null;
  if (canAssign) {
    const seo = await soon.seo;
    if (seo) seoPanel = <SeoPanel data={seo} clientId={leadsClientId} basePath={`/app/clients/${leadsClientId}?tab=website&wt=seo`} isCeo={callerRole === "ceo"} />;
  }
  // Phase 3: one Website tab for their website and CRM — connecting it,
  // and the visitors, leads and search panels above as its sub-tabs.
  // Old links (?tab=leads, ?tab=seo, the visitors range) still land on
  // the right sub-tab.
  const oldTab = searchParams?.tab;
  const askedSub: WebsiteSubTab =
    searchParams?.wt === "visitors" || searchParams?.wt === "leads" || searchParams?.wt === "seo" || searchParams?.wt === "overview"
      ? searchParams.wt
      : oldTab === "leads"
        ? "leads"
        : oldTab === "seo" || searchParams?.ss || searchParams?.sr
          ? "seo"
          : searchParams?.wr || searchParams?.ws
            ? "visitors"
            : "overview";
  let websitePanel: React.ReactNode = null;
  let webPerfOn = false;
  if (canAssign && soon.website) {
    const web = await soon.website;
    webPerfOn = web.sites.length > 0;
    const views: Record<string, SiteView[]> = {};
    if (callerRole === "ceo") {
      await Promise.all(web.linkedProjects.map(async (p) => { views[p.id] = await loadView(p.id).catch(() => []); }));
    }
    websitePanel = (
      <ClientWebsiteTab
        clientId={leadsClientId}
        clientName={(client as unknown as { name: string }).name}
        isCeo={callerRole === "ceo"}
        origin={siteUrl()}
        data={web}
        views={views}
        initial={askedSub}
        visitors={visitorsPanel}
        leads={leadsPanel}
        seo={seoPanel}
      />
    );
  }
  // 0080: what the client sees under "Your service" (no prices), and
  // every way to set it up, for the people who manage the client.
  const me = client as unknown as { id: string; name: string };
  const clientView = await soon.view;
  let proposalOpts: SetupOption[] = [];
  let templateOpts: SetupOption[] = [];
  if (canAssign) {
    const opts = await soon.options;
    const likely = new Set(suggestFor(me, opts.proposals).map((o) => o.id));
    const status = (s: string) => (s === "paid" ? "Paid" : s === "draft" ? "Draft" : s.startsWith("awaiting") ? "Accepted" : "Sent");
    const day = (d: string) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
    proposalOpts = opts.proposals
      .filter((o) => o.packages.length)
      .map((o) => ({
        id: o.id,
        title: o.business,
        sub: [`v${o.version}`, status(o.status), day(o.date), o.packages.map((x) => x.name).join(" / ")].filter(Boolean).join(" · "),
        packages: o.packages,
        chosen: o.chosen,
        suggested: likely.has(o.id),
      }));
    templateOpts = opts.templates.filter((t) => t.packages.length).map((t) => ({ id: t.id, title: t.name, sub: t.packages.map((x) => x.name).join(" / "), packages: t.packages, chosen: null }));
  }
  const sourceLabel =
    clientView.origin === "paid"
      ? "Made automatically from the proposal they paid."
      : clientView.saved?.source === "proposal"
        ? "Set up from a proposal."
        : clientView.saved?.source === "template"
          ? "Set up from a template."
          : clientView.saved
            ? "Typed in by the team."
            : "";
  // The Payment agreement is the CEO's alone (client_finance), so a
  // price worked out from it is never shown to anyone else on the team.
  const agreementWithheld = clientView.price?.from === "agreement" && callerRole !== "ceo";
  const servicePanel = (
    <>
      <ServiceSetup
        clientId={me.id}
        clientName={me.name}
        available={clientView.available}
        canEdit={canAssign}
        deliverables={clientView.deliverables}
        origin={clientView.origin}
        shown={clientView.shown}
        sourceLabel={sourceLabel}
        proposals={proposalOpts}
        templates={templateOpts}
        story={clientView.story}
        price={agreementWithheld ? null : clientView.price}
        priceWithheld={agreementWithheld}
        showPrice={clientView.showPrice}
        priceSwitch={clientView.priceSwitch}
        who={clientView.who}
      />
      {service && (
        <section style={{ marginBottom: 28 }}>
          <h2 className="vm-title" style={{ marginBottom: 12 }}>What they signed up for (team only, with prices)</h2>
          <ServiceBreakdown service={service} audience="team" />
        </section>
      )}
    </>
  );

  const socialPanel =
    showsPerformance && client && soon.results && soon.team ? (
      <SocialDashboard
        data={await soon.results}
        clientId={client.id}
        audience="team"
        basePath={`/app/clients/${client.id}?tab=performance`}
        range={socialRange}
        team={await soon.team}
      />
    ) : null;

  // 0053: the work dashboard and the scripts, for everyone on the team.
  const [work, scripts, delivered, variety] = await soon.work;
  const dashboardPanel = (
    <>
    <DeliveredCard delivered={delivered} variety={variety} active={(client as { stage?: string }).stage === "active"} packageHref={canAssign ? `/app/clients/${me.id}?tab=package` : null} hasPackage={Boolean(packageRow)} />
    <ClientWorkDashboard
      work={work}
      client={{ id: client.id, name: client.name }}
      canTick
      canAdd={callerRole !== "videographer"}
      me={user?.id ?? null}
      videosHref={`/app/clients/${client.id}?tab=videos`}
    />
    </>
  );
  // 0088: their stage and steps. Not for your own content, which isn't a client.
  const forSystem = client as { id: string; stage: string; internal_kind?: string | null };
  const system = await soon.system;
  // 0090: call mode, drafting and call reviews, while they're still deciding.
  const stageNow = system?.state?.stage_id ?? 1;
  const selling = forSystem.stage !== "active" && stageNow <= 4 && !system?.state?.ended && !forSystem.internal_kind && callerRole !== "videographer" && user;
  const salesSoon = early(selling ? loadSales(supabase, forSystem.id, { id: user.id, role: callerRole ?? "" }) : Promise.resolve(null));
  // 0093: what's missing, the kick-off, the next shoot and live moments.
  const welcomeSoon = early(system?.state && !system.state.ended && forSystem.stage === "active" ? loadWelcome(supabase, forSystem.id, stageNow, system.state.services ?? []).catch(() => null) : Promise.resolve(null));
  // 0095: how happy they are, putting things right, and what's been agreed.
  const happySoon = early(system?.available && !forSystem.internal_kind && !system.state?.ended ? loadHappy(supabase, forSystem.id) : Promise.resolve(null));
  // 0096: closing their leads. Everyone who runs the client sees the set-up; only the CEO sees the terms and what we're owed.
  const closingSoon = early(system?.state && callerRole !== "videographer" && user ? loadSalesService(supabase, forSystem.id, callerRole ?? "", user.id, system.names) : Promise.resolve(null));
  const [sales, welcome, happy, closing] = await Promise.all([salesSoon, welcomeSoon, happySoon, closingSoon]);
  const stepsPanel = system?.available ? (
    <>
      {happy && <HappyPanel key={happy.rescue?.id ?? "none"} clientId={forSystem.id} happy={happy} role={callerRole ?? ""} me={user?.id ?? null} now={Date.now()} origin={requestOrigin()} isLead={forSystem.stage !== "active"} />}
      {welcome && <WelcomePanel clientId={forSystem.id} welcome={welcome} stage={stageNow} role={callerRole ?? ""} />}
      {sales?.available && <SalesPanel clientId={forSystem.id} sales={sales} stage={stageNow} isCeo={callerRole === "ceo"} names={system.names} />}
      <StepsTab clientId={forSystem.id} isClient={forSystem.stage === "active"} system={system} role={callerRole ?? ""} canManage={canAssign} now={Date.now()} />
    </>
  ) : null;
  if (closing && callerRole === "ceo" && !closing.terms) {
    const agreed = (await soon.paid)?.data;
    const deal = (agreed?.[0]?.content as { commission?: { enabled?: boolean; salePct?: number; note?: string | null } } | undefined)?.commission;
    if (deal?.enabled && Number(deal.salePct) > 0) closing.fromProposal = { share: Number(deal.salePct), note: deal.note ?? null };
  }
  const salesPanel = closing ? (
    <SalesServicePanel clientId={forSystem.id} client={(client as { name: string }).name} s={closing} role={callerRole ?? ""} now={Date.now()} today={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date())} loaded={closing.startScript} />
  ) : null;
  const scriptsPanel = (
    <ScriptsPanel clientId={client.id} initialScripts={scripts.scripts} videos={scripts.videos} pillars={scripts.pillars} available={scripts.available} />
  );

  // The client's Files, section by section, for the CEO and operations.
  const filesPanel =
    soon.files
      ? await (async (files) => {
          const { assets, problem } = await files;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const docs = ((documents ?? []) as any[]).map((d) => ({ ...d, section: documentSection(d) }));
          return <ClientFilesTab clientId={client.id} assets={assets} documents={docs} problem={problem} currentUserId={user?.id ?? ""} />;
        })(soon.files)
      : null;

  return (
    <main className="page">
      {(client as { internal_kind?: string | null }).internal_kind && <YouBanner kind={(client as { internal_kind: string }).internal_kind} />}
      <ClientDetailTabs
        servicePanel={servicePanel}
        socialPanel={socialPanel}
        dashboardPanel={dashboardPanel}
        stepsPanel={stepsPanel}
        salesPanel={salesPanel}
        scriptsPanel={scriptsPanel}
        filesPanel={filesPanel}
        websitePanel={websitePanel}
        webPerfOn={webPerfOn}
        client={client}
        documents={documents ?? []}
        monthlyValue={finance ? finance.monthly_value : undefined}
        finance={finance ?? undefined}
        // ?tab=plan / ?tab=calendar / ?tab=activity open straight on
        // that tab, so a link out of a notification or an email lands
        // where it meant to. Anything else falls back to Info rather
        // than trusting the query string.
        initialTab={
          searchParams?.tab === "plan" ||
          searchParams?.tab === "info" ||
          (searchParams?.tab === "steps" && Boolean(stepsPanel)) ||
          (searchParams?.tab === "sales" && Boolean(salesPanel)) ||
          searchParams?.tab === "scripts" ||
          (searchParams?.tab === "files" && Boolean(filesPanel)) ||
          searchParams?.tab === "calendar" ||
          searchParams?.tab === "activity" ||
          searchParams?.tab === "package" ||
          searchParams?.tab === "videos" ||
          (searchParams?.tab === "performance" && callerRole !== "videographer") ||
          (searchParams?.tab === "passwords" && canSeeCredentials)
            ? searchParams.tab
            : // Phase 3: Leads and Search & SEO are now inside the Website tab.
              (oldTab === "website" || oldTab === "leads" || oldTab === "seo") && websitePanel
              ? "website"
              : "dashboard"
        }
        teamMembers={teamMembers}
        assignableProfiles={assignableHere}
        canAssign={canAssign}
        assignScope={callerRole === "ceo" ? "everyone" : "workers"}
        invoices={invoices ?? []}
        meetings={(meetings ?? []) as any}
        activity={activityEntries}
        checklist={(checklist ?? []) as any}
        templates={(templates ?? []) as any}
        brandKit={(brandKit as BrandKit | null) ?? null}
        teamMessages={teamThread}
        currentUserId={user?.id ?? null}
        credentials={credentials}
        canSeeCredentials={canSeeCredentials}
        canSeeDocuments={canSeeDocuments}
        credentialsAvailable={!credentialsError}
        credentialsKeyProblem={credentialsKeyProblem()}
        // Generated per request and only used when there is no key
        // yet — it is a suggestion to paste into Vercel, not a key
        // this page has stored anywhere.
        suggestedCredentialsKey={suggestKey()}
        isCeo={callerRole === "ceo"}
        previewLoginId={
          callerRole === "ceo" || callerRole === "operations_manager" ? ((clientLogins ?? []) as { id: string }[])[0]?.id ?? null : undefined
        }
        clientPackage={clientPackage}
        packagePresets={presets}
        packageAvailable={!packageError}
        // The database decides (0041: CEO, or an operations manager
        // on this client); this only avoids drawing refused controls.
        canEditPackage={canAssign}
        canEditVideos={callerRole === "ceo" || callerRole === "operations_manager" || callerRole === "staff"}
        canApproveVideos={callerRole === "ceo" || callerRole === "operations_manager"}
        gaps={canAssign ? gaps : null}
        justAdded={searchParams?.added === "1"}
        notSaved={searchParams?.missing ? searchParams.missing.split(",").slice(0, 5) : []}
        account={
          canAssign
            ? {
                available: !accountError,
                paymentDay: (accountRow as { payment_day?: number | null } | null)?.payment_day ?? null,
                note: (accountRow as { note?: string | null } | null)?.note ?? null,
              }
            : null
        }
      />
    </main>
  );
}

/** On your own content: which brand this is, and the way back to choose the other. */
function YouBanner({ kind }: { kind: string }) {
  return (
    <p className="you-banner">
      <span className="you-badge">YOU</span>
      {kind === "personal" ? "Your personal brand" : "The business"} · your own content, never shown to clients or in Finance.{" "}
      <a href="/app/clients/you">Switch</a>
    </p>
  );
}
