import { plain } from "@/lib/plain-error";
import "server-only";
import { logActivity } from "@/lib/activity";
import { deliveredBetween } from "@/lib/delivered";
import { hasWebPerf } from "@/lib/web-performance";
import { loadWebPerf } from "@/lib/web-performance-server";
import { filterPlatform, followerSpan, loadGrowth, platformName, type PlatformFilter } from "./growth";
import { loadPerformance, PLATFORMS, summarise } from "./index";
import { writeAnalysis, type ReportContent } from "./read";

/**
 * Makes one report: the sums, the write-up and the saved row. Used by the
 * Performance tab (as the person pressing it) and by the month-end draft
 * (as the server, 0095).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface Made {
  id?: string;
  error: string | null;
  /** Before 0046 there's nowhere to keep one. */
  missing?: boolean;
  /** The error is the database's own and needs putting into plain words. */
  friendly?: boolean;
  code?: string;
  problem?: string | null;
}

export async function makeReport(
  db: Db,
  o: { clientId: string; from: string | null; to: string | null; range: string; platform?: PlatformFilter; userId: string | null; auto?: boolean }
): Promise<Made> {
  const { clientId, from, to } = o;
  const platform = o.platform ?? "all";
  const only = platform !== "all" && PLATFORMS.some((p) => p.id === platform) ? platform : "all";
  const label = `${o.range.trim().slice(0, 80) || "All time"}${only === "all" ? "" : ` · ${platformName(only)}`}`;

  const { data: client } = await db.from("clients").select("name").eq("id", clientId).maybeSingle();
  const clientName = (client as { name: string } | null)?.name;
  if (!clientName) return { error: "That client isn’t there." };

  const perf = await loadPerformance(db, clientId);
  if (!perf.available) return { error: "Not switched on.", missing: true };
  const growth = await loadGrowth(db, clientId, perf.videos);
  const summary = summarise(filterPlatform([...perf.videos, ...growth.extra], only), from, to);
  const span = followerSpan(growth.points, from, to, only);
  if (summary.totals.videos === 0) return { error: "No videos in that time have numbers yet, so there is nothing to report on." };

  // Phase 4: their website, leads and Google numbers for the same time,
  // frozen into the report. Only for the people who manage the client
  // (others get the video report as before).
  const web = await loadWebPerf(db, clientId, from, to, o.auto).catch(() => null);
  const month = from && to && only === "all" ? await monthSide(db, clientId, from, to) : null;

  const { analysis, written, problem } = await writeAnalysis({ clientName, range: label, summary, clientId, web: hasWebPerf(web) ? web : null });
  const content: ReportContent = {
    clientName,
    range: label,
    from,
    to,
    madeAt: new Date().toISOString(),
    summary,
    analysis,
    written,
    platform: only,
    followers: span.total ? { ...span.total, rows: span.rows } : null,
    web: hasWebPerf(web) ? web : null,
    ...(month ? { month } : {}),
  };

  const { data, error } = await db
    .from("performance_reports")
    .insert({ client_id: clientId, title: `${clientName}: ${label}`.slice(0, 200), range_from: from, range_to: to, content, created_by: o.userId, ...(o.auto ? { auto: true } : {}) })
    .select("id")
    .single();
  if (error || !data) return { error: (error && plain(error)) ?? "row-level security", code: error?.code, friendly: true };

  await logActivity(db, { clientId, kind: "report_created", summary: `Performance report made: ${label}`, actorId: o.userId });
  return { error: null, id: (data as { id: string }).id, problem };
}

/**
 * A report on exactly one of their months also says what we promised and how
 * their last month went. The last month's figures are the ones in the report
 * they were sent, so both months were counted at the same age.
 */
async function monthSide(db: Db, clientId: string, from: string, to: string): Promise<NonNullable<ReportContent["month"]> | null> {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (days < 26 || days > 32) return null;
  const [d, before] = await Promise.all([
    deliveredBetween(db, clientId, from, to).catch(() => null),
    db.from("performance_reports").select("content, range_from, range_to").eq("client_id", clientId).lt("range_to", from).order("range_to", { ascending: false }).order("created_at", { ascending: false }).limit(10),
  ]);
  const last = ((before.data ?? []) as { content: ReportContent; range_from: string | null; range_to: string }[]).find((r) => {
    const n = r.range_from ? (Date.parse(r.range_to) - Date.parse(r.range_from)) / 86400000 : 0;
    return n >= 26 && n <= 32 && Date.parse(from) - Date.parse(r.range_to) <= 5 * 86400000 && (r.content?.platform ?? "all") === "all";
  });
  const t = last?.content.summary?.totals;
  if (!d && !t) return null;
  return { promised: d?.promised ?? 0, posted: d?.posted ?? 0, last: t ? { range: last!.content.range, views: t.views, videos: t.videos, rate: t.rate } : null };
}
