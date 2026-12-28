import { addDays } from "@/lib/videos";
import { addMonths } from "@/lib/happy/types";
import { hrs, monthOf, plural, pounds, type FactClient, type Facts, type Fix, type Move, type Num, type Size, type Win, type Word, type Worth } from "./types";

/**
 * Every sum on The Business page (0097), from plain facts, so each can be tested with made-up months.
 * Two rules throughout: under 5 of something is "too few to tell", and what isn't known is never guessed.
 */

export const FEW = 5;
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const names = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const pc = (n: number, of: number) => Math.round((n / of) * 100);
const isNew = (c: FactClient) => !c.existing;

export function monthsBack(today: string, n = 4): string[] {
  const m = monthOf(today);
  return Array.from({ length: n }, (_, i) => addMonths(m, -i));
}

/** The latest score each client gave, up to a day, and no older than `within` days. */
function latest(f: Facts, upTo: string, within: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of [...f.scores].sort((a, b) => (a.day < b.day ? -1 : 1))) if (s.day <= upTo && days(s.day, upTo) <= within) out.set(s.client, s.score);
  return out;
}

const NONE = { main: "–", sub: null, few: false };

export function eightNumbers(f: Facts, months = monthsBack(f.today)): Num[] {
  const row = (key: string, label: string, one: (m: string, end: string) => Num["cells"][number], needsStart = true): Num => ({
    key,
    label,
    cells: months.map((m) => {
      const end = addDays(addMonths(m, 1), -1);
      // Before the CRM kept track there's nothing honest to show.
      if (needsStart && (!f.began || end < f.began)) return { main: "–", sub: "Not kept yet", few: false };
      return one(m, end < f.today ? end : f.today);
    }),
  });
  const within = (day: string, m: string, end: string) => day >= m && day <= end;
  const of = (n: number, total: number, words: string) => ({ main: `${n} of ${total}`, sub: total >= FEW ? `${pc(n, total)}% ${words}` : words, few: total < FEW });
  return [
    row("enquiries", "New enquiries", (m, e) => ({ main: String(f.clients.filter((c) => isNew(c) && within(c.created, m, e)).length), sub: null, few: false })),
    row("calls", "Calls booked, and how many turned up", (m) => {
      const end = addDays(addMonths(m, 1), -1);
      const all = f.calls.filter((c) => within(c.day, m, end));
      if (!all.length) return { main: "0", sub: null, few: false };
      const done = all.filter((c) => c.day <= f.today);
      const known = done.filter((c) => c.came !== null);
      const came = known.filter((c) => c.came).length;
      const unknown = done.length - known.length;
      const parts = [known.length ? `${came} of ${known.length} turned up${known.length >= FEW ? ` (${pc(came, known.length)}%)` : ""}` : null, unknown ? `${unknown} not marked` : null].filter(Boolean);
      return { main: String(all.length), sub: parts.join(", ") || "still to come", few: known.length > 0 && known.length < FEW };
    }),
    row("meetings", "Formal meetings, and how many said yes", (m, e) => {
      const all = f.meetings.filter((x) => within(x.day, m, e));
      if (!all.length) return { main: "0", sub: null, few: false };
      const wait = all.filter((x) => x.yes === null).length;
      const r = of(all.filter((x) => x.yes).length, all.length, "said yes");
      return { ...r, sub: wait ? `${r.sub}, ${wait} still deciding` : r.sub };
    }),
    row("paid", "Average paid by each client", (m, e) => {
      const rows = f.paid.filter((x) => within(x.day, m, e));
      const n = new Set(rows.map((x) => x.client)).size;
      return n ? { main: pounds(rows.reduce((s, x) => s + x.amount, 0) / n), sub: `${plural(n, "client")} paid`, few: false } : { main: "–", sub: "nobody has paid", few: false };
    }, false),
    row("stay", "Clients who stay past 3 months", (m, e) => {
      const due = f.clients.filter((c) => c.signed && within(addMonths(c.signed, 3), m, e));
      return due.length ? of(due.filter((c) => !c.left || c.left > addMonths(c.signed!, 3)).length, due.length, "stayed") : { main: "–", sub: "nobody reached 3 months", few: false };
    }),
    row("happy", "Average happiness score", (m, e) => {
      const s = [...latest(f, e, days(m, e)).values()];
      return s.length ? { main: (s.reduce((a, b) => a + b, 0) / s.length).toFixed(1).replace(/\.0$/, ""), sub: `out of 10, from ${plural(s.length, "client")}`, few: s.length < FEW } : { main: "–", sub: "nobody was asked", few: false };
    }),
    // Extra videos for one client don't make up for another who's behind.
    row("videos", "Videos delivered against promised", (m) => {
      const d = f.delivered.filter((x) => x.month === m && x.promised > 0);
      const p = d.reduce((s, x) => s + x.promised, 0);
      return p ? { main: `${d.reduce((s, x) => s + Math.min(x.posted, x.promised), 0)} of ${p}`, sub: m === monthOf(f.today) ? "due so far" : null, few: false } : { ...NONE, sub: "none promised" };
    }, false),
    row("referrals", "New clients who came from a referral", (m, e) => {
      const n = f.clients.filter((c) => isNew(c) && c.signed && within(c.signed, m, e));
      return n.length ? of(n.filter((c) => c.referred).length, n.length, "came from a referral") : { main: "–", sub: "no new clients", few: false };
    }),
  ];
}

