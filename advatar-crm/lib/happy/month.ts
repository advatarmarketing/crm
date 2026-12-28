import { plain } from "@/lib/plain-error";
import "server-only";
import { loadDelivered } from "@/lib/delivered";
import { makeReport } from "@/lib/performance/make";
import { applyToVideoPosts } from "@/lib/social/sync";

/**
 * The month-end pack (0095): on the first working day after a client's month
 * ends, their report drafts itself. It's only ever a draft. Their client lead
 * checks it, writes three lines and sends it.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const london = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const longDay = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "28 Nov to 27 Dec", or "December 2026" when it's a whole calendar month. */
export function monthLabel(from: string, to: string): string {
  const end = new Date(`${to}T12:00:00Z`);
  const whole = from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && new Date(end.getTime() + 86400000).getUTCDate() === 1;
  return whole ? end.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : `${longDay(from)} to ${longDay(to)}`;
}

export async function draftFor(db: Db, admin: Db, o: { clientId: string; from: string; to: string; userId: string | null }) {
  for (const p of ["instagram", "tiktok", "facebook", "linkedin", "x"] as const) await applyToVideoPosts(admin, o.clientId, p).catch(() => 0);
  return makeReport(db, { ...o, range: monthLabel(o.from, o.to), auto: true });
}

export async function draftMonthReports(admin: Db, now: Date, until: number): Promise<number> {
  const today = london(now);
  const hour = Number(now.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).slice(0, 2));
  if (hour < 7 || hour > 20) return 0;
  const [{ data: set, error }, { data: runs }] = await Promise.all([
    admin.from("system_settings").select("days, happy_since").maybeSingle(),
    admin.from("client_stage_runs").select("client_id, period_start, period_end, clients!inner(stage, internal_kind)").eq("stage_id", 11).eq("state", "open").lt("period_end", today).not("period_start", "is", null).order("period_end"),
  ]);
  if (error || !set) return 0;
  const weekday = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  if (Array.isArray(set.days) && !set.days.includes(weekday)) return 0;

  let made = 0;
  for (const r of (runs ?? []) as { client_id: string; period_start: string; period_end: string; clients: { stage: string; internal_kind: string | null } }[]) {
    if (Date.now() > until) break;
    if (r.clients.stage !== "active" || r.clients.internal_kind) continue;
    const { data: pack } = await admin.from("month_packs").select("tries, tried_at, report_id").eq("client_id", r.client_id).eq("period_end", r.period_end).maybeSingle();
    if (pack && (pack.report_id || pack.tries >= 3 || now.getTime() - Date.parse(pack.tried_at) < 20 * 3600000)) continue;
    // Somebody has already made it by hand, or it was drafted and thrown away.
    const { data: there } = await admin.from("performance_reports").select("id").eq("client_id", r.client_id).gte("created_at", `${r.period_end}T00:00:00Z`).limit(1);
    if (there?.length) continue;
    // Claimed before the slow part, so two runs at once can't both write one.
    const at = now.toISOString();
    const claim = pack
      ? await admin.from("month_packs").update({ tries: pack.tries + 1, tried_at: at }).eq("client_id", r.client_id).eq("period_end", r.period_end).eq("tries", pack.tries).select("client_id")
      : await admin.from("month_packs").insert({ client_id: r.client_id, period_end: r.period_end, tries: 1, tried_at: at }).select("client_id");
    if (claim.error || !claim.data?.length) continue;
    const res = await draftFor(admin, admin, { clientId: r.client_id, from: r.period_start, to: r.period_end, userId: null }).catch((e) => ({ error: e instanceof Error ? plain(e) : "It failed.", id: undefined }));
    const why = res.id ? null : /no videos/i.test(res.error ?? "") ? "None of this month's videos have numbers yet. Add them on Performance, then draft it there." : "It didn't work this time. It'll try again tomorrow, or draft it on Performance.";
    await admin.rpc("month_drafted", { p_client: r.client_id, p_end: r.period_end, p_report: res.id ?? null, p_problem: why });
    if (res.id) made += 1;
  }
  return made;
}

/** Once a morning: is anyone behind on what we promised them? */
export async function checkBehind(admin: Db, now: Date): Promise<void> {
  const { data: clients } = await admin.from("clients").select("id").eq("stage", "active").is("internal_kind", null);
  const { data: gone } = await admin.from("client_systems").select("client_id").not("ended", "is", null);
  const left = new Set(((gone ?? []) as { client_id: string }[]).map((x) => x.client_id));
  for (const c of (clients ?? []) as { id: string }[]) {
    if (left.has(c.id)) continue;
    const d = await loadDelivered(admin, c.id, now).catch(() => null);
    if (!d) continue;
    const reason = d.owed ? `We're ${d.owed} video${d.owed === 1 ? "" : "s"} behind what we promised this month: ${d.posted} posted, and ${d.posted + d.owed} should have been by now.` : null;
    await admin.rpc("happy_behind", { p_client: c.id, p_month: d.from, p_reason: reason });
  }
}
