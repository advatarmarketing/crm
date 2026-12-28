import { plain } from "@/lib/plain-error";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { GoogleError, inspectUrl, listProperties, matchProperty, searchAnalytics, serviceKey, sitemaps, type IndexStatus, type SitemapInfo } from "@/lib/seo/google";
import { crawlSite, recrawlPages, type SiteFacts } from "@/lib/seo/crawl";
import { pageSpeed, psiReady, type PsiResult } from "@/lib/seo/psi";
import { score, type Check, type PartScore, type Visibility } from "@/lib/seo/score";
import { checkHealth, daysUntil, type Health } from "@/lib/seo/health";
import { addDay, totalsOf, type DayRow } from "@/lib/seo/search-view";

/**
 * Phase 3 (0082): Google search, SEO audits and site health for every
 * client website. Everything here runs on the server with the service
 * key: from the morning cron (/api/social/sync) or from server actions
 * that have already checked who is asking.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const NEED_0082 = "Run migration 0082 in Supabase first (the SQL editor), then try again.";

export interface SeoSite {
  id: string;
  projectId: string;
  clientId: string | null;
  clientName: string | null;
  name: string;
  role: string;
  url: string | null;
  mode: string;
  hasCode: boolean;
  gscProperty: string | null;
  gscStatus: string | null;
  gscCheckedAt: string | null;
  gscBackfilledAt: string | null;
  gscSyncedAt: string | null;
  gscExtra: GscExtra | null;
  seoNextAt: string | null;
  seoAi: boolean;
  health: Health | null;
  healthCheckedAt: string | null;
  alerts: Alerts;
  connected: boolean;
  lastSeenAt: string | null;
  keyAt: string | null;
}

export interface GscExtra {
  at: string;
  sitemaps: SitemapInfo[];
  pages: IndexStatus[];
}

interface Alerts {
  down?: string;
  stale?: string;
  ssl?: string;
  domain?: string;
}

const SITE_COLS =
  "id, project_id, role, live_url, custom_domain, domain_verified, has_code, ingest_key_hash, ingest_key_at, last_seen_at, gsc_property, gsc_status, gsc_checked_at, gsc_backfilled_at, gsc_synced_at, gsc_extra, seo_next_at, seo_ai, health, health_checked_at, seo_alerts, build_projects!inner(id, name, status, mode, client_id, clients(name))";

function toSite(s: Db): SeoSite {
  const p = Array.isArray(s.build_projects) ? s.build_projects[0] : s.build_projects;
  const c = p ? (Array.isArray(p.clients) ? p.clients[0] : p.clients) : null;
  return {
    id: s.id,
    projectId: s.project_id,
    clientId: p?.client_id ?? null,
    clientName: c?.name ?? null,
    name: `${p?.name ?? "Site"}${s.role === "crm" ? " (CRM)" : ""}`,
    role: s.role,
    url: s.custom_domain && s.domain_verified ? `https://${s.custom_domain}` : s.live_url,
    mode: p?.mode ?? "auto",
    hasCode: !!s.has_code,
    gscProperty: s.gsc_property ?? null,
    gscStatus: s.gsc_status ?? null,
    gscCheckedAt: s.gsc_checked_at ?? null,
    gscBackfilledAt: s.gsc_backfilled_at ?? null,
    gscSyncedAt: s.gsc_synced_at ?? null,
    gscExtra: (s.gsc_extra as GscExtra) ?? null,
    seoNextAt: s.seo_next_at ?? null,
    seoAi: !!s.seo_ai,
    health: (s.health as Health) ?? null,
    healthCheckedAt: s.health_checked_at ?? null,
    alerts: (s.seo_alerts as Alerts) ?? {},
    connected: !!s.ingest_key_hash,
    lastSeenAt: s.last_seen_at ?? null,
    keyAt: s.ingest_key_at ?? null,
  };
}

/** Client websites (not CRMs, not archived) that have a live address. */
export async function seoSites(db: Db = createAdminClient(), q: { clientId?: string; siteId?: string } = {}): Promise<{ sites: SeoSite[]; error: string | null }> {
  let query = db.from("build_sites").select(SITE_COLS).neq("build_projects.status", "archived");
  if (q.clientId) query = query.eq("build_projects.client_id", q.clientId);
  if (q.siteId) query = query.eq("id", q.siteId);
  const { data, error } = await query;
  if (error) return { sites: [], error: /column|schema cache|does not exist/i.test(error.message ?? "") ? NEED_0082 : plain(error) };
  return { sites: ((data ?? []) as Db[]).map(toSite).filter((s) => s.url && s.role === "site"), error: null };
}

