import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CheckResult } from "@/lib/builder/manual-view";

/**
 * A client's Website tab (Phase 3): their website and/or CRM, whether
 * each is connected to us, and any build of ours still in progress.
 *
 * Builds belong to the CEO (0075 row level security), so this reads
 * with the service key. Callers must already know the person may manage
 * this client: the client page only calls it for the CEO and the
 * operations managers on the client.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type WebRole = "site" | "crm";

export interface WebSite {
  id: string;
  projectId: string;
  projectName: string;
  /** "linked": connected from elsewhere; "manual"/"auto": built by us. */
  mode: "linked" | "manual" | "auto";
  role: WebRole;
  url: string;
  hasCode: boolean;
  /** Visitors counted by the tracker (0079). */
  trackerSeenAt: string | null;
  trackerAgo: string | null;
  /** Their site or CRM checked in with its key (0078). */
  lastSeenAt: string | null;
  lastSeenAgo: string | null;
  check: CheckResult | null;
  checkedAgo: string | null;
  keyMade: boolean;
  leadCount: number;
  firstLeadAt: string | null;
  /** Connected = we've heard from it in any way. */
  connected: boolean;
}

export interface WebBuild {
  id: string;
  name: string;
  kind: "website" | "crm" | "both";
  status: string;
  statusText: string;
  updatedAgo: string | null;
}

export interface ClientWebsite {
  /** false before the builder's database updates (0075, 0078). */
  available: boolean;
  sites: WebSite[];
  building: WebBuild[];
  hasWebsite: boolean;
  hasCrm: boolean;
  /** Linked projects, for the CEO's connect steps. */
  linkedProjects: { id: string; name: string }[];
}

/** "5 min ago", worked out here so the page and the browser agree. */
export function agoText(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

const STATUS_TEXT: Record<string, string> = {
  draft: "Brief being written",
  ready: "Brief ready to build",
  building: "Being built",
  preview: "Ready to check (preview)",
  failed: "The build stopped: open it to see why",
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export async function loadClientWebsite(clientId: string): Promise<ClientWebsite> {
  const empty: ClientWebsite = { available: true, sites: [], building: [], hasWebsite: false, hasCrm: false, linkedProjects: [] };
  let db: Db;
  try {
    db = createAdminClient() as Db;
  } catch {
    return { ...empty, available: false };
  }
  const { data: projects, error } = await db.from("build_projects").select("*").eq("client_id", clientId).order("created_at", { ascending: true });
  if (error) return { ...empty, available: false };
  const list = ((projects ?? []) as Db[]).filter((p) => p.status !== "archived");
  if (!list.length) return empty;
  const now = Date.now();

  const ids = list.map((p) => p.id);
  const { data: siteRows } = await db.from("build_sites").select("*").in("project_id", ids);
  const sites = (siteRows ?? []) as Db[];

  // Leads per site: how many, and when the first came in.
  const leadInfo = new Map<string, { count: number; first: string | null }>();
  if (sites.length) {
    const { data: leads, error: leadsError } = await db
      .from("client_leads")
      .select("site_id, lead_at")
      .eq("client_id", clientId)
      .in("site_id", sites.map((s) => s.id))
      .order("lead_at", { ascending: true })
      .limit(5000);
    if (!leadsError) {
      for (const l of (leads ?? []) as { site_id: string; lead_at: string }[]) {
        const cur = leadInfo.get(l.site_id) ?? { count: 0, first: null };
        cur.count += 1;
        cur.first = cur.first ?? l.lead_at;
        leadInfo.set(l.site_id, cur);
      }
    }
  }

  const out: ClientWebsite = { ...empty };
  for (const p of list) {
    const mine = sites.filter((s) => s.project_id === p.id);
    const live = mine.filter((s) => s.live_url);
    const mode: WebSite["mode"] = p.mode === "linked" || p.mode === "manual" ? p.mode : "auto";
    if (mode === "linked") out.linkedProjects.push({ id: p.id, name: p.name });
    if (live.length) {
      for (const s of live.sort((a, b) => (a.role === "crm" ? 1 : 0) - (b.role === "crm" ? 1 : 0))) {
        const info = leadInfo.get(s.id) ?? { count: 0, first: null };
        const url = s.custom_domain && s.domain_verified ? `https://${s.custom_domain}` : s.live_url;
        out.sites.push({
          id: s.id,
          projectId: p.id,
          projectName: p.name,
          mode,
          role: s.role === "crm" ? "crm" : "site",
          url,
          hasCode: s.has_code !== false,
          trackerSeenAt: s.tracker_seen_at ?? null,
          trackerAgo: agoText(s.tracker_seen_at, now),
          lastSeenAt: s.last_seen_at ?? null,
          lastSeenAgo: agoText(s.last_seen_at, now),
          check: (s.check_result as CheckResult | null) ?? null,
          checkedAgo: agoText(s.checked_at, now),
          keyMade: !!s.ingest_key_hash,
          leadCount: info.count,
          firstLeadAt: info.first,
          connected: !!s.tracker_seen_at || !!s.last_seen_at || info.count > 0,
        });
      }
    }
    // A build of ours that isn't live yet (a linked site is live from the start).
    if (mode !== "linked" && (!live.length || live.length < mine.length) && p.status !== "live") {
      out.building.push({
        id: p.id,
        name: p.name,
        kind: p.kind === "crm" || p.kind === "both" ? p.kind : "website",
        status: p.status,
        statusText: STATUS_TEXT[p.status] ?? "In progress",
        updatedAgo: agoText(p.updated_at ?? p.created_at, now),
      });
    }
  }
  out.hasWebsite = out.sites.some((s) => s.role === "site");
  out.hasCrm = out.sites.some((s) => s.role === "crm");
  return out;
}
