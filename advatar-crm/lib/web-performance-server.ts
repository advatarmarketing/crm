import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteStats, type DailyRow } from "@/lib/site-stats";
import { ukDay } from "@/lib/builder/tracker-clean";
import { totalsOf as searchTotals, type DayRow } from "@/lib/seo/search-view";
import { addDays, crmPart, numbersPart, webPeriod, websitePart, type MetricRow, type PerfLead, type WebPerf, type WebPerfGoogle, type WebPerfNumber } from "@/lib/web-performance";

/**
 * Loads Performance → "Website & leads" (Phase 4) for one client and
 * one time. Only for the people who manage the client (the CEO, or an
 * operations manager on them): checked here, and the numbers are read
 * with the caller's own session so the tables' own rules check again.
 * Returns null when the client has no website or CRM with us.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

interface SiteRow {
  id: string;
  role: string;
  url: string | null;
}

/** The client's live websites and CRMs (not archived). */
async function clientSites(clientId: string): Promise<SiteRow[]> {
  const admin = createAdminClient() as Db;
  const { data, error } = await admin
    .from("build_sites")
    .select("id, role, live_url, custom_domain, domain_verified, build_projects!inner(client_id, status)")
    .eq("build_projects.client_id", clientId);
  if (error) return [];
  return ((data ?? []) as Db[])
    .filter((s) => s.live_url && (Array.isArray(s.build_projects) ? s.build_projects[0] : s.build_projects)?.status !== "archived")
    .map((s) => ({ id: s.id, role: s.role, url: s.custom_domain && s.domain_verified ? `https://${s.custom_domain}` : s.live_url }));
}

export async function canManage(supabase: Db, clientId: string): Promise<boolean> {
  const { data } = await supabase.rpc("can_manage_client", { target_client_id: clientId });
  return data === true;
}

/** Is there anything to show? (A website or CRM connected for this client.) */
export async function webPerfOn(supabase: Db, clientId: string): Promise<boolean> {
  if (!(await canManage(supabase, clientId))) return false;
  return (await clientSites(clientId)).length > 0;
}

const host = (u: string | null) => (u ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");

/** `trusted`: the server itself is asking (the month-end draft), not a person. */
export async function loadWebPerf(supabase: Db, clientId: string, fromIn: string | null, toIn: string | null, trusted = false): Promise<WebPerf | null> {
  if (!trusted && !(await canManage(supabase, clientId))) return null;
  const sites = await clientSites(clientId);
  if (!sites.length) return null;
  const ids = sites.map((s) => s.id);
  const today = ukDay();

  // "All time" starts with the first day we have anything for.
  let earliest: string | null = null;
  if (!fromIn) {
    const [{ data: d1 }, { data: d2 }, { data: d3 }, { data: d4 }] = await Promise.all([
      supabase.from("site_daily").select("day").in("site_id", ids).eq("dim", "total").order("day").limit(1),
      supabase.from("client_leads").select("lead_at").eq("client_id", clientId).order("lead_at").limit(1),
      supabase.from("search_daily").select("day").in("site_id", ids).eq("dim", "total").order("day").limit(1),
      supabase.from("site_metrics").select("day").in("site_id", ids).order("day").limit(1),
    ]);
    const a = (d1?.[0] as { day: string } | undefined)?.day ?? null;
    const b = (d2?.[0] as { lead_at: string } | undefined)?.lead_at?.slice(0, 10) ?? null;
    const c = (d3?.[0] as { day: string } | undefined)?.day ?? null;
    const d = (d4?.[0] as { day: string } | undefined)?.day ?? null;
    earliest = [a, b, c, d].filter(Boolean).sort()[0] ?? null;
  }
  const p = webPeriod(fromIn, toIn, today, earliest);

  const [website, crm, google, numbers] = await Promise.all([
    websiteOf(supabase, sites, p),
    crmOf(supabase, clientId, p),
    googleOf(supabase, sites, p),
    numbersOf(supabase, sites, p),
  ]);
  return { ...p, website, crm, google, numbers };
}

/** Business numbers sent by the client's app (0085). Read with the person's own session, so RLS decides. */
async function numbersOf(supabase: Db, sites: SiteRow[], p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }): Promise<WebPerfNumber[] | null> {
  const ids = sites.map((s) => s.id);
  if (!ids.length) return null;
  const first = p.prevFrom ?? p.from;
  const rows: MetricRow[] = [];
  for (let at = 0; at < 20000; at += 1000) {
    const { data, error } = await supabase.from("site_metrics").select("day, key, label, value, unit, currency").in("site_id", ids).gte("day", first).lte("day", p.to).order("day").range(at, at + 999);
    if (error) return null; // before 0085
    rows.push(...((data ?? []) as MetricRow[]).map((r) => ({ ...r, value: Number(r.value) })));
    if ((data ?? []).length < 1000) break;
  }
  return numbersPart(rows, p);
}

