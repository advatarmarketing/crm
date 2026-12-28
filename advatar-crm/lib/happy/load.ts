import type { ReportContent } from "@/lib/performance/read";
import { addMonths, type Action, type Flag, type Happy, type Rescue, type Review, type Score, type StoryRow } from "./types";

/** Reading happy clients (0095). RLS decides what each person gets. Null before 0095 is run. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const SCORE = "id, score, words, kind, asked_on, added_by, created_at";
const RESCUE = "id, client_id, reason, started_at, started_by, their_words, wrong, fix, fix_by, what, doing, need, ceo_call, score_after, change, finished_at, stopped_why";
export const ACTION = "id, client_id, kind, key, rescue_id, call_id, position, text, how, owner, message_key, due_at, done_at";
const londonDay = (iso: string | number) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Our nth working day from now, the same way the database counts it. */
function workdaysOn(from: string, n: number, days: unknown): string {
  const open = Array.isArray(days) && days.length ? (days as number[]) : [1, 2, 3, 4, 5];
  let d = new Date(`${from}T12:00:00Z`);
  for (let i = 0, left = n; left > 0 && i < 60; i++) {
    d = new Date(d.getTime() + 86400000);
    if (open.includes(d.getUTCDay() || 7)) left -= 1;
  }
  return d.toISOString().slice(0, 10);
}