async function oneSite(siteId: string): Promise<R<{ site: SeoSite }>> {
  const { sites, error } = await seoSites(createAdminClient(), { siteId });
  if (error) return { ok: false, error };
  if (!sites[0]) return { ok: false, error: "That website wasn't found, or has no live address yet." };
  return { ok: true, site: sites[0] };
}

// -----------------------------------------------------------------
// Telling the CEO
// -----------------------------------------------------------------

async function tellCeo(db: Db, site: SeoSite, title: string, body: string) {
  const { data: ceos } = await db.from("profiles").select("id").eq("role", "ceo");
  const rows = ((ceos ?? []) as { id: string }[]).map((c) => ({
    user_id: c.id,
    kind: "seo",
    title: title.slice(0, 200),
    body: body.slice(0, 300),
    href: site.clientId ? `/app/clients/${site.clientId}?tab=website&wt=seo` : `/app/builder/${site.projectId}`,
    email_pending: true,
  }));
  if (rows.length) await db.from("notifications").insert(rows);
}
const who = (s: SeoSite) => s.clientName ?? s.name;

// -----------------------------------------------------------------
// Google Search Console
// -----------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);

async function saveRows(db: Db, rows: Record<string, unknown>[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("search_daily").upsert(rows.slice(i, i + 500), { onConflict: "site_id,day,dim,key" });
    if (error) throw new Error(error.message);
  }
}

const KEEP: Record<string, number> = { query: 200, page: 150, country: 40, device: 5 };

