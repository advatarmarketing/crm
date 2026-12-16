import "server-only";

/**
 * Manual-mode details shown on a site (0078). Kept apart from
 * manual-server.ts so lib/builder/jobs.ts can load them without an
 * import loop.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface CheckResult {
  live: { ok: boolean; status: number | null; error: string | null };
  /** The tracker tag (with this site's ID) is in the home page. */
  tag: boolean | null;
  /** The site's /api/advatar/ping reached Advatar with its key. */
  ping: { reached: boolean; ok: boolean } | null;
  at: string;
}

export interface ChangeRow {
  id: string;
  request: string;
  status: "open" | "done" | "dropped";
  note: string | null;
  createdAt: string;
  doneAt: string | null;
}

export function toChange(r: Record<string, unknown>): ChangeRow {
  return { id: String(r.id), request: String(r.request), status: r.status as ChangeRow["status"], note: (r.note as string) ?? null, createdAt: String(r.created_at), doneAt: (r.done_at as string) ?? null };
}

export interface ManualExtras {
  available: boolean;
  publicId: string | null;
  repoUrl: string | null;
  hasCode: boolean;
  lastSeenAt: string | null;
  trackerSeenAt: string | null;
  trackerHost: string | null;
  check: CheckResult | null;
  packDone: string[];
  portalButton: boolean;
  changes: ChangeRow[];
  /** 0079: visitor numbers and leads on the client's portal card. */
  portalStats: boolean;
  /** 0079: how to open a lead in the client's own CRM ({external_id} filled in). */
  leadLink: string | null;
  /** 0079 has been run (the phase 2 switches can be saved). */
  phase2: boolean;
}

export const NO_EXTRAS: ManualExtras = {
  available: false,
  publicId: null,
  repoUrl: null,
  hasCode: true,
  lastSeenAt: null,
  trackerSeenAt: null,
  trackerHost: null,
  check: null,
  packDone: [],
  portalButton: true,
  changes: [],
  portalStats: false,
  leadLink: null,
  phase2: false,
};

/** The manual-mode details for each site of a build (empty before 0078). */
export async function loadExtras(db: Db, projectId: string): Promise<Map<string, ManualExtras>> {
  const out = new Map<string, ManualExtras>();
  const { data, error } = await db
    .from("build_sites")
    // "*" so this still works before 0079 adds lead_link.
    .select("*")
    .eq("project_id", projectId);
  if (error) return out;
  const rows = (data ?? []) as Record<string, unknown>[];
  const ids = rows.map((r) => String(r.id));
  const { data: changes } = ids.length
    ? await db.from("build_changes").select("id, site_id, request, status, note, created_at, done_at").in("site_id", ids).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  for (const r of rows) {
    out.set(String(r.id), {
      available: true,
      publicId: (r.public_id as string) ?? null,
      repoUrl: (r.repo_url as string) ?? null,
      hasCode: r.has_code !== false,
      lastSeenAt: (r.last_seen_at as string) ?? null,
      trackerSeenAt: (r.tracker_seen_at as string) ?? null,
      trackerHost: (r.tracker_host as string) ?? null,
      check: (r.check_result as CheckResult) ?? null,
      packDone: (r.pack_done as string[]) ?? [],
      portalButton: r.portal_button !== false,
      changes: ((changes ?? []) as Record<string, unknown>[]).filter((c) => c.site_id === r.id).map(toChange),
      portalStats: r.portal_stats === true,
      leadLink: (r.lead_link as string) ?? null,
      phase2: "lead_link" in r,
    });
  }
  return out;
}
