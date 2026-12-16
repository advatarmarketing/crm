import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseSiteRange, rangeDays, siteStats, type DailyRow, type SiteRange, type SiteStats } from "@/lib/site-stats";
import { ukDay } from "@/lib/builder/tracker-clean";

/**
 * Loads the client page's Website tab (0079): the client's sites, and
 * the chosen site's visitor numbers for the chosen period with the period
 * before for comparison. Only call it for the CEO or an operations
 * manager on the client; site_daily's own access rules check again.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface WebsiteSite {
  id: string;
  name: string;
  role: string;
  url: string | null;
  publicId: string;
  trackerSeenAt: string | null;
  portalStats: boolean;
}

export interface WebsiteData {
  sites: WebsiteSite[];
  site: WebsiteSite;
  range: SiteRange;
  days: ReturnType<typeof rangeDays>;
  stats: SiteStats | null;
  leads: { now: number; before: number; won: number } | null;
  /** Set when the numbers can't be read (e.g. 0079 not run yet). */
  problem: string | null;
}

export async function loadWebsite(supabase: Db, clientId: string, q: { range?: string; site?: string }): Promise<WebsiteData | null> {
  const admin = createAdminClient() as Db;
  const { data: siteRows, error } = await admin
    .from("build_sites")
    .select("id, role, live_url, custom_domain, domain_verified, public_id, tracker_seen_at, portal_stats, build_projects!inner(client_id, name, status)")
    .eq("build_projects.client_id", clientId);
  if (error || !siteRows?.length) return null;
  const sites: WebsiteSite[] = (siteRows as Db[])
    .filter((s) => s.public_id && (Array.isArray(s.build_projects) ? s.build_projects[0] : s.build_projects)?.status !== "archived")
    .map((s) => {
      const p = Array.isArray(s.build_projects) ? s.build_projects[0] : s.build_projects;
      return {
        id: s.id,
        name: `${p?.name ?? "Site"}${s.role === "crm" ? " (CRM)" : ""}`,
        role: s.role,
        url: s.custom_domain && s.domain_verified ? `https://${s.custom_domain}` : s.live_url,
        publicId: s.public_id,
        trackerSeenAt: s.tracker_seen_at,
        portalStats: !!s.portal_stats,
      };
    })
    // Sites with visitors first, then websites before CRMs.
    .sort((a, b) => Number(!!b.trackerSeenAt) - Number(!!a.trackerSeenAt) || (a.role === "crm" ? 1 : 0) - (b.role === "crm" ? 1 : 0) || a.name.localeCompare(b.name));
  if (!sites.length) return null;

  const site = sites.find((s) => s.id === q.site) ?? sites[0];
  const range = parseSiteRange(q.range);
  const days = rangeDays(range, ukDay());
  const base = { sites, site, range, days };

  const refreshed = await admin.rpc("site_refresh", { p_site: site.id, p_from: days.prevFrom, p_to: days.to });
  if (refreshed.error) {
    return { ...base, stats: null, leads: null, problem: "Visitor numbers need the 0079 database update. Run PASTE_0079 in Supabase, then reload." };
  }

  // Totals for both periods, and everything else for the chosen period.
  const cols = "day, dim, key, visitors, sessions, pageviews, bounces, engaged_ms, conversions, events, extra";
  const rows: DailyRow[] = [];
  const totals = await supabase.from("site_daily").select(cols).eq("site_id", site.id).eq("dim", "total").gte("day", days.prevFrom).lte("day", days.to).limit(1000);
  if (totals.error) return { ...base, stats: null, leads: null, problem: "Couldn’t load the visitor numbers. Reload to try again." };
  rows.push(...(totals.data ?? []));
  for (let from = 0; from < 20_000; from += 1000) {
    const page = await supabase.from("site_daily").select(cols).eq("site_id", site.id).neq("dim", "total").gte("day", days.from).lte("day", days.to).order("day").order("dim").order("key").range(from, from + 999);
    if (page.error) break;
    rows.push(...(page.data ?? []));
    if ((page.data ?? []).length < 1000) break;
  }
  const stats = siteStats(rows.map((r) => ({ ...r, extra: r.extra === null ? null : Number(r.extra) })), days);

  // Leads that came in through this site in each period (UK days).
  const start = (d: string) => new Date(`${d}T00:00:00Z`).toISOString();
  const end = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString();
  const [ln, lb, lw] = await Promise.all([
    supabase.from("client_leads").select("id", { count: "exact", head: true }).eq("site_id", site.id).gte("lead_at", start(days.from)).lt("lead_at", end(days.to)),
    supabase.from("client_leads").select("id", { count: "exact", head: true }).eq("site_id", site.id).gte("lead_at", start(days.prevFrom)).lt("lead_at", end(days.prevTo)),
    supabase.from("client_leads").select("id", { count: "exact", head: true }).eq("site_id", site.id).eq("status", "won").gte("lead_at", start(days.from)).lt("lead_at", end(days.to)),
  ]);
  const leads = ln.error ? null : { now: ln.count ?? 0, before: lb.count ?? 0, won: lw.count ?? 0 };
  return { ...base, stats, leads, problem: null };
}
