import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { serviceKey } from "@/lib/seo/google";
import { psiReady, type PsiResult } from "@/lib/seo/psi";
import { actions, type Action, type PartScore } from "@/lib/seo/score";
import { seoSites, type AiSummary, type GscExtra, type SeoSite } from "@/lib/seo/server";
import type { Health } from "@/lib/seo/health";
import { almostThere, movers, parseSearchRange, periods, series, totalsOf, type DayRow, type Mover, type SearchRange, type SearchTotals, type TopRow } from "@/lib/seo/search-view";

/**
 * Loads the client page's Search & SEO tab (0082). Only call it for the
 * CEO or an operations manager; the numbers are read with the caller's
 * own session, so 0082's access rules check again.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface SearchData {
  range: SearchRange;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  now: SearchTotals;
  prev: SearchTotals;
  series: { day: string; clicks: number; impressions: number; position: number | null }[];
  weekly: boolean;
  queries: TopRow[];
  pages: TopRow[];
  countries: TopRow[];
  devices: TopRow[];
  almost: TopRow[];
  rises: Mover[];
  falls: Mover[];
  pageRises: Mover[];
  pageFalls: Mover[];
  /** The top lists only go back about 3 months. */
  dimsCapped: boolean;
}

export interface SeoData {
  sites: { id: string; name: string; url: string | null }[];
  site: Pick<SeoSite, "id" | "name" | "url" | "mode" | "hasCode" | "gscProperty" | "gscStatus" | "gscCheckedAt" | "gscSyncedAt" | "seoNextAt" | "seoAi" | "connected" | "lastSeenAt"> & { gscExtra: GscExtra | null; health: Health | null };
  serviceEmail: string | null;
  keyProblem: string | null;
  psiReady: boolean;
  aiReady: boolean;
  audit: { id: string; ranAt: string; trigger: string; score: number | null; parts: PartScore[]; psi: PsiResult | null; pagesCrawled: number; error: string | null; ai: AiSummary | null; aiAt: string | null; sitemapUrls: number | null; linksChecked: number | null } | null;
  history: { at: string; score: number }[];
  actions: Action[];
  search: SearchData | null;
  problem: string | null;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

async function top(supabase: Db, siteId: string, dim: string, from: string, to: string, limit: number): Promise<TopRow[]> {
  const { data } = await supabase.rpc("search_top", { p_site: siteId, p_dim: dim, p_from: from, p_to: to, p_limit: limit });
  return ((data ?? []) as { key: string; clicks: number; impressions: number; avg_position: number | null }[]).map((r) => ({ key: r.key, clicks: Number(r.clicks), impressions: Number(r.impressions), position: num(r.avg_position) }));
}

export async function loadSearch(supabase: Db, siteId: string, rangeIn: string | undefined): Promise<SearchData | null> {
  const range = parseSearchRange(rangeIn);
  const { data: lastRow } = await supabase.from("search_daily").select("day").eq("site_id", siteId).eq("dim", "total").order("day", { ascending: false }).limit(1);
  const last = (lastRow?.[0] as { day: string } | undefined)?.day;
  if (!last) return null;
  const p = periods(range, last);
  const rows: DayRow[] = [];
  for (let from = 0; from < 2000; from += 1000) {
    const { data } = await supabase.from("search_daily").select("day, clicks, impressions, position").eq("site_id", siteId).eq("dim", "total").gte("day", p.prevFrom).lte("day", p.to).order("day").range(from, from + 999);
    rows.push(...((data ?? []) as DayRow[]).map((r) => ({ ...r, position: num(r.position) })));
    if ((data ?? []).length < 1000) break;
  }
  const inNow = rows.filter((r) => r.day >= p.from && r.day <= p.to);
  const inPrev = rows.filter((r) => r.day >= p.prevFrom && r.day <= p.prevTo);
  // Top lists are kept about 3 months: longer ranges show the last 90 days.
  const dimsCapped = range === "16m";
  const dFrom = dimsCapped ? periods("90d", last).from : p.from;
  const p28 = periods("28d", last);
  const [queries, pages, countries, devices, q28, qPrev, pg28, pgPrev] = await Promise.all([
    top(supabase, siteId, "query", dFrom, p.to, 50),
    top(supabase, siteId, "page", dFrom, p.to, 50),
    top(supabase, siteId, "country", dFrom, p.to, 20),
    top(supabase, siteId, "device", dFrom, p.to, 5),
    top(supabase, siteId, "query", p28.from, p28.to, 1000),
    top(supabase, siteId, "query", p28.prevFrom, p28.prevTo, 1000),
    top(supabase, siteId, "page", p28.from, p28.to, 500),
    top(supabase, siteId, "page", p28.prevFrom, p28.prevTo, 500),
  ]);
  const qm = movers(q28, qPrev);
  const pm = movers(pg28, pgPrev, 5);
  return {
    range,
    ...p,
    now: totalsOf(inNow),
    prev: totalsOf(inPrev),
    series: series(inNow, p.from, p.to, range === "16m"),
    weekly: range === "16m",
    queries,
    pages,
    countries,
    devices,
    almost: almostThere(q28),
    rises: qm.rises,
    falls: qm.falls,
    pageRises: pm.rises,
    pageFalls: pm.falls,
    dimsCapped,
  };
}

export async function loadSeo(supabase: Db, clientId: string, q: { site?: string; range?: string }): Promise<SeoData | null> {
  // Operations managers only see the clients they're on.
  const { data: can } = await supabase.rpc("can_manage_client", { target_client_id: clientId });
  if (can !== true) return null;
  const { sites, error } = await seoSites(createAdminClient(), { clientId });
  const key = serviceKey();
  const base = { serviceEmail: key.key?.email ?? null, keyProblem: key.problem, psiReady: psiReady(), aiReady: !!process.env.ANTHROPIC_API_KEY?.trim() };
  if (error) {
    // Before 0082: say so on the tab, if the client has a website at all.
    const { data: any } = await (createAdminClient() as Db).from("build_sites").select("id, build_projects!inner(client_id)").eq("build_projects.client_id", clientId).eq("role", "site").limit(1);
    if (!any?.length) return null;
    return { ...base, sites: [], site: null as never, audit: null, history: [], actions: [], search: null, problem: error };
  }
  if (!sites.length) return null;
  const site = sites.find((s) => s.id === q.site) ?? sites[0];
  const { data: auditRows } = await supabase.from("seo_audits").select("id, ran_at, trigger, score, parts, checks, psi, pages_crawled, error, ai_summary, ai_at, facts").eq("site_id", site.id).order("ran_at", { ascending: false }).limit(1);
  const a = (auditRows ?? [])[0] as Db;
  const { data: hist } = await supabase.from("seo_audits").select("ran_at, score").eq("site_id", site.id).not("score", "is", null).order("ran_at", { ascending: false }).limit(60);
  const { data: aiRows } = await supabase.from("seo_audits").select("ai_summary, ai_at").eq("site_id", site.id).not("ai_at", "is", null).order("ai_at", { ascending: false }).limit(1);
  const ai = (aiRows ?? [])[0] as Db;
  const search = site.gscProperty && site.gscStatus === "ok" ? await loadSearch(supabase, site.id, q.range) : null;
  return {
    ...base,
    sites: sites.map((s) => ({ id: s.id, name: s.name, url: s.url })),
    site: {
      id: site.id,
      name: site.name,
      url: site.url,
      mode: site.mode,
      hasCode: site.hasCode,
      gscProperty: site.gscProperty,
      gscStatus: site.gscStatus,
      gscCheckedAt: site.gscCheckedAt,
      gscSyncedAt: site.gscSyncedAt,
      seoNextAt: site.seoNextAt,
      seoAi: site.seoAi,
      connected: site.connected,
      lastSeenAt: site.lastSeenAt,
      gscExtra: site.gscExtra,
      health: site.health,
    },
    audit: a
      ? {
          id: a.id,
          ranAt: a.ran_at,
          trigger: a.trigger,
          score: a.score,
          parts: a.parts ?? [],
          psi: a.psi ?? null,
          pagesCrawled: a.pages_crawled ?? 0,
          error: a.error,
          ai: (ai?.ai_summary as AiSummary) ?? null,
          aiAt: ai?.ai_at ?? null,
          sitemapUrls: a.facts?.sitemap?.urls ?? null,
          linksChecked: a.facts?.linksChecked ?? null,
        }
      : null,
    history: ((hist ?? []) as { ran_at: string; score: number }[]).map((h) => ({ at: h.ran_at, score: h.score })).reverse(),
    actions: a ? actions({ checks: a.checks ?? [] }) : [],
    search,
    problem: null,
  };
}
