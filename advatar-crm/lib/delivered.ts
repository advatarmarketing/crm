import { packageCount, addDays, monthBounds } from "@/lib/videos";
import { packageFromRow } from "@/lib/packages";

/**
 * Promised against delivered: what their package gives them this month, and
 * what has really been posted. The team and the client both see this one sum.
 */
export interface Delivered {
  promised: number;
  posted: number;
  /** How many should be out by the end of yesterday. */
  due: number;
  from: string;
  to: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const londonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);

export async function loadDelivered(supabase: Db, clientId: string, now = new Date()): Promise<Delivered | null> {
  const today = londonDay(now);
  const [pkgRes, cycleRes, clientRes] = await Promise.all([
    supabase.from("client_packages").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.from("content_cycles").select("starts_on, ends_on").eq("client_id", clientId).lte("starts_on", today).gte("ends_on", today).order("number", { ascending: false }).limit(1),
    supabase.from("clients").select("posting_started_on").eq("id", clientId).maybeSingle(),
  ]);
  if (!pkgRes.data) return null;
  const pkg = packageFromRow(pkgRes.data);
  const cycle = cycleRes.data?.[0] as { starts_on: string; ends_on: string } | undefined;
  const month = cycle ? { from: cycle.starts_on, to: cycle.ends_on } : monthBounds(today);
  const start = clientRes.data?.posting_started_on as string | null | undefined;
  if (start && start > month.to) return null;
  const from = !cycle && start && start > month.from ? start : month.from;
  // A day either side for London against UTC, then placed on its London day.
  const { data, error } = await supabase.from("content_videos").select("posted_at").eq("client_id", clientId).gte("posted_at", `${addDays(from, -1)}T00:00:00Z`).lte("posted_at", `${addDays(month.to, 1)}T23:59:59Z`);
  if (error) return null;
  const posted = (data as { posted_at: string }[]).filter((v) => {
    const d = londonDay(new Date(v.posted_at));
    return d >= from && d <= month.to;
  }).length;
  const promised = packageCount(pkg, from, month.to);
  if (!promised) return null;
  return { promised, posted, due: today > from ? packageCount(pkg, from, addDays(today, -1)) : 0, from, to: month.to };
}

export function deliveredWords(d: Delivered): { count: string; state: string; behind: number } {
  const behind = Math.max(0, d.due - d.posted);
  return {
    count: `${d.posted} of ${d.promised} videos this month`,
    state: d.posted >= d.promised ? "all delivered" : behind ? `${behind} to catch up` : "on track",
    behind,
  };
}
