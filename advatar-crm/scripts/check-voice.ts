/**
 * Checks "Talk to the CRM" (0098) without the AI or a database: the days people say, names that
 * could be two clients, knock-on effects, and that nothing off the list can be asked for.
 * Run: npx tsx scripts/check-voice.ts
 */
import { build, opsOf, spanFrom } from "../lib/voice/build";
import { bankHolidays, timeWords, ukMoment, whenFrom } from "../lib/voice/dates";
import type { VClient, VEvent, VoiceFacts, VVideo } from "../lib/voice/facts";
import type { Wish } from "../lib/voice/types";

let bad = 0;
const ok = (yes: unknown, what: string, got?: unknown) => (yes ? console.log("PASS", what) : (bad++, console.log("FAIL", what, JSON.stringify(got))));
const THU = "2027-01-07", MON = "2027-01-04";
const when = (s: string, t = THU) => { const w = whenFrom(s, t); return w ? ("date" in w ? w.date : w.either.join("|")) : null; };

// ---- days, said on Thursday 7 January 2027
for (const [s, want] of [
  ["today", "2027-01-07"], ["tomorrow", "2027-01-08"], ["Friday", "2027-01-08"], ["this Friday", "2027-01-08"], ["next Friday", "2027-01-08|2027-01-15"], ["next Monday", "2027-01-11"], ["Monday", "2027-01-11"], ["Tuesday next week", "2027-01-12"], ["next week Friday", "2027-01-15"],
  ["Thursday", "2027-01-07|2027-01-14"], ["next Thursday", "2027-01-14"], ["a week on Monday", "2027-01-18"], ["Monday week", "2027-01-18"], ["a week today", "2027-01-14"], ["in two weeks", "2027-01-21"], ["in 3 days", "2027-01-10"], ["the 15th", "2027-01-15"], ["the 5th", "2027-02-05"], ["Friday the 15th", "2027-01-15"],
  ["Thursday the 15th", "2027-01-14|2027-01-15"], ["2nd of February", "2027-02-02"], ["February 2nd", "2027-02-02"], ["the third of March", "2027-03-03"], ["12/2", "2027-02-12"], ["the 31st", "2027-01-31"], ["31st of February", null], ["the day after tomorrow", "2027-01-09"], ["end of the month", "2027-01-31"], ["end of the week", "2027-01-08"], ["at some point", null], ["may", null], ["", null], ["29th of February 2028", "2028-02-29"], ["the twenty first", "2027-01-21"], ["2 Jan", "2028-01-02"], ["Good Friday", "2027-03-26"], ["Easter Monday", "2027-03-29"], ["Boxing Day", "2027-12-26"], ["New Year's Day", "2028-01-01"],
] as [string, string | null][]) ok(when(s) === want, `“${s}” on a Thursday: ${want}`, when(s));
ok(when("next Friday", "2027-01-10") === "2027-01-15", "“next Friday” on a Sunday is just the one", when("next Friday", "2027-01-10"));
ok(when("Wednesday the 24th", "2027-12-30") === "2028-01-24|2028-01-26" || /\|/.test(when("Wednesday the 24th", "2027-12-30") ?? ""), "a day and number that don't match are asked about", when("Wednesday the 24th", "2027-12-30"));
ok(ukMoment("2027-07-05", "10:00") === "2027-07-05T09:00:00.000Z" && ukMoment("2027-01-05", "10:00") === "2027-01-05T10:00:00.000Z" && ukMoment("2027-03-28", "10:00") === "2027-03-28T09:00:00.000Z", "10am is 10am in summer, winter and on the day the clocks change");
ok([...bankHolidays(2027).keys()].join() === "2027-01-01,2027-03-26,2027-03-29,2027-05-03,2027-05-31,2027-08-30,2027-12-27,2027-12-28", "2027's bank holidays", [...bankHolidays(2027).keys()]);
ok([...bankHolidays(2022).keys()].filter((k) => k > "2022-12" || k < "2022-02").join() === "2022-01-03,2022-12-26,2022-12-27", "a Saturday New Year and a Sunday Christmas", [...bankHolidays(2022).keys()]);
ok(timeWords("10:00") === "10am" && timeWords("14:30") === "2.30pm" && timeWords("00:15") === "12.15am" && timeWords("12:00") === "12pm", "times in words");
ok(spanFrom("move all of next week's videos", THU)?.from === "2027-01-11" && spanFrom("this week", THU)?.to === "2027-01-10", "weeks run Monday to Sunday");