/** Pulls Google's numbers for a range of days into search_daily. */
export async function pullSearch(db: Db, site: SeoSite, from: string, to: string, dimsFrom = from): Promise<number> {
  if (!site.gscProperty) return 0;
  const totals = await searchAnalytics(site.gscProperty, { startDate: from, endDate: to, dimensions: ["date"] });
  const rows: Record<string, unknown>[] = totals.map((r) => ({ site_id: site.id, day: r.keys[0], dim: "total", key: "", clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: r.impressions ? Number(r.position.toFixed(2)) : null }));
  for (const dim of ["query", "page", "country", "device"]) {
    const got = await searchAnalytics(site.gscProperty, { startDate: dimsFrom, endDate: to, dimensions: ["date", dim] });
    const byDay = new Map<string, typeof got>();
    for (const r of got) byDay.set(r.keys[0], [...(byDay.get(r.keys[0]) ?? []), r]);
    for (const [day, list] of byDay) {
      list
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, KEEP[dim])
        .forEach((r) => rows.push({ site_id: site.id, day, dim, key: String(r.keys[1] ?? "").slice(0, 600), clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: r.impressions ? Number(r.position.toFixed(2)) : null }));
    }
  }
  // The same term twice on a day (different capitalisation from Google) would clash.
  const seen = new Set<string>();
  const unique = rows.filter((r) => {
    const k = `${r.day}|${r.dim}|${r.key}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  await saveRows(db, unique);
  return unique.length;
}

/** Sitemaps as Google sees them, and whether the key pages are in Google. */
export async function refreshIndexInfo(db: Db, site: SeoSite): Promise<GscExtra | null> {
  if (!site.gscProperty || !site.url) return null;
  const maps = await sitemaps(site.gscProperty).catch(() => [] as SitemapInfo[]);
  const { data: top } = await db.rpc("search_top", { p_site: site.id, p_dim: "page", p_from: addDay(today(), -35), p_to: today(), p_limit: 8 });
  const keyPages = [site.url.replace(/\/?$/, "/"), ...((top ?? []) as { key: string }[]).map((t) => t.key)].filter((u, i, a) => a.indexOf(u) === i).slice(0, 5);
  const pages: IndexStatus[] = [];
  for (const u of keyPages) {
    try {
      pages.push(await inspectUrl(site.gscProperty, u));
    } catch {
      /* quota or a page outside the property: skip it */
    }
  }
  const extra: GscExtra = { at: new Date().toISOString(), sitemaps: maps, pages };
  await db.from("build_sites").update({ gsc_extra: extra }).eq("id", site.id);
  return extra;
}

/** "Check access": finds the site's Search Console property; on the first success, fills in 16 months. */
export async function connectSearch(siteId: string): Promise<R<{ status: string; property: string | null; message: string }>> {
  const found = await oneSite(siteId);
  if (!found.ok) return found;
  const site = found.site;
  const db = createAdminClient() as Db;
  const now = new Date().toISOString();
  if (!serviceKey().key) {
    await db.from("build_sites").update({ gsc_status: "no_key", gsc_checked_at: now }).eq("id", siteId);
    return { ok: true, status: "no_key", property: null, message: serviceKey().problem ?? "Add GOOGLE_SC_KEY in Vercel first (Builder → Setup shows how)." };
  }
  let props: string[];
  try {
    props = (await listProperties()).map((p) => p.siteUrl);
  } catch (e) {
    await db.from("build_sites").update({ gsc_status: "error", gsc_checked_at: now }).eq("id", siteId);
    return { ok: false, error: e instanceof GoogleError ? plain(e) : "Couldn't reach Google. Try again in a moment." };
  }
  const property = matchProperty(site.url!, props);
  if (!property) {
    await db.from("build_sites").update({ gsc_status: "no_access", gsc_property: null, gsc_checked_at: now }).eq("id", siteId);
    return { ok: true, status: "no_access", property: null, message: "Not added yet. Follow the steps, then check again. Google can take a few minutes to pass it on." };
  }
  await db.from("build_sites").update({ gsc_status: "ok", gsc_property: property, gsc_checked_at: now }).eq("id", siteId);
  site.gscProperty = property;
  if (!site.gscBackfilledAt) {
    const filled = await backfill(db, site).catch((e) => (e instanceof Error ? e.message : "failed"));
    if (typeof filled === "string") return { ok: true, status: "ok", property, message: `Connected. Google's numbers will fill in overnight (${filled}).` };
  }
  return { ok: true, status: "ok", property, message: "Connected. Google's numbers are in." };
}

async function backfill(db: Db, site: SeoSite): Promise<number> {
  const end = addDay(today(), -1);
  const n = await pullSearch(db, site, addDay(end, -485), end, addDay(end, -89));
  await db.from("build_sites").update({ gsc_backfilled_at: new Date().toISOString(), gsc_synced_at: new Date().toISOString() }).eq("id", site.id);
  await refreshIndexInfo(db, site).catch(() => null);
  return n;
}

/** What Search Console says, summed up for the score. */
export async function visibilityFor(db: Db, site: SeoSite, extra: GscExtra | null = site.gscExtra): Promise<Visibility | null> {
  if (!site.gscProperty || site.gscStatus !== "ok") return null;
  const { data } = await db.from("search_daily").select("day, clicks, impressions, position").eq("site_id", site.id).eq("dim", "total").gte("day", addDay(today(), -70)).order("day", { ascending: false }).limit(80);
  const rows = ((data ?? []) as DayRow[]).map((r) => ({ ...r, position: r.position === null ? null : Number(r.position) }));
  if (!rows.length) return { clicksNow: 0, clicksBefore: 0, imprNow: 0, imprBefore: 0, position: null, sitemapsSubmitted: extra?.sitemaps.length ?? null, sitemapErrors: extra?.sitemaps.filter((s) => s.errors > 0).length ?? 0, keyPages: [] };
  const last = rows[0].day;
  const now = totalsOf(rows.filter((r) => r.day > addDay(last, -28)));
  const before = totalsOf(rows.filter((r) => r.day <= addDay(last, -28) && r.day > addDay(last, -56)));
  return {
    clicksNow: now.clicks,
    clicksBefore: before.clicks,
    imprNow: now.impressions,
    imprBefore: before.impressions,
    position: now.position,
    sitemapsSubmitted: extra ? extra.sitemaps.length : null,
    sitemapErrors: extra ? extra.sitemaps.filter((s) => s.errors > 0).length : 0,
    keyPages: (extra?.pages ?? []).map((p) => ({ url: p.url, indexed: p.verdict === "PASS" })),
  };
}

