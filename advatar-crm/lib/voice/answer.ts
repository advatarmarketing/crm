/** Answers to a question, straight from the database. The AI only says which question it was, so nothing is made up. */
import { stepDue } from "@/lib/deadlines";
import { addDays } from "@/lib/videos";
import { dayWords, timeWords, ukDay, ukTime, weekday, whenFrom } from "./dates";
import type { VClient, VoiceFacts } from "./facts";
import { fits } from "./match";
import type { Answer, Wish } from "./types";

export function answerFor(w: Wish, f: VoiceFacts, c: VClient | null, span: { from: string; to: string } | null): Answer {
  const { today } = f;
  const day = (k: string) => dayWords(k, today);
  const of = (id: string | null) => f.clients.find((x) => x.id === id)?.name ?? "";
  const page = (id: string, tab = "steps") => `/app/clients/${id}?tab=${tab}`;
  const mine = <T extends { client: string | null }>(x: T) => !c || x.client === c.id;
  const live = new Set(f.clients.filter((x) => !x.ended).map((x) => x.id));
  const left = <T,>(list: T[], n = 12) => (list.length > n ? `And ${list.length - n} more.` : undefined);
  const name = (v: { title: string | null; pillar: string | null }) => v.title ?? (v.pillar ? `${v.pillar} video` : "Untitled video");
  const who = (id: string | null) => (id === f.me ? "You" : f.people.find((p) => p.id === id)?.name ?? "Nobody");

  const lateSteps = f.steps.filter((s) => mine(s) && live.has(s.client) && s.due && s.due < f.now);
  const lateVideos = f.videos.filter((v) => mine(v) && live.has(v.client) && !v.posted && v.day && (v.day < today || (v.day <= addDays(today, 14) && !v.filmed && stepDue(v.day, "film") < today)));

  if (w.ask === "late") {
    const to = f.todos.filter((t) => mine(t) && t.due && t.due < today);
    const lines = [
      ...lateVideos.sort((a, b) => a.day!.localeCompare(b.day!)).map((v) => ({ text: `“${name(v)}”`, sub: `${of(v.client)}. ${v.day! < today ? `Should have gone out ${day(v.day!)}` : `Goes out ${day(v.day!)} and isn't filmed`}.`, href: page(v.client, "calendar") })),
      ...lateSteps.map((s) => ({ text: s.text, sub: `${of(s.client)}. Was due ${day(ukDay(new Date(s.due!)))}.`, href: page(s.client) })),
      ...to.map((t) => ({ text: t.text, sub: `${t.client ? `${of(t.client)}. ` : ""}${who(t.person)}, due ${day(t.due!)}.`, href: t.client ? page(t.client) : "/app/todo" })),
    ];
    return { title: lines.length ? `${lines.length} late${c ? ` for ${c.name}` : ""}` : `Nothing is late${c ? ` for ${c.name}` : ""}`, lines: lines.slice(0, 12), note: left(lines) };
  }

  if (w.ask === "whats_on") {
    const one = whenFrom(w.when.said, today);
    const s = one && "date" in one ? { from: one.date, to: one.date } : span ?? { from: today, to: addDays(today, 7 - weekday(today)) };
    const inside = (d: string | null) => Boolean(d && d >= s.from && d <= s.to);
    const rows = [
      ...f.events.filter((e) => mine(e) && inside(ukDay(new Date(e.start)))).map((e) => ({ at: e.start, text: e.title, sub: `${day(ukDay(new Date(e.start)))}${e.allDay ? "" : `, ${timeWords(ukTime(e.start))}`}${e.client ? `. ${of(e.client)}` : ""}`, href: "/app/calendar" })),
      ...f.videos.filter((v) => mine(v) && !v.posted && inside(v.day)).map((v) => ({ at: `${v.day}T23:00`, text: `“${name(v)}” goes out`, sub: `${day(v.day!)}. ${of(v.client)}`, href: page(v.client, "calendar") })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    const span2 = s.from === s.to ? day(s.from) : `${day(s.from)} to ${day(s.to)}`;
    return { title: rows.length ? `${span2}${c ? `, ${c.name}` : ""}` : `Nothing planned, ${span2}${c ? `, for ${c.name}` : ""}`, lines: rows.slice(0, 14).map(({ at: _at, ...r }) => r), note: left(rows, 14) };
  }

  if (w.ask === "client" && c) {
    const next = f.events.find((e) => e.client === c.id && e.start > f.now);
    const video = f.videos.filter((v) => v.client === c.id && !v.posted && v.day && v.day >= today).sort((a, b) => a.day!.localeCompare(b.day!))[0];
    const step = f.steps.find((s) => s.client === c.id && s.due && s.due >= f.now);
    const lines = [
      { text: c.ended ? "They've left" : f.stages.find((s) => s.id === c.stage)?.name ?? (c.active ? "A client" : "A lead"), sub: "Stage", href: page(c.id) },
      { text: lateSteps.length + lateVideos.length ? `${lateSteps.length + lateVideos.length} late` : "Nothing late", sub: [...lateVideos.map(name), ...lateSteps.map((s) => s.text)].slice(0, 3).join(", ") || undefined, href: page(c.id) },
      ...(next ? [{ text: next.title, sub: `Next: ${day(ukDay(new Date(next.start)))}${next.allDay ? "" : `, ${timeWords(ukTime(next.start))}`}`, href: page(c.id) }] : []),
      ...(video ? [{ text: `“${name(video)}”`, sub: `Next video, ${day(video.day!)}`, href: page(c.id, "calendar") }] : []),
      ...(step ? [{ text: step.text, sub: `Next step, due ${day(ukDay(new Date(step.due!)))}`, href: page(c.id) }] : []),
      ...(!c.active && c.follow ? [{ text: `Follow up ${day(c.follow)}`, href: page(c.id) }] : []),
    ];
    return { title: c.name, lines };
  }

  if (w.ask === "todos") {
    const them = /^(me|my|i|mine)$/i.test(w.person.said ?? "") || !w.person.said ? f.people.find((p) => p.id === f.me) : fits(w.person.said, f.people, (p) => [p.name])[0] ?? f.people.find((p) => p.ref === w.person.ref);
    const list = f.todos.filter((t) => mine(t) && (c || !them || t.person === them.id));
    // The CEO's login can't see another person's own private to-dos, so say what this is.
    return { title: `${list.length} to-do${list.length === 1 ? "" : "s"}${c ? ` for ${c.name}` : them && them.id !== f.me ? ` for ${them.name}` : ""}`, lines: list.slice(0, 12).map((t) => ({ text: t.text, sub: [t.client ? of(t.client) : null, t.due ? `due ${day(t.due)}` : null].filter(Boolean).join(", ") || undefined, href: t.client ? page(t.client) : "/app/todo" })), note: left(list) };
  }

  if (w.ask === "follow_ups") {
    const list = f.clients.filter((x) => !x.active && !x.ended && x.follow && x.follow <= addDays(today, 7)).sort((a, b) => a.follow!.localeCompare(b.follow!));
    return { title: list.length ? `${list.length} to follow up this week` : "Nobody to follow up this week", lines: list.slice(0, 12).map((x) => ({ text: x.name, sub: x.follow! < today ? `Was due ${day(x.follow!)}` : day(x.follow!), href: page(x.id) })), note: left(list) };
  }
  return { title: "I can't answer that one yet", lines: [], note: "I can tell you what's late, what's on, how a client is doing, to-dos and who to follow up." };
}