/** Work down the list and stop at the first problem. `words` holds the limits, which the CEO can change. */
export function oneThing(f: Facts, words: Word[]): Fix {
  const limit = (key: string, otherwise: number) => Number(words.find((w) => w.key === key)?.meta?.n ?? otherwise);
  const name = (id: string) => f.clients.find((c) => c.id === id)?.name ?? f.names[id] ?? "A client";
  const who = (ids: string[]) => [...new Set(ids)].map((id) => ({ id, name: name(id) }));
  const unsure: string[] = [];
  const stop = (key: string, why: string, ids: string[] = []): Fix => ({ key, why, who: who(ids), unsure });
  const active = new Set(f.clients.filter((c) => c.active).map((c) => c.id));
  const from = addDays(f.today, -90);
  const recent = <T extends { day: string }>(rows: T[]) => rows.filter((r) => r.day >= from && r.day <= f.today);
  // Not enough of the last 90 days yet? Say so.
  const few = (n: number, what: string) => unsure.push(`${what}: ${n ? `only ${n} in the last 3 months` : "none in the last 3 months"}, too few to tell.`);

  // 1. Unhappy clients or late work.
  const score = latest(f, f.today, 60);
  const low = [...score].filter(([id, s]) => active.has(id) && s <= 6);
  const rescue = f.rescues.filter((id) => active.has(id) && !low.some(([x]) => x === id));
  const behind = f.behind.filter((b) => active.has(b.client) && b.videos > 0);
  const late = f.late.filter((l) => active.has(l.client) && l.steps > 0);
  if (low.length || rescue.length || behind.length || late.length) {
    const why = [
      ...low.map(([id, s]) => `${name(id)} scored ${s} out of 10.`),
      ...rescue.map((id) => `${name(id)} has something being put right.`),
      ...behind.map((b) => `${name(b.client)} is ${plural(b.videos, "video")} behind.`),
      ...late.map((l) => `${name(l.client)} has ${plural(l.steps, "late step")}.`),
    ];
    return stop("fix-unhappy", why.join(" "), [...low.map(([id]) => id), ...rescue, ...behind.map((b) => b.client), ...late.map((l) => l.client)]);
  }
  const asked = [...active].filter((id) => score.has(id)).length;
  if (active.size && asked < active.size) unsure.push(`Happiness: ${active.size - asked} of ${plural(active.size, "client")} ${active.size - asked === 1 ? "hasn’t" : "haven’t"} been asked for a score in 2 months.`);

  // 2. Leaving around month 3: between day 60 and day 120, over the last 6 months.
  const half = addDays(f.today, -180);
  const left = f.clients.filter((c) => c.signed && c.left && c.left >= half && days(c.signed, c.left) >= 60 && days(c.signed, c.left) <= 120);
  const stayed = f.clients.filter((c) => c.signed && addDays(c.signed, 120) >= half && days(c.signed, c.left ?? f.today) > 120);
  const chance = left.length + stayed.length;
  if (left.length >= 2 && pc(left.length, chance) >= limit("fix-leaving", 30)) return stop("fix-leaving", `${left.length} of the ${chance} clients who got to month 3 in the last 6 months left around then: ${names(left.map((c) => c.name))}.`, left.map((c) => c.id));
  if (chance < 3) unsure.push(`Leaving around month 3: ${chance ? `only ${plural(chance, "client")} ${chance === 1 ? "has" : "have"} got that far` : "nobody has got that far"}, too few to tell.`);

  // 3. Meetings that don't turn into a yes. Still deciding doesn't count either way.
  const met = recent(f.meetings).filter((m) => m.yes !== null);
  if (met.length < FEW) few(met.length, "Meetings with an answer");
  else {
    const yes = met.filter((m) => m.yes).length;
    if (pc(yes, met.length) < limit("fix-yes", 33)) return stop("fix-yes", `${yes} of the last ${met.length} meetings with an answer said yes.`);
  }

  // 4. Booked, but they don't turn up.
  const known = recent(f.calls).filter((c) => c.came !== null);
  const unmarked = recent(f.calls).filter((c) => c.came === null).length;
  if (known.length < FEW) few(known.length, unmarked ? `Turning up (${plural(unmarked, "call")} not marked)` : "Calls we know the result of");
  else {
    const came = known.filter((c) => c.came).length;
    if (pc(came, known.length) < limit("fix-shows", 70)) return stop("fix-shows", `${came} of the last ${known.length} people turned up to their call.`);
  }

  // 5. Enquiries that never become a call. Give new ones 3 days first.
  const asks = f.clients.filter((c) => isNew(c) && c.created >= from && c.created <= addDays(f.today, -3));
  if (asks.length < FEW) few(asks.length, "Enquiries");
  else {
    const booked = asks.filter((c) => c.signed || f.calls.some((x) => x.client === c.id) || f.meetings.some((x) => x.client === c.id)).length;
    if (pc(booked, asks.length) < limit("fix-calls", 40)) return stop("fix-calls", `${booked} of the last ${asks.length} enquiries got as far as a call.`);
  }

  // 6. Too few enquiries.
  const month = addDays(f.today, -30);
  const lately = f.clients.filter((c) => isNew(c) && c.created >= month).length;
  const enough = limit("fix-enquiries", 5);
  if (!f.began || f.began > month) unsure.push("Enquiries: the CRM hasn’t kept a full month yet.");
  else if (lately < enough) return stop("fix-enquiries", `${lately ? `Only ${plural(lately, "enquiry", "enquiries")}` : "No enquiries"} in the last 30 days. You’re aiming for at least ${enough}.`);

  // 7 and 8. Is there room?
  const crew = f.people.filter((p) => p.role === "videographer");
  const sure = crew.filter((p) => p.max !== null);
  if (!crew.length || sure.length < crew.length) unsure.push(crew.length ? `Room for more: set ${names(crew.filter((p) => p.max === null).map((p) => p.name))}’s level in Your Journey, so we know how many clients they can take.` : "Room for more: there are no videographers in the CRM yet.");
  const fine = unsure.length ? "Nothing we could check needs fixing" : "Nothing above needs fixing";
  const room = sure.reduce((s, p) => s + Math.max(0, p.max! - p.filming), 0);
  if (crew.length && sure.length === crew.length && room === 0) return stop("fix-full", `${fine}, and ${names(crew.map((p) => p.name))} ${crew.length === 1 ? "is" : "are"} full.`);
  // Where the happiest clients came from, when that's really known.
  const HOW: Record<string, string> = { form: "your website form", dm: "messages on Instagram", referred: "a referral", outreach: "people we messaged first", met: "meeting in person" };
  const from8 = new Map<string, number>();
  for (const [id, s] of score) {
    const how = f.clients.find((c) => c.id === id)?.how;
    if (active.has(id) && s >= 8 && how && HOW[how]) from8.set(how, (from8.get(how) ?? 0) + 1);
  }
  const best = [...from8].sort((a, b) => b[1] - a[1])[0];
  return stop("fix-more", `${fine}${sure.length === crew.length && crew.length ? `, and there’s room for ${plural(room, "more client")}` : ""}.${best ? ` ${best[1]} of your happiest clients came from ${HOW[best[0]]}.` : ""}`);
}