export async function loadHappy(db: Db, clientId: string, now = Date.now()): Promise<Happy | null> {
  try {
    const [scores, flags, rescues, actions, wins, review, sent, sys, stories, packs, runs, calls, messages, step, words, set] = await Promise.all([
      db.from("client_scores").select(SCORE).eq("client_id", clientId).order("asked_on", { ascending: false }).order("created_at", { ascending: false }).limit(24),
      db.from("client_flags").select("id, kind, reason, raised_at").eq("client_id", clientId).is("closed_at", null).order("raised_at"),
      db.from("client_rescues").select(RESCUE).eq("client_id", clientId).order("started_at", { ascending: false }).limit(10),
      db.from("client_actions").select(ACTION).eq("client_id", clientId).or(`done_at.is.null,done_at.gte.${new Date(now - 45 * 86400000).toISOString()}`).order("position").order("due_at").limit(100),
      db.from("client_wins").select("id, what, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(5),
      db.from("client_reviews").select("asked_at, reminded_at, done_at").eq("client_id", clientId).maybeSingle(),
      db.from("client_systems").select("client_id, clients!client_systems_client_id_fkey(name, stage)").eq("referred_by_client", clientId),
      db.from("client_systems").select("signed_on").eq("client_id", clientId).maybeSingle(),
      db.from("client_stories").select("kind, status, shared_at, published_at").eq("client_id", clientId),
      db.from("month_packs").select("period_end, report_id, problem").eq("client_id", clientId).order("period_end", { ascending: false }).limit(3),
      db.from("client_stage_runs").select("label, period_start, period_end").eq("client_id", clientId).eq("stage_id", 11).eq("state", "open").order("period_end", { ascending: false }).limit(1),
      db.from("sales_calls").select("id").eq("client_id", clientId).eq("call", "monthly").is("finished_at", null).gte("started_at", new Date(now - 3 * 3600000).toISOString()).limit(1),
      db.from("system_messages").select("id, key").in("key", ["m31", "m32", "m33", "m34", "m35", "m36", "m37", "m38", "m39", "m45"]).eq("active", true),
      db.from("client_steps").select("due_at, system_steps!inner(key)").eq("client_id", clientId).eq("system_steps.key", "s12-review").is("done_at", null).limit(1),
      db.from("sales_script").select("id").eq("call", "monthly").eq("active", true).limit(1),
      db.from("system_settings").select("days").maybeSingle(),
    ]);
    if (scores.error) return null;
    const all = (rescues.data ?? []) as Rescue[];
    const run = runs.data?.[0] as { label: string | null; period_start: string; period_end: string } | undefined;
    let month: Happy["month"] = null;
    if (run && run.period_end <= londonDay(now)) {
      const pack = ((packs.data ?? []) as { period_end: string; report_id: string | null; problem: string | null }[]).find((p) => p.period_end === run.period_end);
      const { data: reps } = await db.from("performance_reports").select("id, auto, checked_at, sent_at").eq("client_id", clientId).gte("created_at", `${run.period_end}T00:00:00Z`).order("created_at", { ascending: false }).limit(1);
      const rep = reps?.[0];
      month = { label: run.label ?? "This month", reportId: rep?.id ?? null, checked: Boolean(rep && (!rep.auto || rep.checked_at)), sent: Boolean(rep?.sent_at), problem: rep ? null : pack?.problem ?? null, from: run.period_start, to: run.period_end };
    }
    return {
      scores: (scores.data ?? []) as Score[],
      flags: (flags.data ?? []) as Flag[],
      rescue: all.find((r) => !r.finished_at) ?? null,
      past: all.filter((r) => r.finished_at),
      actions: (actions.data ?? []) as Action[],
      wins: wins.data ?? [],
      review: (review.data as Review | null) ?? null,
      reviewDue: step.data?.[0]?.due_at ?? null,
      sent: ((sent.data ?? []) as Db[]).map((r) => ({ id: r.client_id, name: r.clients?.name?.trim() || "Someone", joined: r.clients?.stage === "active" })),
      signedOn: sys.data?.signed_on ?? null,
      stories: stories.data ?? [],
      month,
      openMeeting: Boolean(calls.data?.length),
      meetingReady: Boolean(words.data?.length),
      messages: Object.fromEntries(((messages.data ?? []) as { id: string; key: string }[]).map((m) => [m.key, m.id])),
      today: londonDay(now),
      lastDay: workdaysOn(londonDay(now), 3, set.data?.days),
    };
  } catch {
    return null;
  }
}

export interface HappyRow {
  id: string;
  name: string;
  lead: string | null;
  score: number | null;
  before: number | null;
  askedOn: string | null;
  /** Why they're flagged, in plain words. */
  reasons: string[];
  rescue: { ceo: boolean; days: number; left: number } | null;
  review: "done" | "reminded" | "asked" | "not yet";
  renewOn: string | null;
  sent: number;
}
export interface HappyAll {
  rows: HappyRow[];
  months: { clientId: string; name: string; label: string; reportId: string | null; checked: boolean; sent: boolean; problem: string | null; met: boolean }[];
  lessons: { id: string; clientId: string; name: string; change: string; at: string }[];
  gift: string | null;
}

/** Every client this person can see: how happy, what's wrong, and where this month's report is. */
export async function loadHappyAll(db: Db, names: Map<string, string>, now = Date.now()): Promise<HappyAll | null> {
  try {
    const [clients, sys, scores, flags, rescues, reviews, left, runs, settings] = await Promise.all([
      db.from("clients").select("id, name, internal_kind").eq("stage", "active").order("name"),
      db.from("client_systems").select("client_id, signed_on, lead_id, ended, referred_by_client"),
      db.from("client_scores").select("client_id, score, asked_on").order("asked_on", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
      db.from("client_flags").select("client_id, reason").is("closed_at", null).order("raised_at"),
      db.from("client_rescues").select(RESCUE).order("started_at", { ascending: false }).limit(300),
      db.from("client_reviews").select("client_id, asked_at, reminded_at, done_at"),
      db.from("client_actions").select("rescue_id").not("rescue_id", "is", null).is("done_at", null),
      db.from("client_stage_runs").select("client_id, label, period_end, id").eq("stage_id", 11).eq("state", "open").lte("period_end", londonDay(now)),
      db.from("system_settings").select("referral_gift").maybeSingle(),
    ]);
    if (scores.error || flags.error) return null;
    const systems = (sys.data ?? []) as { client_id: string; signed_on: string | null; lead_id: string | null; ended: string | null; referred_by_client: string | null }[];
    const sysOf = new Map(systems.map((s) => [s.client_id, s]));
    const list = ((clients.data ?? []) as { id: string; name: string | null; internal_kind: string | null }[]).filter((c) => !c.internal_kind && !sysOf.get(c.id)?.ended);
    const nameOf = new Map(list.map((c) => [c.id, c.name?.trim() || "Untitled client"]));
    const all = (rescues.data ?? []) as (Rescue & { client_id: string })[];
    const rows = list
      .map((c): HappyRow => {
        const mine = ((scores.data ?? []) as { client_id: string; score: number; asked_on: string }[]).filter((s) => s.client_id === c.id);
        const r = all.find((x) => x.client_id === c.id && !x.finished_at);
        const rev = ((reviews.data ?? []) as (Review & { client_id: string })[]).find((x) => x.client_id === c.id);
        const s = sysOf.get(c.id);
        // The renewal that's coming, or that has just gone past.
        let renew = s?.signed_on ? addMonths(s.signed_on, 3) : null;
        if (renew && Date.parse(renew) < now - 14 * 86400000) renew = null;
        return {
          id: c.id,
          name: nameOf.get(c.id)!,
          lead: s?.lead_id ? names.get(s.lead_id) ?? null : null,
          score: mine[0]?.score ?? null,
          before: mine[1]?.score ?? null,
          askedOn: mine[0]?.asked_on ?? null,
          reasons: ((flags.data ?? []) as { client_id: string; reason: string }[]).filter((f) => f.client_id === c.id).map((f) => f.reason),
          rescue: r ? { ceo: Boolean(r.ceo_call), days: Math.floor((now - Date.parse(r.started_at)) / 86400000), left: ((left.data ?? []) as { rescue_id: string }[]).filter((a) => a.rescue_id === r.id).length } : null,
          review: rev?.done_at ? "done" : rev?.reminded_at ? "reminded" : rev?.asked_at ? "asked" : "not yet",
          renewOn: renew,
          sent: systems.filter((x) => x.referred_by_client === c.id).length,
        };
      })
      .sort((a, b) => Number(Boolean(b.rescue)) - Number(Boolean(a.rescue)) || b.reasons.length - a.reasons.length || (a.score ?? 11) - (b.score ?? 11) || a.name.localeCompare(b.name));

    const open = ((runs.data ?? []) as { client_id: string; label: string | null; period_end: string; id: string }[]).filter((r) => nameOf.has(r.client_id));
    const from = open.map((r) => r.period_end).sort()[0];
    const [reps, packs, met] = open.length
      ? await Promise.all([
          db.from("performance_reports").select("id, client_id, auto, checked_at, sent_at, created_at").in("client_id", open.map((r) => r.client_id)).gte("created_at", `${from}T00:00:00Z`).order("created_at", { ascending: false }).limit(500),
          db.from("month_packs").select("client_id, period_end, problem").gte("period_end", from),
          db.from("client_steps").select("run_id, system_steps!inner(key)").in("run_id", open.map((r) => r.id)).eq("system_steps.key", "s11-meeting").not("done_at", "is", null),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];
    const months = open
      .map((r) => {
        const rep = ((reps.data ?? []) as Db[]).find((x) => x.client_id === r.client_id && londonDay(x.created_at) >= r.period_end);
        const pack = ((packs.data ?? []) as Db[]).find((x) => x.client_id === r.client_id && x.period_end === r.period_end);
        return { clientId: r.client_id, name: nameOf.get(r.client_id)!, label: r.label ?? "", reportId: (rep?.id as string) ?? null, checked: Boolean(rep && (!rep.auto || rep.checked_at)), sent: Boolean(rep?.sent_at), problem: rep ? null : (pack?.problem as string) ?? null, met: ((met.data ?? []) as Db[]).some((x) => x.run_id === r.id) };
      })
      .sort((a, b) => Number(a.sent) - Number(b.sent) || Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name));
    return {
      rows,
      months,
      lessons: all.filter((r) => r.change && r.finished_at).slice(0, 20).map((r) => ({ id: r.id, clientId: r.client_id, name: nameOf.get(r.client_id) ?? "A past client", change: r.change!, at: r.finished_at! })),
      gift: settings.data?.referral_gift ?? null,
    };
  } catch {
    return null;
  }
}

/** Clients with something wrong right now, for the top of the dashboard. */
export async function loadNeedsYou(db: Db): Promise<{ id: string; name: string; reasons: string[]; call: boolean }[]> {
  const [flags, rescues] = await Promise.all([
    db.from("client_flags").select("client_id, reason, clients(name)").is("closed_at", null).order("raised_at"),
    db.from("client_rescues").select("client_id, reason, ceo_call, clients(name)").is("finished_at", null).order("started_at"),
  ]);
  if (flags.error || rescues.error) return [];
  const out = new Map<string, { id: string; name: string; reasons: string[]; call: boolean }>();
  for (const r of [...(rescues.data ?? []), ...(flags.data ?? [])] as Db[]) {
    const x: { id: string; name: string; reasons: string[]; call: boolean } = out.get(r.client_id) ?? { id: r.client_id, name: r.clients?.name?.trim() || "A client", reasons: [], call: false };
    if (!x.reasons.includes(r.reason)) x.reasons.push(r.reason);
    if (r.ceo_call) x.call = true;
    out.set(r.client_id, x);
  }
  return [...out.values()].sort((a, b) => Number(b.call) - Number(a.call));
}

/** What the monthly meeting shows: the best video, promised against delivered, the results and the next shoot. */
export interface MeetingFacts {
  best: { title: string; views: number; url: string | null } | null;
  delivered: { promised: number; posted: number } | null;
  report: { id: string; range: string; headline: string; content: ReportContent; sent: boolean } | null;
  shoot: string | null;
  recap: string | null;
}
export async function loadMeeting(db: Db, clientId: string, now = Date.now()): Promise<MeetingFacts> {
  const [reps, shoot, msg] = await Promise.all([
    db.from("performance_reports").select("id, content, sent_at").eq("client_id", clientId).gte("created_at", new Date(now - 45 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(1),
    db.from("schedule_events").select("starts_at, event_categories!inner(name)").eq("client_id", clientId).ilike("event_categories.name", "%shoot%").gte("starts_at", new Date(now).toISOString()).order("starts_at").limit(1),
    db.from("system_messages").select("id").eq("key", "m31").eq("active", true).maybeSingle(),
  ]);
  const r = reps.data?.[0] as { id: string; content: ReportContent; sent_at: string | null } | undefined;
  const top = r?.content.summary?.ranked?.[0];
  const { data: link } = top ? await db.from("video_posts").select("url, views").eq("video_id", top.id).order("views", { ascending: false, nullsFirst: false }).limit(1) : { data: null };
  return {
    best: top ? { title: top.title ?? top.name, views: top.views, url: link?.[0]?.url ?? null } : null,
    delivered: r?.content.month?.promised ? { promised: r.content.month.promised, posted: r.content.month.posted } : null,
    report: r ? { id: r.id, range: r.content.range, headline: r.content.analysis.headline, content: r.content, sent: Boolean(r.sent_at) } : null,
    shoot: shoot.data?.[0]?.starts_at ?? null,
    recap: msg.data?.id ?? null,
  };
}
