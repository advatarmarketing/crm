/**
 * Checks the sums behind The Business page (0097) with made-up months: each of the 8
 * problems in turn, small numbers, missing information, the sizes and the money.
 * Run: npx tsx scripts/check-business.ts
 */
import { addDays } from "../lib/videos";
import { eightNumbers, monthsBack, movesFor, oneThing, sizeNow, truthsToday, winCost, worthOf } from "../lib/business/numbers";
import type { FactClient, Facts, Word } from "../lib/business/types";

const today = "2027-06-20";
const ago = (n: number) => addDays(today, -n);
const w = (key: string, kind: Word["kind"], position: number, meta: object): Word => ({ id: key, key, kind, position, title: key, body: null, meta });
const words: Word[] = [
  w("size-1", "size", 1, { to: 5, move: [{ key: "scores", n: 8, t: "a" }, { key: "late", t: "b" }, { key: "whole", t: "c" }] }),
  w("size-2", "size", 2, { to: 10, move: [{ key: "closer", n: 3, t: "a" }, { key: "noceo", t: "b" }] }),
  w("size-3", "size", 3, { to: 20, move: [{ key: "away", t: "a" }] }),
  w("size-4", "size", 4, { to: null, move: [] }),
  w("fix-leaving", "fix", 2, { n: 30 }), w("fix-yes", "fix", 3, { n: 33 }), w("fix-shows", "fix", 4, { n: 70 }), w("fix-calls", "fix", 5, { n: 40 }), w("fix-enquiries", "fix", 6, { n: 5 }),
];
const client = (id: string, o: Partial<FactClient> = {}): FactClient => ({ id, name: `Client ${id}`, active: true, created: ago(300), existing: false, signed: ago(290), left: null, referred: false, how: "form", monthly: 500, ...o });
const lead = (id: string, day: string): FactClient => client(id, { active: false, signed: null, created: day, monthly: null });

/** Four happy clients, enough enquiries, calls and meetings, and one videographer with room. */
function good(): Facts {
  const four = ["a", "b", "c", "d"].map((x) => client(x));
  const leads = Array.from({ length: 9 }, (_, i) => lead(`l${i}`, ago(5 + i * 3)));
  return {
    today, began: ago(400), clients: [...four, ...leads],
    calls: leads.slice(0, 6).map((l, i) => ({ id: `e${i}`, client: l.id, day: ago(2 + i), came: i < 5 })),
    meetings: leads.slice(0, 6).map((l, i) => ({ client: l.id, day: ago(1 + i), yes: i < 3, by: i < 3 ? "sam" : "ceo" })),
    paid: four.map((c) => ({ client: c.id, day: ago(10), amount: 500 })),
    scores: four.map((c) => ({ client: c.id, day: ago(12), score: 9 })),
    delivered: four.map((c) => ({ client: c.id, month: "2027-06-01", promised: 8, posted: 8 })),
    behind: [], late: [], rescues: [], whole: [], ceoAnswers: 0, ceo: ["ceo"],
    people: [{ id: "ceo", name: "The CEO", role: "ceo", max: null, filming: 0 }, { id: "sam", name: "Sam", role: "staff", max: null, filming: 0 }, { id: "vic", name: "Vic", role: "videographer", max: 6, filming: 4 }],
    names: { ceo: "The CEO", sam: "Sam", vic: "Vic" }, finished: [], hours: [], costs: [], price: [], spend: [], truths: [],
  };
}
let bad = 0;
const ok = (yes: boolean, what: string, got?: unknown) => (yes ? console.log("PASS", what) : (bad++, console.log("FAIL", what, JSON.stringify(got))));
const picks = (want: string, what: string, change: (f: Facts) => void) => { const f = good(); change(f); const r = oneThing(f, words); ok(r.key === want, `${want}: ${what}`, r); return r; };