/** Which size we're at, and which lines are true today. */
export function movesFor(f: Facts, size: Word): Move[] {
  const active = f.clients.filter((c) => c.active);
  const score = latest(f, f.today, 60);
  const truth = new Map(f.truths.map((t) => [t.key, t]));
  const check: Record<string, (n: number) => [boolean, string]> = {
    scores: (n) => {
      const good = active.filter((c) => (score.get(c.id) ?? 0) >= n).length;
      const not = active.filter((c) => !score.has(c.id)).length;
      return [active.length > 0 && good === active.length, active.length ? `${good} of ${active.length} so far${not ? `. ${not} not asked in 2 months` : ""}.` : "No clients yet."];
    },
    late: () => {
      const v = f.behind.reduce((s, b) => s + b.videos, 0);
      const s = f.late.reduce((x, l) => x + l.steps, 0);
      return [active.length > 0 && !v && !s, v || s ? `${[v ? `${plural(v, "video")} behind` : null, s ? plural(s, "late step") : null].filter(Boolean).join(", ")}.` : active.length ? "Nothing late today." : "No clients yet."];
    },
    whole: () => {
      const ok = f.whole.filter((w) => !w.missing).length;
      return [f.whole.length > 0 && ok === f.whole.length, f.whole.length ? `${ok} of the ${f.whole.length} who joined in the last 6 months.` : "Nobody new has joined in the last 6 months."];
    },
    closer: (n) => {
      const by = new Map<string, number>();
      for (const m of f.meetings) if (m.yes && m.by && !f.ceo.includes(m.by)) by.set(m.by, (by.get(m.by) ?? 0) + 1);
      const top = [...by].sort((a, b) => b[1] - a[1])[0];
      return [Boolean(top && top[1] >= n), top ? `${f.names[top[0]] ?? "Someone"} has run ${plural(top[1], "meeting")} that ended in a yes.` : "Nobody but you has closed one yet."];
    },
    noceo: () => [active.length > 0 && f.ceoAnswers === 0, f.ceoAnswers ? `You answered clients ${plural(f.ceoAnswers, "time")} in the last 30 days.` : "You haven’t had to in 30 days."],
    away: () => [Boolean(truth.get("away")?.ok), "Only you can say."],
  };
  return ((size.meta?.move ?? []) as { key: string; t: string; n?: number }[]).map((m) => {
    const [ok, detail] = check[m.key]?.(Number(m.n ?? 0)) ?? [false, "We can’t check this one."];
    const t = truth.get(m.key);
    const fresh = t?.ok && t.since && (m.key === "away" || days(t.checked, f.today) <= 7);
    return { key: m.key, text: m.t, ok, detail, days: ok && fresh ? days(t!.since!, f.today) : null };
  });
}