// -----------------------------------------------------------------
// Audits
// -----------------------------------------------------------------

export interface AuditRow {
  id: string;
  site_id: string;
  ran_at: string;
  trigger: string;
  score: number | null;
  parts: PartScore[];
  checks: Check[];
  psi: PsiResult | null;
  facts: SiteFacts | null;
  pages_crawled: number;
  error: string | null;
  ai_summary: AiSummary | null;
  ai_at: string | null;
}

export interface AiSummary {
  priorities: { title: string; why: string; how: string }[];
  model: string;
}

async function saveAudit(db: Db, site: SeoSite, trigger: string, facts: SiteFacts | null, psi: PsiResult | null, vis: Visibility | null, error: string | null): Promise<R<{ audit: AuditRow }>> {
  const result = score({ site: facts, psi, visibility: vis });
  const { data: prev } = await db.from("seo_audits").select("score").eq("site_id", site.id).not("score", "is", null).order("ran_at", { ascending: false }).limit(1);
  const { data, error: e } = await db
    .from("seo_audits")
    .insert({ site_id: site.id, trigger, score: result.score, parts: result.parts, checks: result.checks, psi, facts, pages_crawled: facts?.pages.length ?? 0, error })
    .select("*")
    .single();
  if (e || !data) return { ok: false, error: NEED_0082 };
  if (trigger !== "recheck") await db.from("build_sites").update({ seo_next_at: new Date(Date.now() + 7 * 86_400_000).toISOString() }).eq("id", site.id);
  const before = (prev?.[0] as { score: number } | undefined)?.score;
  if (typeof before === "number" && typeof result.score === "number" && before - result.score >= 10) {
    await tellCeo(db, site, `${who(site)}'s SEO score dropped to ${result.score}`, `It was ${before}. Open Search & SEO to see what changed and how to fix it.`);
  }
  return { ok: true, audit: data as AuditRow };
}

/** A full audit: Advatar's crawl, PageSpeed, and Search Console's index info. */
export async function runAudit(siteId: string, trigger: "schedule" | "manual", deadline = Date.now() + 200_000): Promise<R<{ audit: AuditRow }>> {
  const found = await oneSite(siteId);
  if (!found.ok) return found;
  const site = found.site;
  const db = createAdminClient() as Db;
  const [facts, psi] = await Promise.all([
    crawlSite(site.url!, { deadline: deadline - 15_000 }).catch(() => null),
    pageSpeed(site.url!).catch(() => null),
  ]);
  let extra = site.gscExtra;
  if (site.gscProperty && site.gscStatus === "ok" && Date.now() < deadline) extra = (await refreshIndexInfo(db, site).catch(() => null)) ?? extra;
  const vis = await visibilityFor(db, site, extra);
  const error = !facts ? "The site couldn't be checked." : facts.pages.every((p) => p.error || !p.status || p.status >= 400) ? "The site's pages couldn't be opened." : null;
  return saveAudit(db, site, trigger, facts, psi, vis, error);
}

async function latestAudit(db: Db, siteId: string): Promise<AuditRow | null> {
  const { data } = await db.from("seo_audits").select("*").eq("site_id", siteId).order("ran_at", { ascending: false }).limit(1);
  return ((data ?? [])[0] as AuditRow) ?? null;
}