// ---- each of the 8, on its own
picks("fix-unhappy", "one client scored 5", (f) => { f.scores[1] = { client: "b", day: ago(3), score: 5 }; });
picks("fix-unhappy", "videos behind", (f) => { f.behind = [{ client: "a", videos: 2 }]; });
picks("fix-unhappy", "late steps", (f) => { f.late = [{ client: "a", steps: 2 }]; });
picks("fix-unhappy", "a rescue plan", (f) => { f.rescues = ["c"]; });
picks("fix-leaving", "2 of 6 left around month 3", (f) => { f.clients.push(client("x", { active: false, signed: ago(150), left: ago(60) }), client("y", { active: false, signed: ago(140), left: ago(45) })); });
picks("fix-yes", "1 of 6 meetings said yes", (f) => { f.meetings.forEach((m, i) => (m.yes = i === 0)); });
picks("fix-shows", "2 of 6 turned up", (f) => { f.calls.forEach((c, i) => (c.came = i < 2)); });
picks("fix-calls", "2 of 9 enquiries got a call", (f) => { f.clients.push(...Array.from({ length: 12 }, (_, i) => lead(`m${i}`, ago(20 + i)))); });
picks("fix-enquiries", "2 enquiries in a month", (f) => { f.clients = f.clients.filter((c) => !c.id.startsWith("l") || Number(c.id.slice(1)) < 9).map((c) => (c.id.startsWith("l") && Number(c.id.slice(1)) > 1 ? { ...c, created: ago(60) } : c)); });
picks("fix-full", "the videographer is full", (f) => { f.people[2].filming = 6; });
ok(/room for 2 more clients/.test(picks("fix-more", "all fine with room", () => {}).why), "and says how much room");
// ---- the order: the first one wins, even when later ones are worse
picks("fix-unhappy", "beats everything below it", (f) => { f.scores[0].score = 4; f.meetings.forEach((m) => (m.yes = false)); f.calls.forEach((c) => (c.came = false)); });
picks("fix-yes", "beats people not turning up", (f) => { f.meetings.forEach((m) => (m.yes = false)); f.calls.forEach((c) => (c.came = false)); });
// ---- small numbers aren't a problem, they're too few
let r = picks("fix-more", "0 of 4 meetings is too few", (f) => { f.meetings = f.meetings.slice(0, 4).map((m) => ({ ...m, yes: false })); });
ok(r.unsure.some((u) => /only 4/.test(u)), "and it says so", r.unsure);
r = picks("fix-more", "1 client leaving at month 3 is too few", (f) => { f.clients = f.clients.filter((c) => c.id !== "a"); f.clients.push(client("x", { active: false, signed: ago(120), left: ago(40) })); });
r = picks("fix-more", "still deciding isn't a no", (f) => { f.meetings.forEach((m, i) => (m.yes = i ? null : true)); });
// ---- missing information is said, never guessed
r = picks("fix-more", "no level set for the videographer", (f) => { f.people[2].max = null; f.people[2].filming = 9; });
ok(r.unsure.some((u) => /level/.test(u)) && !/room for/.test(r.why), "asks for the level instead of guessing", r);
r = picks("fix-more", "the CRM has only kept 10 days", (f) => { f.began = ago(10); f.clients = f.clients.filter((c) => !c.id.startsWith("l")); f.calls = []; f.meetings = []; });
ok(r.unsure.length >= 3, "lists what it couldn't check", r.unsure);
r = picks("fix-more", "a client nobody has asked", (f) => { f.scores = f.scores.slice(1); });
ok(r.unsure.some((u) => /1 of 4 clients/.test(u)), "says who hasn't been asked", r.unsure);
r = picks("fix-more", "calls nobody marked", (f) => { f.calls.forEach((c) => (c.came = null)); });
ok(r.unsure.some((u) => /not marked/.test(u)), "says they aren't marked", r.unsure);

// ---- the 8 numbers
const f = good();
const months = monthsBack(today);
ok(months.join() === "2027-06-01,2027-05-01,2027-04-01,2027-03-01", "this month and the last 3", months);
const n = Object.fromEntries(eightNumbers(f, months).map((x) => [x.key, x.cells]));
ok(Object.keys(n).length === 8, "eight of them");
ok(n.calls[0].main === "6" && /5 of 6 turned up \(83%\)/.test(n.calls[0].sub!), "calls: counts, then the percentage", n.calls[0]);
ok(n.meetings[0].main === "3 of 6" && n.meetings[0].sub === "50% said yes", "meetings", n.meetings[0]);
ok(n.paid[0].main === "£500" && n.paid[1].main === "–", "average paid, blank with none", n.paid);
ok(n.happy[0].main === "9" && n.happy[0].few, "4 scores are too few to tell", n.happy[0]);
ok(n.videos[0].main === "32 of 32", "videos", n.videos[0]);
const over = good(); over.delivered[0].posted = 7; over.delivered[1].posted = 12;
ok(eightNumbers(over, months).find((x) => x.key === "videos")!.cells[0].main === "31 of 32", "extra for one doesn't hide another being behind");
ok(n.referrals[0].main === "–", "no new clients, no number", n.referrals[0]);
const small = good(); small.meetings = small.meetings.slice(0, 3);
const s = eightNumbers(small, months).find((x) => x.key === "meetings")!.cells[0];
ok(s.main === "3 of 3" && s.few && !/%/.test(s.sub!), "3 of 3 isn't 100%", s);
const young = good(); young.began = "2027-06-10";
ok(eightNumbers(young, months).find((x) => x.key === "calls")!.cells[1].sub === "Not kept yet", "months before the CRM kept track say so");

