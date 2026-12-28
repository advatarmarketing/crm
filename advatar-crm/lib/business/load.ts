import "server-only";
import { parseContent } from "@/lib/proposals/schema";
import { cleanChoice, linePrice, slidesFor } from "@/lib/proposals/pricing";
import { packageFromRow, type PackageSettings } from "@/lib/packages";
import { addDays, packageCount } from "@/lib/videos";
import { addMonths } from "@/lib/happy/types";
import { monthsBack, truthsToday } from "./numbers";
import { londonDay, type Decision, type Facts, type Hire, type HirePerson, type Plan, type Word } from "./types";

/**
 * Reads everything The Business page needs (0097). The page is the CEO's; the
 * daily check runs the same sums with the server's own login. Only the CEO's
 * login gets any of the private rows back, whatever page asks.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/** Every row, a thousand at a time. A table that isn't there yet gives none. */
async function every(make: (a: number, b: number) => Db): Promise<Row[]> {
  const out: Row[] = [];
  for (let a = 0; a < 20000; a += 1000) {
    const { data, error } = await make(a, a + 999);
    if (error) return out;
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function loadWords(db: Db): Promise<Word[] | null> {
  const { data, error } = await db.from("business_words").select("id, key, kind, position, title, body, meta").order("position");
  return error ? null : (data as Word[]);
}

/** The hours in the price they agreed: every line charged by the hour, for one month. */
function hoursIn(raw: unknown, choice: unknown): { hours: number; perVideo: [number, number] | null } | null {
  const parsed = parseContent(raw);
  if (!parsed.ok) return null;
  const pick = cleanChoice(parsed.content, choice as never);
  let hours = 0;
  let perVideo: [number, number] | null = null;
  for (const slide of slidesFor(parsed.content, pick.package)) {
    for (const line of slide.lines ?? []) {
      const qty = line.qty?.[pick.package] ?? 0;
      if (line.mode !== "hours" || line.oneOff || !qty) continue;
      // At £1 an hour the price of a line is its hours.
      const h = linePrice(line, qty, 1);
      hours += h;
      const seen = String(line.expect?.[pick.package] ?? "").match(/(\d+)(?:\D+(\d+))?/);
      if (seen && !perVideo) perVideo = [h / Number(seen[2] ?? seen[1]), h / Number(seen[1])];
    }
  }
  return hours > 0 ? { hours, perVideo } : null;
}

export async function loadFacts(db: Db, now = new Date()): Promise<Facts> {
  const today = londonDay(now);
  const months = monthsBack(today);
  const first = months[months.length - 1];
  // Six months for the ones that look further back.
  const since = `${addDays(today, -190)}T00:00:00Z`;
  const [clients, systems, finance, settings, events, cats, calls, fathom, missed, shows, invoices, scores, packages, videos, cycles, rescues, steps, runs, stepWords, profiles, levels, uploads, work, costs, spend, truths, said, proposals] = await Promise.all([
    every((a, b) => db.from("clients").select("id, name, stage, created_at, internal_kind, posting_started_on, from_proposal_id").order("id").range(a, b)),
    every((a, b) => db.from("client_systems").select("client_id, stage_id, signed_on, how_came, referred_by, referred_by_client, ended, ended_at, joined_at, videographer_id").order("client_id").range(a, b)),
    every((a, b) => db.from("client_finance").select("client_id, monthly_value").order("client_id").range(a, b)),
    db.from("system_settings").select("started_at").maybeSingle(),
    every((a, b) => db.from("schedule_events").select("id, client_id, starts_at, category_id").not("client_id", "is", null).gte("starts_at", since).order("id").range(a, b)),
    db.from("event_categories").select("id, name"),
    every((a, b) => db.from("sales_calls").select("id, client_id, call, started_by, started_at, finished_at, outcome").in("call", ["discovery", "meeting"]).gte("started_at", since).order("id").range(a, b)),
    every((a, b) => db.from("fathom_calls").select("client_id, started_at, sales_call_id").not("client_id", "is", null).gte("started_at", since).order("id").range(a, b)),
    every((a, b) => db.from("client_messages").select("client_id, sent_at, system_messages!inner(key)").eq("system_messages.key", "m07").gte("sent_at", since).order("sent_at").range(a, b)),
    every((a, b) => db.from("call_shows").select("event_id, came").order("event_id").range(a, b)),
    every((a, b) => db.from("invoices").select("client_id, amount, paid_at").eq("status", "paid").not("paid_at", "is", null).gte("paid_at", since).order("id").range(a, b)),
    every((a, b) => db.from("client_scores").select("client_id, asked_on, score").gte("asked_on", addDays(today, -190)).order("id").range(a, b)),
    every((a, b) => db.from("client_packages").select("*").order("client_id").range(a, b)),
    every((a, b) => db.from("content_videos").select("client_id, publish_on, posted_at").order("id").range(a, b)),
    every((a, b) => db.from("content_cycles").select("client_id, starts_on, ends_on, number").lte("starts_on", today).gte("ends_on", today).order("number", { ascending: false }).range(a, b)),
    every((a, b) => db.from("client_rescues").select("client_id, ceo_call, started_at, finished_at").order("id").range(a, b)),
    every((a, b) => db.from("client_steps").select("client_id, stage_id, step_id, due_at, done_at, skipped_at, client_stage_runs!inner(state, cycle)").or(`done_at.is.null,stage_id.lte.8`).order("id").range(a, b)),
    every((a, b) => db.from("client_stage_runs").select("client_id, stage_id, state, cycle").lte("stage_id", 9).order("id").range(a, b)),
    db.from("system_steps").select("id, must"),
    every((a, b) => db.from("profiles").select("id, full_name, role").neq("role", "client").order("id").range(a, b)),
    every((a, b) => db.from("journey_members").select("profile_id, journey_levels(load_max)").order("profile_id").range(a, b)),
    every((a, b) => db.from("submissions").select("id, client_id, updated_at").eq("status", "approved").eq("kind", "video").gte("updated_at", `${addDays(today, -31)}T00:00:00Z`).order("id").range(a, b)),
    every((a, b) => db.from("work_hours").select("client_id, kind, hours, day, submission_id").gte("day", addDays(today, -90)).order("id").range(a, b)),
    every((a, b) => db.from("business_costs").select("client_id, people, tools, hours").order("client_id").range(a, b)),
    every((a, b) => db.from("business_spend").select("month, amount, note").gte("month", first).order("month").range(a, b)),
    every((a, b) => db.from("business_true").select("key, ok, since, checked_on").order("key").range(a, b)),
    every((a, b) => db.from("messages").select("sender_id, created_at, message_threads!inner(client_id)").not("message_threads.client_id", "is", null).eq("sender_role", "ceo").gte("created_at", `${addDays(today, -30)}T00:00:00Z`).order("id").range(a, b)),
    every((a, b) => db.from("proposals").select("id, client_id, content, choice, paid_at").not("paid_at", "is", null).order("paid_at", { ascending: false }).range(a, b)),
  ]);

  const real = clients.filter((c) => !c.internal_kind);
  const ok = new Set(real.map((c) => c.id));
  const sys = new Map(systems.map((s) => [s.client_id, s]));
  const pay = new Map(finance.map((f) => [f.client_id, f.monthly_value === null ? null : Number(f.monthly_value)]));
  const began = settings.data?.started_at ? londonDay(settings.data.started_at) : null;
  const facts: Facts["clients"] = real.map((c) => {
    const s = sys.get(c.id);
    const active = c.stage === "active" && !s?.ended;
    return {
      id: c.id,
      name: c.name?.trim() || "Untitled client",
      active,
      created: londonDay(c.created_at),
      // Here before the CRM kept track, or put straight in as a client.
      existing: s?.how_came === "existing" || (c.stage === "active" && !s?.how_came && !c.from_proposal_id),
      signed: s?.signed_on ?? null,
      left: s?.ended === "left" && s.ended_at ? londonDay(s.ended_at) : null,
      referred: Boolean(s?.referred_by_client || s?.referred_by?.trim() || s?.how_came === "referred"),
      how: s?.how_came ?? null,
      monthly: pay.get(c.id) ?? null,
    };
  });
  const byId = new Map(facts.map((c) => [c.id, c]));

  // ---- calls and meetings
  const cat = new Map(((cats.data ?? []) as Row[]).map((k) => [k.id, String(k.name).toLowerCase()]));
  const near = (a: string, b: string, by = 1) => Math.abs(Date.parse(a) - Date.parse(b)) <= by * 86400000;
  const told = new Map(shows.map((s) => [s.event_id, s.came as boolean]));
  const discovery = calls.filter((c) => c.call === "discovery" && ok.has(c.client_id)).map((c) => ({ client: c.client_id as string, day: londonDay(c.started_at) }));
  const recorded = fathom.map((f) => ({ client: f.client_id as string, day: londonDay(f.started_at) }));
  const missedOn = missed.map((m) => ({ client: m.client_id as string, day: londonDay(m.sent_at) }));
  const booked: Facts["calls"] = [];
  for (const e of events) {
    const c = byId.get(e.client_id);
    if (!c || !cat.get(e.category_id)?.startsWith("call")) continue;
    const day = londonDay(e.starts_at);
    // Once they've joined it's not a sales call any more.
    if (c.existing || (c.signed && day >= c.signed)) continue;
    const on = (rows: { client: string; day: string }[], by = 1) => rows.some((r) => r.client === c.id && near(r.day, day, by));
    const came = told.get(e.id) ?? (on(discovery) || on(recorded) ? true : missedOn.some((m) => m.client === c.id && m.day >= day && m.day <= addDays(day, 2)) ? false : null);
    booked.push({ id: e.id, client: c.id, day, came: day > today ? null : came });
  }
  for (const d of discovery) if (!booked.some((b) => b.client === d.client && near(b.day, d.day))) booked.push({ id: null, client: d.client, day: d.day, came: true });
  // One meeting for each client a month: the last one.
  const meetings = new Map<string, Facts["meetings"][number]>();
  for (const m of calls.filter((c) => c.call === "meeting" && c.finished_at && ok.has(c.client_id)).sort((a, b) => (a.started_at < b.started_at ? -1 : 1))) {
    const c = byId.get(m.client_id)!;
    const day = londonDay(m.started_at);
    const lost = sys.get(c.id)?.ended === "lost";
    const yes = m.outcome === "yes" || (c.signed !== null && c.signed >= day && c.signed <= addDays(day, 45)) ? true : m.outcome === "no" || lost ? false : null;
    meetings.set(`${c.id}:${day.slice(0, 7)}`, { client: c.id, day, yes, by: m.started_by });
  }

  // ---- videos promised and posted
  const posts = new Map<string, string[]>();
  const planned = new Map<string, string>();
  for (const v of videos) {
    if (v.posted_at) posts.set(v.client_id, [...(posts.get(v.client_id) ?? []), londonDay(v.posted_at)]);
    if (v.publish_on && (!planned.has(v.client_id) || v.publish_on < planned.get(v.client_id)!)) planned.set(v.client_id, v.publish_on);
  }
  const delivered: Facts["delivered"] = [];
  const behind: Facts["behind"] = [];
  for (const p of packages) {
    const c = byId.get(p.client_id);
    if (!c || (!c.active && !c.left)) continue;
    const row = clients.find((x) => x.id === c.id)!;
    const start: string | null = row.posting_started_on ?? planned.get(c.id) ?? null;
    if (!start) continue;
    const pkg: PackageSettings = packageFromRow(p);
    const mine = posts.get(c.id) ?? [];
    for (const m of months) {
      const end = [addDays(addMonths(m, 1), -1), addDays(today, -1), c.left ?? "9999"].sort()[0];
      const from = start > m ? start : m;
      if (end < from) continue;
      delivered.push({ client: c.id, month: m, promised: packageCount(pkg, from, end), posted: mine.filter((d) => d >= from && d < addMonths(m, 1)).length });
    }
    if (!c.active) continue;
    // The same rule as everywhere else: out by 3 days ago, in their month.
    const cy = cycles.find((x) => x.client_id === c.id);
    const from = cy ? cy.starts_on : start > months[0] ? start : months[0];
    const owed = addDays(today, -3) >= from && start <= today ? packageCount(pkg, from, addDays(today, -3)) - mine.filter((d) => d >= from).length : 0;
    if (owed > 0) behind.push({ client: c.id, videos: owed });
  }

  // ---- steps
  const must = new Set(((stepWords.data ?? []) as Row[]).filter((s) => s.must).map((s) => s.id));
  const lateBy = new Map<string, number>();
  const cut = new Date(now.getTime() - 2 * 86400000).toISOString();
  const missing = new Map<string, number>();
  for (const s of steps) {
    if (!ok.has(s.client_id) || !must.has(s.step_id)) continue;
    const open = !s.done_at && !s.skipped_at && s.client_stage_runs?.state === "open";
    if (open && s.due_at && s.due_at < cut) lateBy.set(s.client_id, (lateBy.get(s.client_id) ?? 0) + 1);
    // Skipped counts as missing: "from start to finish" means all of it.
    if (s.stage_id >= 5 && s.stage_id <= 8 && !s.done_at) missing.set(s.client_id, (missing.get(s.client_id) ?? 0) + 1);
  }
  const half = addDays(today, -183);
  const past = new Set(runs.filter((r) => r.stage_id === 8 && r.state === "done").map((r) => r.client_id));
  const whole = facts.filter((c) => !c.existing && c.signed && c.signed >= half).map((c) => ({ client: c.id, missing: (missing.get(c.id) ?? 0) + (past.has(c.id) ? 0 : 1) }));

  const filming = new Map<string, number>();
  for (const s of systems) if (s.videographer_id && byId.get(s.client_id)?.active) filming.set(s.videographer_id, (filming.get(s.videographer_id) ?? 0) + 1);
  const max = new Map(levels.map((l) => [l.profile_id, l.journey_levels?.load_max ?? null]));
  const person = (p: Row) => p.full_name?.trim() || "Someone";

  const price: Facts["price"] = [];
  for (const p of proposals) {
    const id = p.client_id ?? real.find((c) => c.from_proposal_id === p.id)?.id;
    if (!id || !byId.get(id)?.active || price.some((x) => x.client === id)) continue;
    const h = hoursIn(p.content, p.choice);
    if (h) price.push({ client: id, ...h });
  }

  return {
    today,
    began,
    clients: facts,
    calls: booked,
    meetings: [...meetings.values()],
    paid: invoices.filter((i) => ok.has(i.client_id)).map((i) => ({ client: i.client_id, day: londonDay(i.paid_at), amount: Number(i.amount) || 0 })),
    scores: scores.filter((s) => ok.has(s.client_id)).map((s) => ({ client: s.client_id, day: s.asked_on, score: Number(s.score) })),
    delivered,
    behind,
    late: [...lateBy].filter(([id]) => byId.get(id)?.active).map(([client, n]) => ({ client, steps: n })),
    rescues: rescues.filter((r) => !r.finished_at && ok.has(r.client_id)).map((r) => r.client_id),
    whole,
    ceoAnswers: said.filter((m) => ok.has(m.message_threads?.client_id)).length + rescues.filter((r) => r.ceo_call && r.started_at >= `${addDays(today, -30)}T00:00:00Z`).length,
    ceo: profiles.filter((p) => p.role === "ceo").map((p) => p.id),
    people: profiles.map((p) => ({ id: p.id, name: person(p), role: p.role, max: max.get(p.id) ?? null, filming: filming.get(p.id) ?? 0 })),
    names: Object.fromEntries(profiles.map((p) => [p.id, person(p)])),
    finished: uploads.filter((u) => ok.has(u.client_id)).map((u) => ({ id: u.id, client: u.client_id, day: londonDay(u.updated_at) })),
    hours: work.map((h) => ({ client: h.client_id, kind: h.kind, hours: Number(h.hours), day: h.day, video: h.submission_id })),
    costs: costs.map((c) => ({ client: c.client_id, people: c.people === null ? null : Number(c.people), tools: c.tools === null ? null : Number(c.tools), hours: c.hours === null ? null : Number(c.hours) })),
    price,
    spend: spend.map((s) => ({ month: s.month, amount: Number(s.amount), note: s.note })),
    truths: truths.map((t) => ({ key: t.key, ok: t.ok, since: t.since, checked: t.checked_on })),
  };
}

/** Once a day, from the CRM's own timer: which lines about the next size are true. Nothing happens before 0097. */
export async function keepTruths(admin: Db, now: Date): Promise<void> {
  const day = londonDay(now);
  const { data, error } = await admin.from("business_true").select("checked_on").eq("by_hand", false).order("checked_on", { ascending: false }).limit(1);
  if (error || data?.[0]?.checked_on === day) return;
  const words = await loadWords(admin);
  if (!words?.length) return;
  await admin.rpc("business_keep", { p: truthsToday(await loadFacts(admin, now), words), p_day: day });
}

/** How many decisions wait for the CEO. The database gives anyone else only what they've asked themselves, so this asks who's looking. */
export async function loadDecisionsWaiting(db: Db): Promise<number> {
  const { data: ceo } = await db.rpc("is_ceo_role");
  if (!ceo) return 0;
  const { count } = await db.from("decisions").select("id", { count: "exact", head: true }).is("answer", null).is("withdrawn_at", null);
  return count ?? 0;
}

export interface Mine {
  plan: Plan | null;
  check: { on_track: boolean; note: string | null } | null;
  decisions: Decision[];
  /** Waiting for the CEO somewhere else in the CRM already. */
  waiting: { id: string; title: string; sub: string; href: string }[];
  time: { id: string; day: string; hours: number; what: string; only_me: boolean }[];
  ticks: string[];
  closed: number;
  hires: Hire[];
  applicants: HirePerson[];
  unmarked: { id: string; client: string; day: string }[];
}

/** The CEO's own bits: the plan, decisions, the week and hiring. */
export async function loadMine(db: Db, me: string, f: Facts, quarter: string, week: string): Promise<Mine> {
  const [plan, check, decisions, proposals, sales, good, rescues, time, ticks, closed, hires, applicants] = await Promise.all([
    db.from("business_plans").select("quarter, goal, things, stop").eq("quarter", quarter).maybeSingle(),
    db.from("business_plan_checks").select("on_track, note").eq("week", week).maybeSingle(),
    db.from("decisions").select("*").is("withdrawn_at", null).order("needed_by").limit(200),
    db.from("proposals").select("id, deal_id, approval_asked_at, proposal_deals!proposals_deal_id_fkey(business_name)").eq("status", "draft").not("approval_asked_at", "is", null).is("approved_at", null),
    db.from("client_sales").select("client_id, asked_at").not("asked_at", "is", null).is("approved_at", null),
    db.from("sales_calls").select("client_id, started_at").eq("outcome", "ceo").is("decided_by", null).order("started_at", { ascending: false }).limit(50),
    db.from("client_rescues").select("client_id, ceo_call").is("finished_at", null).not("ceo_call", "is", null),
    db.from("ceo_time").select("id, day, hours, what, only_me").gte("day", addDays(week, -21)).order("day", { ascending: false }).order("created_at", { ascending: false }),
    db.from("week_ticks").select("item").eq("profile_id", me).eq("week", week),
    db.from("sales_calls").select("id", { count: "exact", head: true }).eq("call", "meeting").eq("started_by", me).not("finished_at", "is", null).gte("started_at", `${week}T00:00:00Z`),
    db.from("hires").select("*").order("opened_at", { ascending: false }).limit(12),
    db.from("hire_people").select("id, hire_id, name, contact, video_url, marks, out_at").order("added_at"),
  ]);
  const name = (id: string) => f.clients.find((c) => c.id === id)?.name ?? "A client";
  return {
    plan: (plan.data as Plan | null) ?? null,
    check: check.data ?? null,
    decisions: (decisions.data ?? []) as Decision[],
    waiting: [
      ...((proposals.data ?? []) as Row[]).map((p) => ({ id: p.id, title: p.proposal_deals?.business_name ?? "A proposal", sub: "Their proposal is ready for you to check.", href: `/app/prospects?tab=proposals` })),
      ...((sales.data ?? []) as Row[]).map((s) => ({ id: `s${s.client_id}`, title: name(s.client_id), sub: "Can they have the sales service?", href: `/app/clients/${s.client_id}?tab=sales` })),
      ...((good.data ?? []) as Row[]).map((s) => ({ id: `c${s.client_id}`, title: name(s.client_id), sub: "4 out of 5 on the discovery call. Do we want them?", href: `/app/clients/${s.client_id}?tab=steps` })),
      ...((rescues.data ?? []) as Row[]).map((r) => ({ id: `r${r.client_id}`, title: name(r.client_id), sub: "They need a call from you.", href: `/app/clients/${r.client_id}?tab=steps` })),
    ],
    time: ((time.data ?? []) as Row[]).map((t) => ({ ...t, hours: Number(t.hours) })),
    ticks: ((ticks.data ?? []) as { item: string }[]).map((t) => t.item),
    closed: closed.count ?? 0,
    hires: (hires.data ?? []) as Hire[],
    applicants: (applicants.data ?? []) as HirePerson[],
    unmarked: f.calls.filter((c) => c.id && c.came === null && c.day <= f.today && c.day >= addDays(f.today, -30)).map((c) => ({ id: c.id!, client: name(c.client), day: c.day })),
  };
}