async function websiteOf(supabase: Db, sites: SiteRow[], p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }) {
  const web = sites.filter((s) => s.role === "site");
  if (!web.length) return null;
  const ids = web.map((s) => s.id);
  // Bring today's and yesterday's totals up to date first (older days are finished each morning).
  const admin = createAdminClient() as Db;
  const recentFrom = addDays(ukDay(), -1);
  if (p.to >= recentFrom) {
    for (const id of ids) await admin.rpc("site_refresh", { p_site: id, p_from: p.from > recentFrom ? p.from : recentFrom, p_to: p.to }).then(() => null, () => null);
  }
  const cols = "day, dim, key, visitors, sessions, pageviews, bounces, engaged_ms, conversions, events, extra";
  const rows: DailyRow[] = [];
  const first = p.prevFrom ?? p.from;
  const totals = await supabase.from("site_daily").select(cols).in("site_id", ids).eq("dim", "total").gte("day", first).lte("day", p.to).limit(5000);
  if (totals.error) return null;
  rows.push(...((totals.data ?? []) as DailyRow[]));
  if (!rows.some((r) => r.day >= p.from)) return null;
  for (let at = 0; at < 30_000; at += 1000) {
    const page = await supabase
      .from("site_daily")
      .select(cols)
      .in("site_id", ids)
      .in("dim", ["source", "ref", "browser", "page", "goal", "form"])
      .gte("day", p.from)
      .lte("day", p.to)
      .order("day")
      .order("dim")
      .order("key")
      .range(at, at + 999);
    if (page.error) break;
    rows.push(...((page.data ?? []) as DailyRow[]));
    if ((page.data ?? []).length < 1000) break;
  }
  const clean = rows.map((r) => ({ ...r, extra: r.extra === null ? null : Number(r.extra) }));
  // With no "before" for all time, compare with nothing.
  const s = siteStats(clean, { from: p.from, to: p.to, prevFrom: p.prevFrom ?? "0001-01-01", prevTo: p.prevTo ?? "0001-01-01" });
  return websitePart({
    sites: web.map((w) => host(w.url)),
    totals: s.totals,
    prev: p.prevFrom ? s.prev : null,
    sources: s.sources,
    refs: s.refs,
    browsers: s.browsers,
    pages: s.pages,
    goals: s.goals,
    forms: s.forms,
  });
}

async function crmOf(supabase: Db, clientId: string, p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }) {
  const start = `${addDays(p.prevFrom ?? p.from, -1)}T00:00:00Z`;
  const cols = "source, utm_source, utm_medium, status, value, currency, from_advatar, won_at, lead_at";
  const { data, error } = await supabase
    .from("client_leads")
    .select(cols)
    .eq("client_id", clientId)
    .or(`lead_at.gte.${start},won_at.gte.${start}`)
    .order("lead_at", { ascending: false })
    .limit(10000);
  if (error) return null;
  const leads = (data ?? []) as PerfLead[];
  // Nothing has ever come in: say "no leads sent in" rather than "0 leads".
  if (!leads.length) {
    const { count } = await supabase.from("client_leads").select("id", { count: "exact", head: true }).eq("client_id", clientId);
    if (!count) return null;
  }
  return crmPart(leads, p);
}

async function googleOf(supabase: Db, sites: SiteRow[], p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }): Promise<WebPerfGoogle | null> {
  const ids = sites.filter((s) => s.role === "site").map((s) => s.id);
  if (!ids.length) return null;
  const first = p.prevFrom ?? p.from;
  const rows: (DayRow & { site_id: string })[] = [];
  for (let at = 0; at < 6000; at += 1000) {
    const { data, error } = await supabase.from("search_daily").select("site_id, day, clicks, impressions, position").in("site_id", ids).eq("dim", "total").gte("day", first).lte("day", p.to).order("day").range(at, at + 999);
    if (error) break;
    rows.push(...((data ?? []) as Db[]).map((r) => ({ site_id: r.site_id, day: r.day, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, position: r.position === null ? null : Number(r.position) })));
    if ((data ?? []).length < 1000) break;
  }
  const { data: audits } = await supabase.from("seo_audits").select("score, ran_at").in("site_id", ids).not("score", "is", null).order("ran_at", { ascending: false }).limit(1);
  const audit = (audits?.[0] as { score: number; ran_at: string } | undefined) ?? null;
  const now = rows.filter((r) => r.day >= p.from && r.day <= p.to);
  if (!now.length && !audit) return null;
  const before = p.prevFrom && p.prevTo ? rows.filter((r) => r.day >= p.prevFrom! && r.day <= p.prevTo!) : null;
  const t = searchTotals(now);
  const b = before && before.length ? searchTotals(before) : null;
  let queries: { key: string; clicks: number }[] = [];
  if (now.length) {
    const lists = await Promise.all(ids.map((id) => supabase.rpc("search_top", { p_site: id, p_dim: "query", p_from: p.from, p_to: p.to, p_limit: 10 }).then((r: Db) => (r.data ?? []) as { key: string; clicks: number }[])));
    const m = new Map<string, number>();
    for (const l of lists) for (const q of l) m.set(q.key, (m.get(q.key) ?? 0) + Number(q.clicks || 0));
    queries = [...m.entries()].map(([key, clicks]) => ({ key, clicks })).filter((q) => q.clicks > 0).sort((a, c) => c.clicks - a.clicks || a.key.localeCompare(c.key)).slice(0, 5);
  }
  return {
    clicks: t.clicks,
    impressions: t.impressions,
    position: t.position,
    ctr: t.ctr,
    prev: b ? { clicks: b.clicks, impressions: b.impressions, position: b.position } : null,
    seoScore: audit ? Number(audit.score) : null,
    seoScoreAt: audit?.ran_at ?? null,
    queries,
    lastDay: now.length ? now[now.length - 1].day : null,
  };
}