// ---- sizes
ok(sizeNow(f, words)!.now.key === "size-1", "4 clients is the first size");
const at = (k: number) => { const g = good(); g.clients = Array.from({ length: k }, (_, i) => client(`z${i}`)); return sizeNow(g, words)!.now.key; };
ok(at(5) === "size-1" && at(6) === "size-2" && at(10) === "size-2" && at(11) === "size-3" && at(21) === "size-4", "5, 6, 10, 11 and 21", [at(5), at(6), at(10), at(11), at(21)]);
const ready = good(); ready.whole = [{ client: "a", missing: 0 }];
ready.truths = ["scores", "late", "whole"].map((key) => ({ key, ok: true, since: ago(61), checked: ago(1) }));
ok(sizeNow(ready, words)!.ready, "every line true for 2 months: ready");
ready.truths[1].since = ago(30); ok(!sizeNow(ready, words)!.ready, "one line only a month: not yet");
ready.truths[1] = { key: "late", ok: true, since: ago(90), checked: ago(20) }; ok(!sizeNow(ready, words)!.ready, "not checked for 3 weeks: not yet");
ready.truths[1] = { key: "late", ok: true, since: ago(90), checked: ago(1) }; ready.late = [{ client: "a", steps: 1 }]; ok(!sizeNow(ready, words)!.ready, "late today: not yet");
ok(!sizeNow(good(), words)!.moves.find((m) => m.key === "whole")!.ok, "nobody new has joined: that line isn't true yet");
ok(movesFor(f, words[1])[0].ok, "Sam closed 3 without the CEO");
ok(JSON.stringify(Object.keys(truthsToday(f, words)).sort()) === '["closer","late","noceo","scores","whole"]', "the daily check covers every line but the CEO's own");
const none = good(); none.clients = []; ok(!sizeNow(none, words)!.moves.some((m) => m.ok), "no clients: nothing counts as true", sizeNow(none, words)!.moves);

// ---- worth it
const m = good();
m.costs = [{ client: "a", people: 200, tools: 50, hours: 10 }, { client: "b", people: 600, tools: 0, hours: null }, { client: "c", people: 100, tools: null, hours: null }];
m.price = [{ client: "d", hours: 8, perVideo: [0.6, 0.8] }];
m.finished = [{ id: "v1", client: "a", day: ago(3) }, { id: "v2", client: "a", day: ago(4) }];
m.hours = [{ client: "a", kind: "editing", hours: 3, day: ago(3), video: "v1" }, { client: "a", kind: "filming", hours: 10, day: ago(5), video: null }, { client: "d", kind: "other", hours: 9, day: ago(5), video: null }, { client: "d", kind: "other", hours: 50, day: ago(45), video: null }];
const v = Object.fromEntries(worthOf(m).map((x) => [x.id, x]));
ok(v.a.left === 250 && /13 hours/.test(v.a.flag!) && v.a.perVideo === 3 && v.a.known === 1 && v.a.finished === 2, "a: money left, far too many hours, 1 of 2 videos timed", v.a);
ok(/£100 a month more/.test(v.b.flag!), "b: costs more than they pay", v.b);
ok(v.c.left === null && !v.c.flag, "c: tools not filled in, so no answer", v.c);
ok(v.d.covered === 8 && !v.d.flag && v.d.hours === 9, "d: 9 hours against 8 is fine, and older hours don't count", v.d);

// ---- what a client costs to win
ok(winCost(f).each === null && winCost(f).first30 === null, "blank until it's filled in");
const c = good(); c.clients.push(client("n1", { signed: ago(40), created: ago(50) }), client("n2", { signed: ago(5), created: ago(9) })); c.spend = [{ month: "2027-05-01", amount: 300, note: null }, { month: "2027-06-01", amount: 100, note: null }];
c.paid.push({ client: "n1", day: ago(40), amount: 700 }, { client: "n1", day: ago(2), amount: 700 });
ok(winCost(c).each === 200 && winCost(c).first30 === 700 && winCost(c).first30n === 1, "£400 for 2, and only full first months count", winCost(c));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