/** Today's answer to every line, whatever size we're at, for the daily check. */
export function truthsToday(f: Facts, words: Word[]): Record<string, boolean> {
  return Object.fromEntries(words.filter((w) => w.kind === "size").flatMap((w) => movesFor(f, w)).filter((m) => m.key !== "away").map((m) => [m.key, m.ok]));
}

export function sizeNow(f: Facts, words: Word[]): Size | null {
  const sizes = words.filter((w) => w.kind === "size").sort((a, b) => a.position - b.position);
  if (!sizes.length) return null;
  const active = f.clients.filter((c) => c.active).length;
  const at = Math.max(0, sizes.findIndex((s) => s.meta?.to == null || active <= Number(s.meta.to)));
  const moves = movesFor(f, sizes[at]);
  const start = at ? Number(sizes[at - 1].meta?.to ?? 0) : 0;
  return {
    now: sizes[at],
    next: sizes[at + 1] ?? null,
    range: sizes[at].meta?.to == null ? `${start} clients and up` : at ? `${start} to ${sizes[at].meta.to} clients` : `Up to ${sizes[at].meta.to} clients`,
    active,
    people: f.people.length,
    moves,
    // Two months, every line, all at once.
    ready: moves.length > 0 && Boolean(sizes[at + 1]) && moves.every((m) => m.ok && (m.days ?? 0) >= 60),
  };
}