/** "Mark fixed": checks that one thing again and saves the new score. */
export async function recheck(siteId: string, checkId: string): Promise<R<{ audit: AuditRow; fixed: boolean }>> {
  const found = await oneSite(siteId);
  if (!found.ok) return found;
  const site = found.site;
  const db = createAdminClient() as Db;
  const last = await latestAudit(db, siteId);
  if (!last) return { ok: false, error: "Run an audit first." };
  const check = (last.checks ?? []).find((c) => c.id === checkId);
  if (!check) return { ok: false, error: "That check wasn't found. Run a new audit." };
  let facts = last.facts;
  let psi = last.psi;
  if (check.recheck === "none") return { ok: false, error: "This one follows Google's own numbers, which update by themselves." };
  if (check.recheck === "speed") {
    if (!psiReady()) return { ok: false, error: "Add PAGESPEED_API_KEY in Vercel first." };
    psi = (await pageSpeed(site.url!)) ?? psi;
  } else if (check.recheck === "site" || !facts || !check.pages.length) {
    facts = await crawlSite(site.url!, { deadline: Date.now() + 100_000 });
  } else {
    const fresh = await recrawlPages(check.pages);
    const byUrl = new Map(fresh.map((p) => [p.url, p]));
    facts = { ...facts, pages: facts.pages.map((p) => byUrl.get(p.url) ?? p), at: new Date().toISOString() };
  }
  const vis = await visibilityFor(db, site);
  const saved = await saveAudit(db, site, "recheck", facts, psi, vis, last.error);
  if (!saved.ok) return saved;
  // Keep the AI summary with the newest audit.
  if (last.ai_summary) await db.from("seo_audits").update({ ai_summary: last.ai_summary, ai_at: last.ai_at }).eq("id", saved.audit.id);
  const now = saved.audit.checks.find((c) => c.id === checkId);
  return { ok: true, audit: saved.audit, fixed: !!now && now.points - now.earned < 0.05 };
}

// -----------------------------------------------------------------
// Health
// -----------------------------------------------------------------

export async function healthAndAlerts(db: Db, site: SeoSite): Promise<Health> {
  const h = await checkHealth(site.url!);
  const alerts: Alerts = { ...site.alerts };
  if (!h.up && !alerts.down) {
    alerts.down = h.at;
    await tellCeo(db, site, `${who(site)}'s website is down`, `${site.url} ${h.error ? `: ${h.error}` : "isn't answering."} Checked twice.`);
  } else if (h.up && alerts.down) {
    delete alerts.down;
    await tellCeo(db, site, `${who(site)}'s website is back up`, `${site.url} is answering again.`);
  }
  // The connector's daily heartbeat (sites built or connected with code).
  if (site.connected && site.hasCode) {
    const lastBeat = site.lastSeenAt ?? site.keyAt;
    const stale = !!lastBeat && Date.now() - Date.parse(lastBeat) > 2 * 86_400_000;
    if (stale && !alerts.stale) {
      alerts.stale = new Date().toISOString();
      await tellCeo(db, site, `${who(site)}'s site stopped reporting to the CRM`, `No heartbeat for over 2 days. New leads may not be arriving. Open the site in the Builder and press Check connection.`);
    } else if (!stale && alerts.stale) delete alerts.stale;
  }
  const sslDays = daysUntil(h.sslExpires);
  if (sslDays !== null && sslDays <= 14 && alerts.ssl !== h.sslExpires) {
    alerts.ssl = h.sslExpires!;
    await tellCeo(db, site, `${who(site)}'s security certificate runs out in ${Math.max(0, sslDays)} days`, `When it runs out, browsers will warn visitors away from ${site.url}. Check the hosting renews it.`);
  }
  const domDays = daysUntil(h.domainExpires);
  if (domDays !== null && domDays <= 30 && alerts.domain !== h.domainExpires) {
    alerts.domain = h.domainExpires!;
    await tellCeo(db, site, `${who(site)}'s domain ${h.domain} runs out in ${Math.max(0, domDays)} days`, `Renew it with the domain company before then, or the site and email stop working.`);
  }
  await db.from("build_sites").update({ health: h, health_checked_at: h.at, seo_alerts: alerts }).eq("id", site.id);
  return h;
}

// -----------------------------------------------------------------
// The morning cron
// -----------------------------------------------------------------

export interface UpkeepResult {
  sites: number;
  health: number;
  searchSynced: number;
  connected: number;
  audits: number;
  summaries: number;
  skipped: string | null;
}

/**
 * Runs inside the existing morning cron (Vercel allows only two). Stops
 * starting new work when the time runs short; anything left over is
 * done the next morning.
 */
