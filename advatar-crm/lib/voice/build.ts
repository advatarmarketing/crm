/**
 * Turns what was asked for into a list of exact changes, checked against the database (0098).
 * No AI in here. Anything that could mean two things becomes a question, anything not allowed
 * becomes a reason, and anything that follows from a change is said on its line.
 */
import { stepDue } from "@/lib/deadlines";
import { addDays } from "@/lib/videos";
import { answerFor } from "./answer";
import { bankHolidays, dayWords, isDay, timeWords, ukDay, ukMoment, ukTime, weekday, whenFrom } from "./dates";
import type { VClient, VEvent, VoiceFacts, VPerson, VStep, VTodo, VVideo } from "./facts";
import { fits, words } from "./match";
import type { Choice, Line, Preview, Wish } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Op = Record<string, any> & { op: string };
export type Built = Line & { ops: Op[] };
export interface Result extends Omit<Preview, "lines"> {
  lines: Built[];
}

export const videoName = (v: VVideo) => v.title ?? (v.pillar ? `${v.pillar} video` : "Untitled video");
const isShoot = (e: { kind: string }) => /shoot/i.test(e.kind);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "This week", "next week": whole weeks, Monday to Sunday. Months too. */
export function spanFrom(said: string, today: string): { from: string; to: string } | null {
  const t = ` ${said.toLowerCase().replace(/[^a-z0-9 ]/g, " ")} `;
  const mon = addDays(today, 1 - weekday(today));
  const week = (n: number) => ({ from: addDays(mon, n * 7), to: addDays(mon, n * 7 + 6) });
  if (/ week after next /.test(t)) return week(2);
  if (/ next week( ?s)? /.test(t)) return week(1);
  if (/ this week( ?s)? /.test(t)) return week(0);
  const [y, m] = today.split("-").map(Number);
  const month = (k: number) => ({ from: new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 10), to: new Date(Date.UTC(y, m + k, 0)).toISOString().slice(0, 10) });
  if (/ next month( ?s)? /.test(t)) return month(1);
  if (/ this month( ?s)? /.test(t)) return month(0);
  return null;
}

const NO: Record<string, string> = {
  delete: "I can't delete a client, a video or a file by voice. Do that on its page.",
  money: "I can't change prices, invoices, payments, wages or agreements by voice.",
  password: "I can't change passwords by voice.",
  send: "I never send anything. I can get a message ready for you to send.",
  other: "I can't do that by voice.",
};