// ---- a small agency on Thursday 7 January 2027, 9am
const C = (id: string, name: string, o: Partial<VClient> = {}): VClient => ({ id, ref: `c${id}`, name, contact: null, active: true, stage: 10, ended: false, lead: "sam", videographer: "vic", contacted: null, follow: null, team: ["sam", "vic"], system: true, ...o });
const E = (id: string, title: string, start: string, client: string | null, o: Partial<VEvent> = {}): VEvent => ({ id, ref: `e${id}`, title, kind: "Shoot day", start, end: null, allDay: false, client, person: "vic", place: null, videos: [], ...o });
const V = (id: string, client: string, title: string, day: string | null, o: Partial<VVideo> = {}): VVideo => ({ id, ref: `v${id}`, client, title, pillar: null, day, description: null, posted: null, cycle: "cy", position: null, order: 1, filmed: true, ready: true, ...o });
const facts = (o: Partial<VoiceFacts> = {}): VoiceFacts => ({
  now: `${THU}T09:00:00.000Z`, today: THU, me: "ceo",
  clients: [C("bs", "Bright Smiles", { contact: "Priya Shah" }), C("bg", "Bright Gardens"), C("cc", "Card Co"), C("lg", "Lee's Gym", { active: false, stage: 2, follow: "2027-01-09" }), C("gone", "Old Cafe", { ended: true })],
  events: [E("s1", "Bright Smiles shoot", "2027-01-11T10:00:00.000Z", "bs", { videos: ["v2"] }), E("s2", "Card Co shoot", "2027-01-13T09:00:00.000Z", "cc"), E("k1", "Catch up", "2027-01-12T14:00:00.000Z", "bs", { kind: "Call", person: "sam" })],
  videos: [V("v1", "bs", "Meet the team", "2027-01-12", { position: 1 }), V("v2", "bs", "Whitening day", "2027-01-26", { filmed: false, ready: false, position: 2 }), V("v3", "bs", "Whitening facts", "2027-01-14", { position: 3 }), V("v4", "cc", "How cards are made", "2027-01-15", { cycle: null }), V("v5", "bs", "Old one", "2027-01-05", { position: 4 })],
  steps: [{ id: "st1", ref: "sst1", client: "bs", stage: "Post", stageId: 8, text: "Send the Friday update", owner: "lead", given: null, due: "2027-01-08T18:00:00.000Z", must: true }],
  todos: [{ id: "t1", ref: "tt1", text: "Order a new light", client: null, person: "ceo", due: "2027-01-06" }, { id: "t2", ref: "tt2", text: "Send logo files", client: "cc", person: "sam", due: null }],
  people: [{ id: "ceo", ref: "pceo", name: "Cee Oh", role: "ceo", away: null }, { id: "sam", ref: "psam", name: "Sam Lee", role: "staff", away: null }, { id: "vic", ref: "pvic", name: "Vic Ray", role: "videographer", away: null }, { id: "zed", ref: "pzed", name: "Zed Poe", role: "staff", away: null }],
  cycles: [{ id: "cy", client: "bs", number: 2, from: "2027-01-01", to: "2027-01-31" }], stages: [{ id: 1, name: "They're interested" }, { id: 2, name: "Discovery call" }, { id: 3, name: "Build their plan" }, { id: 4, name: "Formal meeting" }],
  categories: [{ id: "k-s", name: "Shoot day" }, { id: "k-c", name: "Call" }, { id: "k-m", name: "Meeting" }, { id: "k-o", name: "Other" }], days: [1, 2, 3, 4, 5], ...o,
});
let id = 0;
type Short = Omit<Partial<Wish>, "client" | "thing" | "person" | "when"> & { do: Wish["do"]; c?: [string | null, string | null]; t?: [string | null, ...string[]]; p?: [string | null, string | null]; w?: string; date?: string; time?: string };
const wish = ({ c, t, p, w, date, time, ...o }: Short): Wish => ({ id: `w${++id}`, heard: "what was said", client: { said: c?.[0] ?? null, ref: c?.[1] ?? null }, thing: { said: t?.[0] ?? null, refs: (t?.slice(1) as string[]) ?? [] }, person: { said: p?.[0] ?? null, ref: p?.[1] ?? null }, when: { said: w ?? null, date: date ?? null, time: time ?? null }, shift: null, span: null, kind: null, text: null, number: null, ask: null, no: null, ...o });
const go = (...s: Short[]) => build(s.map(wish), facts());
const one = (r: ReturnType<typeof go>) => r.lines.find((l) => !l.offered)!;