export async function seoUpkeep(deadline: number, opts: { maxAudits?: number } = {}): Promise<UpkeepResult> {
  const db = createAdminClient() as Db;
  const out: UpkeepResult = { sites: 0, health: 0, searchSynced: 0, connected: 0, audits: 0, summaries: 0, skipped: null };
  const { sites, error } = await seoSites(db);
  if (error) return { ...out, skipped: error };
  out.sites = sites.length;
  const time = (ms: number) => Date.now() + ms < deadline;

  // 1. Health, five at a time.
  for (let i = 0; i < sites.length && time(30_000); i += 5) {
    const got = await Promise.all(sites.slice(i, i + 5).map((s) => healthAndAlerts(db, s).catch(() => null)));
    out.health += got.filter(Boolean).length;
  }

  // 2. Search Console: find properties clients have just added us to, then pull the last few days.
  if (serviceKey().key && time(30_000)) {
    const props = await listProperties().then((p) => p.map((x) => x.siteUrl)).catch(() => null);
    for (const s of sites) {
      if (!time(25_000)) break;
      try {
        if (props && (!s.gscProperty || s.gscStatus !== "ok")) {
          const property = matchProperty(s.url!, props);
          await db.from("build_sites").update({ gsc_property: property, gsc_status: property ? "ok" : "no_access", gsc_checked_at: new Date().toISOString() }).eq("id", s.id);
          if (!property) continue;
          s.gscProperty = property;
          s.gscStatus = "ok";
          out.connected++;
        }
        if (!s.gscProperty || s.gscStatus !== "ok") continue;
        if (!s.gscBackfilledAt) await backfill(db, s);
        else {
          // Google's numbers settle over 2–3 days: fetch the last five again.
          const end = addDay(today(), -1);
          await pullSearch(db, s, addDay(end, -4), end);
          await db.from("build_sites").update({ gsc_synced_at: new Date().toISOString() }).eq("id", s.id);
        }
        out.searchSynced++;
      } catch (e) {
        if (e instanceof GoogleError && (e.status === 403 || e.status === 401)) await db.from("build_sites").update({ gsc_status: "no_access" }).eq("id", s.id);
      }
    }
    await db.from("search_daily").delete().neq("dim", "total").lt("day", addDay(today(), -100));
    await db.from("search_daily").delete().eq("dim", "total").lt("day", addDay(today(), -500));
  }

  // 3. Weekly audits: the ones due, oldest first, a few each morning so they spread across the week.
  const due = sites.filter((s) => !s.seoNextAt || Date.parse(s.seoNextAt) <= Date.now()).sort((a, b) => (a.seoNextAt ?? "").localeCompare(b.seoNextAt ?? ""));
  for (const s of due.slice(0, opts.maxAudits ?? 3)) {
    if (!time(100_000)) break;
    const res = await runAudit(s.id, "schedule", Math.min(deadline - 20_000, Date.now() + 120_000)).catch(() => null);
    if (res?.ok) out.audits++;
  }

  // 4. Monthly AI summaries, for the sites that have them switched on.
  for (const s of sites.filter((x) => x.seoAi)) {
    if (!time(60_000)) break;
    const last = await latestAudit(db, s.id);
    if (!last || last.score === null) continue;
    const { data: lastAi } = await db.from("seo_audits").select("ai_at").eq("site_id", s.id).not("ai_at", "is", null).order("ai_at", { ascending: false }).limit(1);
    const at = (lastAi?.[0] as { ai_at: string } | undefined)?.ai_at;
    if (at && Date.now() - Date.parse(at) < 28 * 86_400_000) continue;
    const { summarise } = await import("@/lib/seo/ai");
    const res = await summarise(s, last).catch(() => null);
    if (res?.ok) out.summaries++;
  }
  return out;
}

export async function setSeoAi(siteId: string, on: boolean): Promise<R> {
  const { error } = await (createAdminClient() as Db).from("build_sites").update({ seo_ai: on }).eq("id", siteId);
  return error ? { ok: false, error: NEED_0082 } : { ok: true };
}

export { latestAudit };