export function build(wishes: Wish[], given: VoiceFacts): Result {
  // A copy, so a change earlier in the list is taken into account by the ones after it.
  const f: VoiceFacts = { ...given, events: given.events.map((e) => ({ ...e })), videos: given.videos.map((v) => ({ ...v })) };
  const { today } = f;
  const out: Result = { wishes, lines: [], answers: [], said: [] };
  const later: (() => void)[] = [];
  const client = (id: string | null) => f.clients.find((c) => c.id === id);
  const person = (id: string | null) => f.people.find((p) => p.id === id);
  const who = (id: string | null) => (id === f.me ? "you" : person(id)?.name ?? null);
  const day = (k: string) => dayWords(k, today);
  const moment = (e: { start: string; allDay: boolean }) => `${day(ukDay(new Date(e.start)))}${e.allDay ? "" : `, ${timeWords(ukTime(e.start))}`}`;

  for (const w of wishes) {
    const line = (o: Partial<Built> & { what: string }, k = "0"): Built => {
      const l: Built = { key: `${w.id}:${k}`, wish: w.id, group: "Your list", clientId: null, was: null, now: "", warn: [], ask: null, problem: null, offered: false, tell: null, day: null, ops: [], ...o };
      out.lines.push(l);
      return l;
    };
    const ask = (what: string, q: string, choices: Choice[], c?: VClient, d: string | null = null) => void line({ what, ask: { q, choices }, ...at(c), day: d });
    const stop = (what: string, problem: string, c?: VClient) => void line({ what, problem, ...at(c) });
    const at = (c?: VClient | null) => (c ? { group: c.name, clientId: c.id } : {});

    if (w.do === "refuse") { out.said.push(NO[w.no ?? "other"]); continue; }
    if (w.do === "unclear") { out.said.push(`I didn't follow “${w.heard}”. Say it another way.`); continue; }

    // ---- which client
    const pickClient = (need: boolean, pool = f.clients): VClient | null | "asked" => {
      if (w.picked?.client) return client(w.picked.client) ?? null;
      const by = pool.find((c) => c.ref === w.client.ref);
      const found = fits(w.client.said, pool, (c) => [c.name, c.contact]);
      const choices = (list: VClient[]): Choice[] => list.map((c) => ({ label: c.name, set: { client: c.id } }));
      if (found.length === 1 && (!by || by === found[0])) return found[0];
      if (found.length) { ask(w.heard, "Which one?", choices(by && !found.includes(by) ? [by, ...found] : found)); return "asked"; }
      if (by) return by;
      if (!need && !w.client.said) return null;
      ask(w.heard, w.client.said ? `I can't find “${w.client.said}”. Which client?` : "Which client?", choices(pool.filter((c) => c.active && !c.ended).concat(pool.filter((c) => !c.active && !c.ended))));
      return "asked";
    };
    // ---- which shoot, video, step or to-do
    function pickThing<T extends { id: string; ref: string }>(pool: T[], name: (x: T) => string, dayOf: (x: T) => string | null, c: VClient | undefined, noun: string): T | null {
      const label = (x: T) => { const d = dayOf(x); return `${name(x)}${d ? ` (${day(d)})` : ""}`; };
      if (w.picked?.thing) return pool.find((x) => x.id === w.picked!.thing) ?? (stop(w.heard, `That ${noun} isn't there any more.`, c), null);
      const refs = pool.filter((x) => w.thing.refs.includes(x.ref));
      const on = whenFrom(w.thing.said, today);
      const onDay = on && "date" in on ? pool.filter((x) => dayOf(x) === on.date) : [];
      let list = words(w.thing.said ?? "").length ? fits(w.thing.said, onDay.length ? onDay : pool, (x) => [name(x)]) : onDay.length ? onDay : [];
      if (!list.length) list = refs.length ? (words(w.thing.said ?? "").length || refs.length > 1 ? refs : pool) : words(w.thing.said ?? "").length ? [] : pool;
      else if (list.length > 1 && refs.length === 1 && list.includes(refs[0]) && list.every((x) => name(x) === name(refs[0])) && on && dayOf(refs[0]) === ("date" in on ? on.date : "")) list = refs;
      if (list.length === 1) return list[0];
      if (!pool.length) { stop(w.heard, `${c ? `${c.name} has` : "There's"} no ${noun} to change.`, c); return null; }
      ask(w.heard, list.length ? "Which one?" : `I can't find ${w.thing.said ? `“${w.thing.said}”` : `that ${noun}`}. Which one?`, (list.length ? list : pool).map((x) => ({ label: `${c ? "" : ""}${label(x)}`, set: { thing: x.id } })), c);
      return null;
    }
    // ---- which person
    const pickPerson = (what: string, c?: VClient): VPerson | null => {
      if (w.picked?.person) return person(w.picked.person) ?? null;
      if (/^(me|myself|i|mine|my)$/i.test((w.person.said ?? "").trim())) return person(f.me) ?? null;
      const found = fits(w.person.said, f.people, (p) => [p.name]);
      if (found.length === 1) return found[0];
      const by = f.people.find((p) => p.ref === w.person.ref);
      if (!found.length && by) return by;
      ask(what, "Who?", (found.length ? found : f.people).map((p) => ({ label: p.name, set: { person: p.id } })), c);
      return null;
    };
    // ---- which day
    const pickDay = (what: string, current: string | null, c?: VClient): string | null => {
      if (w.picked?.date && isDay(w.picked.date)) return w.picked.date;
      const said = whenFrom(w.when.said, today);
      if (said && "date" in said) return said.date;
      if (said) { ask(what, "Which day do you mean?", said.either.map((d) => ({ label: day(d), set: { date: d } })), c); return null; }
      if (w.shift && current) return addDays(current, w.shift);
      if (isDay(w.when.date)) return w.when.date;
      ask(what, "Which day?", [], c, "");
      return null;
    };
    const time = w.picked?.time ?? w.when.time;

    // ---- knock-ons for anything in the calendar
    const clash = (l: Built, e: VEvent) => later.push(() => {
      const d = ukDay(new Date(e.start));
      const them = e.person ?? (isShoot(e) ? client(e.client)?.videographer ?? null : null);
      const long = (x: VEvent) => [Date.parse(x.start), x.end ? Date.parse(x.end) : Date.parse(x.start) + (isShoot(x) ? 3 : 1) * 3600000];
      const [a, b] = long(e);
      for (const x of f.events) {
        if (x.id === e.id || /deadline/i.test(x.kind)) continue;
        const theirs = x.person ?? (isShoot(x) ? client(x.client)?.videographer ?? null : null);
        const same = them && theirs === them;
        if (!same && !(e.client && x.client === e.client)) continue;
        const [c1, d1] = long(x);
        const twoShoots = same && isShoot(e) && isShoot(x) && ukDay(new Date(x.start)) === d;
        if (twoShoots || (!e.allDay && !x.allDay && c1 < b && a < d1)) l.warn.push(`${same ? `${cap(who(them) ?? "They")} already ${them === f.me ? "have" : "has"}` : "Clashes with"} “${x.title}”${x.client && x.client !== e.client ? ` for ${client(x.client)?.name}` : ""} that day${x.allDay ? "" : ` at ${timeWords(ukTime(x.start))}`}.`);
      }
      const bank = bankHolidays(Number(d.slice(0, 4))).get(d);
      if (bank) l.warn.push(`That's ${bank}.`);
      else if (f.days && !f.days.includes(weekday(d))) l.warn.push("That's not one of our working days.");
      const away = person(them)?.away;
      if (away) l.warn.push(`${person(them)!.name}'s availability says: “${away.slice(0, 120)}”.`);
    });
    const toFilm = (e: VEvent) => f.videos.filter((v) => !v.posted && !v.filmed && v.day && e.videos.includes(v.id));
    /** Videos the shoot was for, now too late for the day they go out. Offered as their own lines. */
    const makesLate = (l: Built, e: VEvent, old: string) => later.push(() => {
      const now = ukDay(new Date(e.start));
      if (!e.client || now <= old) return;
      const linked = toFilm(e);
      const pool = linked.length ? linked : f.videos.filter((v) => v.client === e.client && !v.posted && !v.filmed && v.day && v.day >= old && !f.events.some((x) => x.id !== e.id && x.videos.includes(v.id)));
      const late = pool.filter((v) => stepDue(v.day!, "film") < now).sort((a, b) => a.day!.localeCompare(b.day!)).slice(0, 12);
      if (!late.length) return;
      const before = late.filter((v) => v.day! <= now);
      l.warn.push(before.length ? `${before.length === 1 ? `“${videoName(before[0])}” goes out ${day(before[0].day!)}, before it's filmed` : `${before.length} videos go out before they're filmed`}.` : `${late.length === 1 ? `“${videoName(late[0])}” would be filmed late` : `${late.length} videos would be filmed late`} for the ${late.length === 1 ? "day it goes" : "days they go"} out.`);
      const at0 = out.lines.indexOf(l) + 1;
      late.forEach((v, i) => {
        let d = v.day!;
        while (stepDue(d, "film") < now) d = addDays(d, 7);
        out.lines.splice(at0 + i, 0, { key: `${w.id}:also-${v.id}`, wish: w.id, group: client(v.client)!.name, clientId: v.client, what: `“${videoName(v)}” goes out`, was: day(v.day!), now: day(d), warn: [], ask: null, problem: null, offered: true, tell: "client", day: null, ops: [{ op: "video", id: v.id, was: { publish_on: v.day }, now: { publish_on: d } }] });
      });
    });
    const videoLate = (l: Built, v: VVideo) => later.push(() => {
      const d = v.day!;
      const shoot = f.events.filter((e) => e.videos.includes(v.id)).map((e) => ukDay(new Date(e.start))).sort().pop();
      if (!v.filmed && shoot && shoot >= d) l.warn.push(`It's filmed on ${day(shoot)}, so it won't be ready.`);
      else if (!v.filmed && stepDue(d, "film") < today) l.warn.push(`It isn't filmed yet, and for that date it should be by ${day(stepDue(d, "film"))}.`);
      else if (v.filmed && !v.ready && stepDue(d, "edit") < today) l.warn.push(`It isn't edited yet, and for that date it should be by ${day(stepDue(d, "edit"))}.`);
      const other = f.videos.find((x) => x.id !== v.id && x.client === v.client && x.day === d);
      if (other) l.warn.push(`“${videoName(other)}” goes out that day too.`);
      const cy = f.cycles.find((x) => x.id === v.cycle);
      if (cy && (d < cy.from || d > cy.to)) l.warn.push(`That's outside month ${cy.number} (${day(cy.from)} to ${day(cy.to)}).`);
    });

    const moveEvent = (e: VEvent, d: string, c: VClient | undefined, k: string) => {
      const was = { starts_at: e.start, ends_at: e.end, all_day: e.allDay }, old = ukDay(new Date(e.start)), before = moment(e);
      const t = time && /^\d\d:\d\d$/.test(time) ? time : null;
      const start = ukMoment(d, t ?? ukTime(e.start));
      const now = { starts_at: start, ends_at: e.end ? new Date(Date.parse(start) + Date.parse(e.end) - Date.parse(e.start)).toISOString() : null, all_day: t ? false : e.allDay };
      if (d < today) return stop(e.title, `${day(d)} has already gone.`, c);
      if (now.starts_at === new Date(was.starts_at).toISOString() && now.all_day === was.all_day) return stop(e.title, `It's already on ${before}.`, c);
      Object.assign(e, { start: now.starts_at, end: now.ends_at, allDay: now.all_day });
      const l = line({ what: `${e.title} moves`, was: before, now: moment(e), ...at(c), day: w.do === "move_many" ? null : d, tell: c && /shoot|call|meeting/i.test(e.kind) ? "client" : null, ops: [{ op: "event_move", id: e.id, was, now }] }, k);
      clash(l, e);
      if (isShoot(e)) makesLate(l, e, old);
    };
    const moveVideo = (v: VVideo, d: string, c: VClient | undefined, k: string) => {
      if (d < today) return stop(videoName(v), `${day(d)} has already gone.`, c);
      if (d === v.day) return stop(videoName(v), `It already goes out on ${day(d)}.`, c);
      const was = v.day;
      v.day = d;
      const l = line({ what: `“${videoName(v)}” goes out`, was: was ? day(was) : "no date", now: day(d), ...at(c), day: w.do === "move_many" ? null : d, tell: "client", ops: [{ op: "video", id: v.id, was: { publish_on: was }, now: { publish_on: d } }] }, k);
      videoLate(l, v);
    };

    if (w.do === "question") {
      let c: VClient | null | "asked" = null;
      if (w.client.said || w.client.ref || w.picked?.client) c = pickClient(true);
      if (c === "asked") continue;
      out.answers.push(answerFor(w, f, c, spanFrom(w.heard, today)));
      continue;
    }

    if (w.do === "add_event") {
      const kind = w.kind ?? "other";
      const c = pickClient(kind === "shoot");
      if (c === "asked") continue;
      if (c?.ended) { stop(w.heard, `${c.name} have left.`, c); continue; }
      const cat = f.categories.find((k) => (kind === "shoot" ? /shoot/i : kind === "call" ? /^call/i : kind === "meeting" ? /^meeting/i : /^other/i).test(k.name));
      const title = (w.text?.trim() || (kind === "other" ? "" : `${c ? `${c.name} ` : ""}${kind}`)).slice(0, 200);
      const label = cap(title || "Something new in the calendar");
      if (!title || !cat) { stop(label, "Say what it's called.", c ?? undefined); continue; }
      const d = pickDay(label, null, c ?? undefined);
      if (!d) continue;
      if (d < today) { stop(label, `${day(d)} has already gone.`, c ?? undefined); continue; }
      if (!time) { ask(`${label}, ${day(d)}`, "What time?", ["09:00", "10:00", "11:00", "14:00"].map((t) => ({ label: timeWords(t), set: { time: t } })).concat([{ label: "All day", set: { time: "all" } }]), c ?? undefined); continue; }
      let them: string | null = c ? (kind === "shoot" ? c.videographer : null) : f.me;
      if (w.person.said || w.person.ref || w.picked?.person) { const p = pickPerson(label, c ?? undefined); if (!p) continue; them = p.id; }
      if (!c && them !== f.me) { pickClient(true); continue; }
      const all = time === "all";
      const e: VEvent = { id: `new-${w.id}`, ref: "", title: cap(title), kind: cat.name, start: ukMoment(d, all ? "00:00" : time), end: null, allDay: all, client: c?.id ?? null, person: them, place: null, videos: [] };
      f.events.push(e);
      const l = line({ what: `New ${kind === "other" ? "in the calendar" : kind}: ${e.title}`, now: `${moment(e)}${who(them) ? `, with ${who(them)}` : ""}`, ...at(c), day: d, tell: c && kind !== "other" ? "client" : null, ops: [{ op: "event_add", client_id: c?.id ?? null, title: e.title, starts_at: e.start, ends_at: null, all_day: all, location: null, assigned_to: them, category_id: cat.id }] });
      if (kind === "shoot" && !them) l.warn.push("They have no videographer yet, so nobody is on it.");
      clash(l, e);
      continue;
    }

    if (w.do === "move_event" || w.do === "cancel_event") {
      const c = pickClient(false);
      if (c === "asked") continue;
      const re = w.kind === "shoot" ? /shoot/i : w.kind === "call" ? /^call/i : w.kind === "meeting" ? /^meeting/i : null;
      const now = Date.parse(f.now) - 3600000;
      let pool = f.events.filter((e) => !e.id.startsWith("new-") && (e.allDay ? ukDay(new Date(e.start)) >= today : Date.parse(e.start) > now) && (!c || e.client === c.id));
      if (re && pool.some((e) => re.test(e.kind))) pool = pool.filter((e) => re.test(e.kind));
      const e = pickThing(pool, (x) => (c || !x.client ? x.title : `${client(x.client)?.name}: ${x.title}`), (x) => ukDay(new Date(x.start)), c ?? undefined, w.kind && w.kind !== "other" ? w.kind : "booking");
      if (!e) continue;
      const theirs = client(e.client);
      if (w.do === "cancel_event") {
        const l = line({ what: e.title, was: moment(e), now: "cancelled", ...at(theirs), tell: theirs ? "client" : null, ops: [{ op: "event_cancel", id: e.id, was: { starts_at: e.start } }] });
        const n = isShoot(e) ? toFilm(e) : [];
        if (n.length) l.warn.push(`${n.length === 1 ? `“${videoName(n[0])}” was` : `${n.length} videos were`} going to be filmed at it.`);
        f.events = f.events.filter((x) => x !== e);
        continue;
      }
      const cur = ukDay(new Date(e.start));
      // "Move it to 2pm": the day stays.
      const d = !w.picked?.date && !w.when.said && !w.when.date && !w.shift && time ? cur : pickDay(e.title, cur, theirs);
      if (d) moveEvent(e, d, theirs, e.id);
      continue;
    }

    if (w.do === "move_many") {
      const c = pickClient(false);
      if (c === "asked") continue;
      const s = spanFrom(w.heard, today) ?? (isDay(w.span?.from) && isDay(w.span?.to) ? { from: w.span!.from!, to: w.span!.to! } : null);
      if (!s) { stop(w.heard, "Say which week you mean."); continue; }
      let by = w.shift;
      if (!by) { const t = whenFrom(w.when.said, today); const d = t && "date" in t ? t.date : isDay(w.when.date) ? w.when.date : null; by = d ? Math.round((Date.parse(addDays(d, 1 - weekday(d))) - Date.parse(addDays(s.from, 1 - weekday(s.from)))) / 86400000) : null; }
      if (!by) { stop(w.heard, "Say how far to move them, like “back a week”.", c ?? undefined); continue; }
      const what = w.span?.what ?? "both";
      const inside = (d: string | null) => Boolean(d && d >= s.from && d <= s.to && d >= today);
      const es = what === "videos" ? [] : f.events.filter((e) => inside(ukDay(new Date(e.start))) && !e.id.startsWith("new-") && (!c || e.client === c.id) && (c || e.client || e.person === f.me));
      const vs = what === "calendar" ? [] : f.videos.filter((v) => !v.posted && inside(v.day) && (!c || v.client === c.id));
      if (!es.length && !vs.length) { stop(w.heard, `Nothing is planned from ${day(s.from)} to ${day(s.to)}${c ? ` for ${c.name}` : ""}.`, c ?? undefined); continue; }
      if (es.length + vs.length > 60) { stop(w.heard, `That's ${es.length + vs.length} changes. Do one client at a time.`); continue; }
      // Same weekday, so the times stay as they are.
      for (const v of vs.sort((a, b) => a.day!.localeCompare(b.day!))) moveVideo(v, addDays(v.day!, by), client(v.client), v.id);
      for (const e of es) moveEvent(e, addDays(ukDay(new Date(e.start)), by), client(e.client), e.id);
      continue;
    }

    if (["move_video", "rename_video", "note_video", "order_video", "posted_video"].includes(w.do)) {
      const theirs = pickClient(false);
      if (theirs === "asked") continue;
      let c: VClient | null = theirs;
      const pool = f.videos.filter((v) => !v.posted && (!c || v.client === c.id));
      const v = pickThing(pool, (x) => (c ? videoName(x) : `${client(x.client)?.name}: ${videoName(x)}`), (x) => x.day, c ?? undefined, "video");
      if (!v) continue;
      c = client(v.client) ?? null;
      const name = videoName(v), cl = c ?? undefined;
      if (w.do === "move_video") { const d = pickDay(`“${name}”`, v.day, cl); if (d) moveVideo(v, d, cl, v.id); continue; }
      const text = w.text?.trim() ?? "";
      if (w.do === "rename_video") {
        if (!text) stop(name, "Say the new name.", cl);
        else line({ what: "Video name", was: name, now: text.slice(0, 200), ...at(c), ops: [{ op: "video", id: v.id, was: { title: given.videos.find((x) => x.id === v.id)!.title }, now: { title: text.slice(0, 200) } }] }, v.id);
        continue;
      }
      if (w.do === "note_video") {
        const next = [v.description?.trim(), text].filter(Boolean).join("\n");
        if (!text) stop(name, "Say the note.", cl);
        else if (next.length > 4000) stop(name, "Its notes are full. Shorten them on the video's page.", cl);
        else { line({ what: `Note on “${name}”`, now: text, ...at(c), ops: [{ op: "video", id: v.id, was: { description: v.description }, now: { description: next } }] }, v.id); v.description = next; }
        continue;
      }
      if (w.do === "posted_video") {
        const said = whenFrom(w.when.said, today);
        const d = w.picked?.date ?? (said && "date" in said ? said.date : v.day && v.day < today ? v.day : today);
        if (d > today) { stop(name, "It can't be posted in the future.", cl); continue; }
        line({ what: `“${name}”`, was: "not posted", now: `posted ${d === today ? "today" : day(d)}`, ...at(c), warn: ["They'll see it in their app."], ops: [{ op: "video", id: v.id, was: { posted_at: null }, now: { posted_at: d === today ? f.now : `${d}T12:00:00.000Z` } }] }, v.id);
        continue;
      }
      // order_video: the month's list, with this one moved to the place asked for.
      const all = given.videos.filter((x) => x.cycle && x.cycle === v.cycle).sort((a, b) => (a.position ?? 99999) - (b.position ?? 99999) || (a.day ?? "9").localeCompare(b.day ?? "9") || a.order - b.order);
      const to = w.number;
      if (!v.cycle || !to || to < 1 || to > all.length) { stop(name, !v.cycle ? "It isn't in a month yet." : `Say a place from 1 to ${all.length}.`, cl); continue; }
      const from = all.findIndex((x) => x.id === v.id) + 1;
      if (from === to) { stop(name, `It's already number ${to}.`, cl); continue; }
      const order = all.filter((x) => x.id !== v.id);
      order.splice(to - 1, 0, all[from - 1]);
      const rows = order.map((x, i) => ({ id: x.id, was: { position: x.position }, now: { position: i + 1 } })).filter((r) => r.was.position !== r.now.position);
      line({ what: `“${name}” in the order`, was: `number ${from}`, now: `number ${to}`, ...at(c), warn: ["The order changes. The dates stay the same."], ops: [{ op: "video_order", rows }] }, v.id);
      continue;
    }

    if (["tick_step", "due_step", "give_step"].includes(w.do)) {
      const c = pickClient(true);
      if (!c || c === "asked") continue;
      const s = pickThing<VStep>(f.steps.filter((x) => x.client === c.id), (x) => x.text, (x) => (x.due ? ukDay(new Date(x.due)) : null), c, "step");
      if (!s) continue;
      const owner = s.given ?? (s.owner === "ceo" ? f.me : s.owner === "videographer" ? c.videographer : c.lead);
      if (w.do === "tick_step") { line({ what: s.text, was: "to do", now: "done", ...at(c), ops: [{ op: "step_tick", id: s.id }] }, s.id); continue; }
      if (w.do === "due_step") {
        const cur = s.due ? ukDay(new Date(s.due)) : null;
        const d = pickDay(s.text, cur, c);
        if (!d) continue;
        if (d < today) { stop(s.text, `${day(d)} has already gone.`, c); continue; }
        if (d === cur) { stop(s.text, `It's already due ${day(d)}.`, c); continue; }
        const l = line({ what: s.text, was: cur ? `due ${day(cur)}` : "no date", now: `due ${day(d)}`, ...at(c), day: d, ops: [{ op: "step", id: s.id, was: { due_at: s.due }, now: { due_at: ukMoment(d, s.due ? ukTime(s.due) : "18:00") } }] }, s.id);
        const bank = bankHolidays(Number(d.slice(0, 4))).get(d);
        if (bank) l.warn.push(`That's ${bank}.`);
        else if (f.days && !f.days.includes(weekday(d))) l.warn.push("That's not one of our working days.");
        continue;
      }
      const p = pickPerson(s.text, c);
      if (!p) continue;
      if (p.id === owner) stop(s.text, `It's already ${p.id === f.me ? "yours" : `${p.name}'s`}.`, c);
      else if (p.role !== "ceo" && !c.team.includes(p.id)) stop(s.text, `${p.name} isn't on ${c.name}'s team. Add them on the client's page first.`, c);
      else if (p.role === "videographer" && s.stageId < 5) stop(s.text, "Videographers don't see steps this early on.", c);
      else line({ what: s.text, was: who(owner) ?? "nobody", now: who(p.id)!, ...at(c), ops: [{ op: "step", id: s.id, was: { given_to: s.given }, now: { given_to: p.id } }] }, s.id);
      continue;
    }

    if (w.do === "add_todo") {
      const text = cap(w.text?.trim() ?? "").slice(0, 500);
      if (!text) { stop("New to-do", "Say what needs doing."); continue; }
      let p = person(f.me) ?? null;
      if (w.person.said || w.person.ref || w.picked?.person) { p = pickPerson(`New to-do: ${text}`); if (!p) continue; }
      const mine = !p || p.id === f.me;
      const c = pickClient(!mine);
      if (c === "asked") continue;
      let d: string | null = null;
      if (w.when.said || w.when.date || w.picked?.date) { d = pickDay(`New to-do: ${text}`, null, c ?? undefined); if (!d) continue; }
      if (d && d < today) { stop(`New to-do: ${text}`, `${day(d)} has already gone.`, c ?? undefined); continue; }
      line({ what: `New to-do${mine ? "" : ` for ${p!.name}`}`, now: `${text}${d ? `, due ${d === today ? "today" : day(d)}` : ""}`, ...(c ? at(c) : { group: "To-dos" }), day: d, ops: [{ op: "todo_add", client_id: c?.id ?? null, assigned_to: p?.id ?? f.me, text, due_date: d }] });
      continue;
    }
    if (w.do === "change_todo" || w.do === "finish_todo") {
      const c = pickClient(false);
      if (c === "asked") continue;
      const t = pickThing<VTodo>(f.todos.filter((x) => !c || x.client === c.id), (x) => x.text, (x) => x.due, c ?? undefined, "to-do");
      if (!t) continue;
      const g = client(t.client) ? at(client(t.client)) : { group: "To-dos" };
      if (w.do === "finish_todo") { line({ what: `To-do: ${t.text}`, was: "to do", now: "done", ...g, ops: [{ op: "todo", id: t.id, was: { done: false }, now: { done: true } }] }, t.id); continue; }
      const was: Op = { op: "" }, now: Op = { op: "" }, a: string[] = [], b: string[] = [];
      if (w.when.said || w.when.date || w.shift || w.picked?.date) {
        const d = pickDay(`To-do: ${t.text}`, t.due, client(t.client));
        if (!d) continue;
        if (d < today) { stop(`To-do: ${t.text}`, `${day(d)} has already gone.`, client(t.client)); continue; }
        was.due_date = t.due; now.due_date = d; a.push(t.due ? `due ${day(t.due)}` : "no date"); b.push(`due ${day(d)}`);
      }
      if (w.person.said || w.person.ref || w.picked?.person) {
        const p = pickPerson(`To-do: ${t.text}`, client(t.client));
        if (!p) continue;
        if (!t.client && p.id !== f.me) { stop(`To-do: ${t.text}`, "It's one of your own, with no client. Add a new to-do for them instead."); continue; }
        was.assigned_to = t.person; now.assigned_to = p.id; a.push(who(t.person) ?? "nobody"); b.push(who(p.id)!);
      }
      if (w.text?.trim()) { was.text = t.text; now.text = cap(w.text.trim()).slice(0, 500); a.push(t.text); b.push(now.text); }
      const { op: _a, ...wasOnly } = was, { op: _b, ...nowOnly } = now;
      if (!b.length) { stop(`To-do: ${t.text}`, "Say what to change: the words, the day or who does it."); continue; }
      line({ what: `To-do: ${t.text}`, was: a.join(", "), now: b.join(", "), ...g, day: now.due_date ?? null, ops: [{ op: "todo", id: t.id, was: wasOnly, now: nowOnly }] }, t.id);
      continue;
    }

    // ---- leads and notes
    const c = pickClient(true);
    if (!c || c === "asked") continue;
    const text = w.text?.trim() ?? "";
    if (w.do === "add_note") {
      if (!text) stop("New note", "Say the note.", c);
      else line({ what: "New note", now: text.slice(0, 4000), ...at(c), ops: [{ op: "note_add", client_id: c.id, text: text.slice(0, 4000) }] });
      continue;
    }
    if (c.active) { stop(w.heard, `${c.name} are already a client, not a lead. Add a note or a to-do instead.`, c); continue; }
    if (w.do === "log_contact") {
      line({ what: "Contacted", was: c.contacted ? `last ${day(ukDay(new Date(c.contacted)))}` : "never", now: `today${text ? `: ${text}` : ""}`, ...at(c), ops: [{ op: "lead_contact", client_id: c.id, text: text.slice(0, 900), was: { last_contacted_at: c.contacted }, now: { last_contacted_at: f.now } }] });
      continue;
    }
    if (w.do === "follow_up") {
      const d = pickDay("Follow-up", c.follow, c);
      if (!d) continue;
      if (d < today) stop("Follow-up", `${day(d)} has already gone.`, c);
      else if (d === c.follow) stop("Follow-up", `It's already ${day(d)}.`, c);
      else line({ what: "Follow-up", was: c.follow ? day(c.follow) : "none", now: day(d), ...at(c), day: d, ops: [{ op: "lead_follow", client_id: c.id, was: { follow_up_date: c.follow }, now: { follow_up_date: d } }] });
      continue;
    }
    if (w.do === "lead_stage") {
      const to = w.number ?? 0, name = (n: number | null) => f.stages.find((s) => s.id === n)?.name ?? "no stage";
      if (!c.system || c.ended) stop("Stage", "They aren't in the System. Open their page to add them.", c);
      else if (to > 4) stop("Stage", "Signing someone up is done on their page, because it needs the day they signed.", c);
      else if (to < 1) stop("Stage", "Say which stage: interested, discovery call, their plan or formal meeting.", c);
      else if (to === c.stage) stop("Stage", `They're already at “${name(to)}”.`, c);
      else line({ what: "Stage", was: name(c.stage), now: name(to), ...at(c), ops: [{ op: "lead_stage", client_id: c.id, was: { stage_id: c.stage }, now: { stage_id: to } }] });
    }
  }
  for (const go of later) go();
  // The same thing asked for twice is one line.
  const seen = new Set<string>();
  out.lines = out.lines.filter((l) => !seen.has(l.key) && Boolean(seen.add(l.key)));
  // A video already on the list on purpose isn't offered again.
  const moved = new Set(out.lines.filter((l) => !l.offered).flatMap((l) => l.ops.filter((o) => o.op === "video" && "publish_on" in o.now).map((o) => o.id)));
  out.lines = out.lines.filter((l) => !l.offered || !l.ops.some((o) => moved.has(o.id)));
  return out;
}

/** What gets saved: two changes to the same thing become one. */
export function opsOf(lines: Built[]): Op[] {
  const out: Op[] = [];
  for (const o of lines.flatMap((l) => l.ops)) {
    const same = ["event_move", "video", "step", "todo"].includes(o.op) && out.find((x) => x.op === o.op && x.id === o.id);
    if (same) { same.was = { ...o.was, ...same.was }; same.now = { ...same.now, ...o.now }; } else out.push({ ...o });
  }
  return out;
}

/** What a line says it will do. If this is different when it's confirmed, the list is shown again. */
export const signOf = (l: Built) => JSON.stringify([l.key, l.what, l.was, l.now, l.ops.map((o) => ({ ...o, now: o.now?.last_contacted_at || o.now?.posted_at ? null : o.now }))]);
export const hideOps = ({ ops: _ops, ...l }: Built): Line => l;