/** The last 30 days for each client: what they pay, what they cost, and the hours. */
export function worthOf(f: Facts): Worth[] {
  const from = addDays(f.today, -30);
  return f.clients
    .filter((c) => c.active)
    .map((c): Worth => {
      const cost = f.costs.find((x) => x.client === c.id);
      const price = f.price.find((x) => x.client === c.id);
      const mine = f.hours.filter((h) => h.client === c.id && h.day >= from);
      const hours = mine.reduce((s, h) => s + h.hours, 0);
      const done = f.finished.filter((x) => x.client === c.id && x.day >= from);
      const timed = new Map<string, number>();
      for (const h of f.hours) if (h.video && h.client === c.id && h.hours > 0) timed.set(h.video, (timed.get(h.video) ?? 0) + h.hours);
      const known = done.filter((x) => timed.has(x.id));
      const pays = c.monthly;
      const left = pays !== null && cost?.people != null && cost.tools != null ? pays - cost.people - cost.tools : null;
      const covered = cost?.hours ?? price?.hours ?? null;
      const over = covered && hours > covered * 1.25;
      return {
        id: c.id,
        name: c.name,
        pays,
        people: cost?.people ?? null,
        tools: cost?.tools ?? null,
        left,
        hours,
        perHour: left !== null && hours > 0 ? left / hours : null,
        covered,
        coveredFrom: cost?.hours != null ? "you" : price ? "proposal" : null,
        perVideo: known.length ? known.reduce((s, x) => s + timed.get(x.id)!, 0) / known.length : null,
        known: known.length,
        finished: done.length,
        priced: price?.perVideo ?? null,
        flag: left !== null && left < 0 ? `Costs ${pounds(-left)} a month more than they pay.` : over ? `Took ${hrs(hours)} hours in the last 30 days. Their price covers ${hrs(covered!)}.` : null,
      };
    })
    .sort((a, b) => Number(Boolean(b.flag)) - Number(Boolean(a.flag)) || a.name.localeCompare(b.name));
}

/** What a new client costs to win. Blank until the CEO has said what we spent. */
export function winCost(f: Facts): Win {
  const months = monthsBack(f.today).map((m) => {
    const s = f.spend.find((x) => x.month === m);
    return { month: m, amount: s ? Number(s.amount) : null, note: s?.note ?? null, joined: f.clients.filter((c) => isNew(c) && c.signed && monthOf(c.signed) === m).length };
  });
  const known = months.filter((m) => m.amount !== null);
  const spent = known.reduce((s, m) => s + m.amount!, 0);
  const clients = known.reduce((s, m) => s + m.joined, 0);
  // Only the ones whose first 30 days are over.
  const full = f.clients.filter((c) => isNew(c) && c.signed && c.signed >= months[months.length - 1].month && days(c.signed, f.today) >= 30);
  const first = full.map((c) => f.paid.filter((p) => p.client === c.id && p.day >= addDays(c.signed!, -7) && p.day <= addDays(c.signed!, 30)).reduce((s, p) => s + p.amount, 0));
  return { spent, clients, each: known.length && clients ? spent / clients : null, first30: first.length ? first.reduce((a, b) => a + b, 0) / first.length : null, first30n: first.length, months };
}