// 1
let r = go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["the Meet the team video", "vv1"], w: "Thursday the 14th" });
ok(one(r).was === "Tue 12 Jan" && one(r).now === "Thu 14 Jan" && one(r).ops[0].now.publish_on === "2027-01-14", "1. one video moves, with full dates", r.lines);
ok(/Whitening facts/.test(one(r).warn.join()), "   and says another goes out that day", one(r).warn);
// 2
r = go({ do: "move_event", c: ["Bright Smiles", "cbs"], t: ["shoot", "es1"], kind: "shoot", w: "Wednesday" });
ok(one(r).now === "Wed 13 Jan, 10am" && /Vic Ray already has “Card Co shoot” for Card Co that day at 9am/.test(one(r).warn.join()), "2. a shoot moves onto another shoot's day and says so", one(r));
// 3
r = go({ do: "move_event", c: ["Bright Smiles", "cbs"], t: ["shoot", "es1"], kind: "shoot", shift: 14, w: "back two weeks" });
const also = r.lines.filter((l) => l.offered);
ok(one(r).now === "Mon 25 Jan, 10am" && also.length === 1 && also[0].was === "Tue 26 Jan" && also[0].now > "", "3. moving the shoot makes its video late, and offers to move it", r.lines);
ok(also[0]?.ops[0].now.publish_on === "2027-02-02", "   to the first Tuesday that leaves enough time", also[0]);
// 4
r = go({ do: "move_many", c: ["Bright Smiles", "cbs"], heard: "move all of Bright Smiles' next week back a week", shift: 7, span: { from: null, to: null, what: "both" } });
ok(r.lines.filter((l) => !l.offered).length === 4 && r.lines.every((l) => l.group === "Bright Smiles") && r.lines.some((l) => l.now === "Tue 19 Jan, 2pm"), "4. a whole week moves: 2 videos, the shoot and the call", r.lines.map((l) => [l.what, l.was, l.now]));
// 5
r = go({ do: "move_video", c: ["Bright", "cbs"], t: ["video"], w: "Friday" });
ok(one(r).ask?.q === "Which one?" && one(r).ask!.choices.map((x) => x.label).join() === "Bright Smiles,Bright Gardens" && !one(r).ops.length, "5. two clients with similar names: asks, even if the AI picked one", one(r));
r = build([{ ...wish({ do: "move_video", c: ["Bright", "cbs"], t: ["Meet the team", "vv1"], w: "Friday" }), picked: { client: "bs" } }], facts());
ok(one(r).ops.length === 1, "   and goes on once it's answered", one(r));
ok(one(go({ do: "add_note", c: ["bright smile", "cbs"], text: "x" })).group === "Bright Smiles", "   “bright smile” is still Bright Smiles");
// 6
r = go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Meet the team", "vv1"], w: "next Friday" });
ok(one(r).ask?.choices.map((x) => x.label).join() === "Fri 8 Jan,Fri 15 Jan" && !one(r).ops.length, "6. “next Friday” on a Thursday: asks which", one(r));
// 7
r = go({ do: "move_video", c: ["Card Co", "ccc"], t: ["How cards are made", "vv4"], w: "Monday the 18th" }, { do: "add_todo", c: [null, "ccc"], p: ["Sam", "psam"], text: "send the new dates to the client", w: "today" }, { do: "tick_step", c: ["Bright Smiles", "cbs"], t: ["Friday update", "sst1"] });
ok(r.lines.length === 3 && r.lines.every((l) => l.ops.length === 1) && r.lines[1].now === "Send the new dates to the client, due today" && r.lines[1].what === "New to-do for Sam Lee", "7. three changes in one sentence", r.lines);
// 8
r = build([{ ...wish({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Meet the team", "vv1"], w: "Friday" }), id: "w1" }], facts());
ok(one(r).now === "Fri 8 Jan" && r.lines.length === 1, "8. a changed mind is one line with the last answer", r.lines);
// 9
r = go({ do: "refuse", no: "delete", heard: "delete Card Co" });
ok(!r.lines.length && /can't delete a client/.test(r.said[0]), "9. deleting a client is refused", r);
ok(["money", "password", "send"].every((no) => { const x = go({ do: "refuse", no: no as "money" }); return !x.lines.length && x.said.length === 1; }), "   and money, passwords and sending");
// 10
r = go({ do: "cancel_event", c: ["Bright Smiles", "cbs"], t: ["shoot", "es1"], kind: "shoot" });
ok(one(r).now === "cancelled" && /Whitening day/.test(one(r).warn.join()), "10. cancelling a shoot says what was being filmed", one(r));
// 11
r = go({ do: "add_event", kind: "shoot", c: ["Card Co", "ccc"], w: "Good Friday", date: "2027-03-26", time: "10:00" });
ok(one(r).now === "Fri 26 Mar, 10am, with Vic Ray" && /Good Friday/.test(one(r).warn.join()), "11. a new shoot on a bank holiday", one(r));
r = go({ do: "add_event", kind: "shoot", c: ["Card Co", "ccc"], w: "Saturday" , time: "10:00" });
ok(/working days/.test(one(r).warn.join()), "    or on a day we don't work", one(r));
// 12
r = go({ do: "add_event", kind: "call", c: ["Lee's Gym", "clg"], w: "Tuesday" });
ok(one(r).ask?.q === "What time?", "12. a call with no time is asked about", one(r));
r = build([{ ...wish({ do: "add_event", kind: "call", c: ["lees gym", "clg"], w: "Tuesday" }), picked: { time: "14:30" } }], facts());
ok(one(r).now === "Tue 12 Jan, 2.30pm" && one(r).ops[0].starts_at === "2027-01-12T14:30:00.000Z", "    then added", one(r));
// 13
r = go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["whitening", "vv2"], w: "Friday the 15th" });
ok(one(r).ask?.choices.length === 2, "13. two videos with that word: asks", one(r));
r = go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["the video", "vv1"], w: "Friday the 15th" });
ok(one(r).ask?.q === "Which one?", "    and “the video” isn't enough either", one(r));
// 14
r = go({ do: "due_step", c: ["Bright Smiles", "cbs"], t: ["Friday update", "sst1"], w: "Monday" }, { do: "give_step", c: ["Bright Smiles", "cbs"], t: ["Friday update", "sst1"], p: ["Vic", "pvic"] });
ok(r.lines[0].now === "due Mon 11 Jan" && r.lines[1].was === "Sam Lee" && r.lines[1].now === "Vic Ray" && opsOf(r.lines).length === 1, "14. a step's day and person, saved as one change", r.lines);
ok(/isn't on Bright Smiles's? team/.test(one(go({ do: "give_step", c: ["Bright Smiles", "cbs"], t: ["Friday update", "sst1"], p: ["Zed", "pzed"] })).problem ?? ""), "    not to someone who isn't on that client");
// 15
r = go({ do: "log_contact", c: ["Lee's Gym", "clg"], text: "wants to start in February" }, { do: "follow_up", c: ["Lee's Gym", "clg"], w: "Wednesday" }, { do: "lead_stage", c: ["Lee's Gym", "clg"], number: 3 });
ok(r.lines.map((l) => l.now).join("; ") === "today: wants to start in February; Wed 13 Jan; Build their plan", "15. a lead: spoke to them, follow up, next stage", r.lines);
ok(/their page/.test(one(go({ do: "lead_stage", c: ["Lee's Gym", "clg"], number: 5 })).problem ?? ""), "    signing them up isn't done by voice");
// 16
r = go({ do: "finish_todo", t: ["new light", "tt1"] }, { do: "change_todo", t: ["logo files", "tt2"], w: "Friday" });
ok(r.lines[0].now === "done" && r.lines[1].now === "due Fri 8 Jan", "16. to-dos finished and changed", r.lines);
// 17
r = go({ do: "order_video", c: ["Bright Smiles", "cbs"], t: ["Whitening facts", "vv3"], number: 1 });
ok(one(r).was === "number 3" && JSON.stringify(one(r).ops[0].rows.map((x: { id: string; now: { position: number } }) => x.id + x.now.position)) === '["v31","v12","v23"]', "17. order in the month", one(r).ops);
// 18
r = go({ do: "posted_video", c: ["Bright Smiles", "cbs"], t: ["old one", "vv5"] }, { do: "rename_video", c: ["Card Co", "ccc"], t: ["How cards are made", "vv4"], text: "Made by hand" }, { do: "note_video", c: ["Card Co", "ccc"], t: ["How cards are made", "vv4"], text: "Use the new music" });
ok(r.lines[0].now === "posted Tue 5 Jan" && r.lines[1].now === "Made by hand" && opsOf(r.lines).length === 2, "18. posted, renamed and a note", r.lines);
// 19
r = go({ do: "question", ask: "late" });
ok(r.answers[0].title === "2 late" && !r.lines.length && r.answers[0].lines.some((l) => /Old one/.test(l.text)), "19. what's late is answered and changes nothing", r.answers);
r = go({ do: "question", ask: "whats_on", heard: "what's on next week", c: ["Bright Smiles", "cbs"] }); ok(r.answers[0].lines.length === 4, "    what's on next week", r.answers);
r = go({ do: "question", ask: "client", c: ["Card Co", "ccc"] }); ok(r.answers[0].title === "Card Co", "    how a client is doing", r.answers);
r = go({ do: "question", ask: "other" }); ok(/can't answer/.test(r.answers[0].title), "    and says when it can't answer");
// 20
r = go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Meet the team", "vv1"] }, { do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Meet the team", "vv1"], w: "yesterday" }, { do: "add_todo", p: ["Sam", "psam"], text: "ring them" }, { do: "add_note", c: ["Sunny", null], text: "x" }, { do: "unclear", heard: "um the thing" });
ok(r.lines[0].ask?.q === "Which day?" && /already gone/.test(r.lines[1].problem ?? "") && r.lines[2].ask?.q === "Which client?" && /can't find “Sunny”/.test(r.lines[3].ask?.q ?? "") && r.said.length === 1 && !opsOf(r.lines).length, "20. nothing is guessed: no day, a day that's gone, no client, a client we don't have", r);
// ---- more traps
r = go({ do: "move_event", c: ["Bright Smiles", "cbs"], t: ["shoot", "es1"], kind: "shoot", w: "Tuesday the 12th", time: "14:00" }, { do: "move_event", c: ["Bright Smiles", "cbs"], t: ["catch up", "ek1"], kind: "call", w: "Friday the 15th" });
ok(!r.lines[0].warn.some((x) => /Catch up/.test(x)), "a clash that another line on the list clears isn't mentioned", r.lines[0].warn);
r = go({ do: "move_event", c: ["Bright Smiles", "cbs"], t: ["shoot", "es1"], kind: "shoot", shift: 14 }, { do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Whitening day", "vv2"], w: "February 9th" });
ok(!r.lines.some((l) => l.offered) && !r.lines[0].warn.length, "no offer when the video is already being moved to a good day", r.lines);
r = go({ do: "move_event", c: ["Card Co", "ccc"], t: ["shoot", "es2"], kind: "shoot", time: "15:00" });
ok(one(r).now === "Wed 13 Jan, 3pm", "only the time changes", one(r));
r = go({ do: "add_note", c: ["Card Co", "cbs"], text: "x" });
ok(one(r).ask?.choices.length === 2, "the AI saying one client and the words another is asked about", one(r));
r = go({ do: "add_event", kind: "shoot", c: ["Old Cafe", "cgone"], w: "Monday", time: "10:00" });
ok(/have left/.test(one(r).problem ?? ""), "nothing new for a client who has left");
ok(!["delete", "invoice", "price", "password", "wage", "payment", "send"].some((x) => JSON.stringify(opsOf(go({ do: "move_video", c: ["Bright Smiles", "cbs"], t: ["Meet the team", "vv1"], w: "Friday" }).lines)).includes(x)), "nothing off the list is ever made");
ok(build([wish({ do: "move_video", c: ["Card Co", "ccc"], t: ["cards", "vv4"], w: "Friday" })], facts({ today: MON, now: `${MON}T09:00:00.000Z` })).lines[0].now === "Fri 8 Jan", "“Friday” on a Monday");
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
