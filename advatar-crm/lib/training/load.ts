import { loadScript } from "@/lib/sales/load";
import type { ScriptRow } from "@/lib/sales/types";
import type { BoardRow, Point, PracticeClient, PracticeRun, TrainingItem } from "./types";

/** Reading sales training (0091). RLS decides: your own, or everyone's for the CEO. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const ITEM_COLUMNS = "id, key, kind, position, title, watch, learn, practise, done_when, video_at, links, parts, needs_note, test, passes";
export const RUN_COLUMNS = "id, person_id, client_name, kind, test_item, lines, started_at, finished_at, points, score, good, good_quote, fix, fix_quote";

export interface MySales {
  step: number;
  started_on: string;
  passed_at: string | null;
  focus: string | null;
  tries_from: string;
}
export interface ToCheck {
  callId: string;
  clientId: string;
  client: string;
  personId: string;
  person: string;
  at: string;
  url: string | null;
  score: number;
  points: Point[];
  good: string | null;
  fix: string | null;
  checked: boolean;
}

/** Whether this person has the training page at all: the CEO, managers, and anyone on the Sales path. */
export async function hasTraining(supabase: Db, userId: string, role: string): Promise<boolean> {
  if (role === "ceo" || role === "operations_manager") return true;
  if (role !== "staff") return false;
  const [m, s] = await Promise.all([
    supabase.from("journey_members").select("journey_paths!inner(key)").eq("profile_id", userId).maybeSingle(),
    supabase.from("sales_people").select("person_id").eq("person_id", userId).maybeSingle(),
  ]);
  return m.data?.journey_paths?.key === "sales" || Boolean(s.data);
}

export interface Training {
  available: boolean;
  days: TrainingItem[];
  steps: TrainingItem[];
  points: TrainingItem[];
  videoUrl: string | null;
  me: MySales | null;
  done: Record<string, { at: string; note: string | null }>;
  learned: Record<string, { streak: number; best: number }>;
  runs: PracticeRun[];
  clients: PracticeClient[];
  script: ScriptRow[];
}

export async function loadTraining(supabase: Db, userId: string, isCeo: boolean): Promise<Training> {
  const [items, set, me, done, learned, runs, clients, script] = await Promise.all([
    supabase.from("training_items").select(ITEM_COLUMNS).eq("active", true).order("position"),
    supabase.from("system_settings").select("*").maybeSingle(),
    supabase.from("sales_people").select("step, started_on, passed_at, focus, tries_from").eq("person_id", userId).maybeSingle(),
    supabase.from("training_progress").select("item_id, done_at, note").eq("person_id", userId),
    supabase.from("script_learned").select("script_id, streak, best").eq("person_id", userId),
    supabase.from("practice_runs").select(RUN_COLUMNS).eq("person_id", userId).order("started_at", { ascending: false }).limit(20),
    isCeo ? supabase.from("practice_clients").select("id, name, who, hard, brief, opener").eq("active", true).order("position") : supabase.rpc("practice_list"),
    loadScript(supabase),
  ]);
  const all = (items.data ?? []) as TrainingItem[];
  return {
    available: !items.error,
    days: all.filter((i) => i.kind === "day"),
    steps: all.filter((i) => i.kind === "step"),
    points: all.filter((i) => i.kind === "point"),
    videoUrl: set.data?.training_video_url ?? null,
    me: me.data ?? null,
    done: Object.fromEntries(((done.data ?? []) as Db[]).map((d) => [d.item_id, { at: d.done_at, note: d.note }])),
    learned: Object.fromEntries(((learned.data ?? []) as Db[]).map((d) => [d.script_id, { streak: d.streak, best: d.best }])),
    runs: (runs.data ?? []) as PracticeRun[],
    clients: (clients.data ?? []) as PracticeClient[],
    // The kick-off is for clients, so it isn't part of learning to sell.
    script: script.rows.filter((r) => r.call !== "kickoff"),
  };
}

export async function loadBoard(supabase: Db, days: number): Promise<BoardRow[]> {
  const { data } = await supabase.rpc("sales_scoreboard", { p_days: days });
  return (data ?? []) as BoardRow[];
}

/** Real calls with a score: the CEO checks each one before it counts. */
export async function loadScored(supabase: Db): Promise<ToCheck[]> {
  const { data } = await supabase
    .from("call_reviews")
    .select("call_id, client_id, person_id, points, score, good, improve, checked_at, clients(name), profiles!call_reviews_person_id_fkey(full_name), fathom_calls(meeting_url, started_at, received_at)")
    .not("points", "is", null)
    .order("created_at", { ascending: false })
    .limit(40);
  return ((data ?? []) as Db[]).map((r) => ({
    callId: r.call_id,
    clientId: r.client_id,
    client: r.clients?.name ?? "A client",
    personId: r.person_id,
    person: r.profiles?.full_name?.trim() || "Someone",
    at: r.fathom_calls?.started_at ?? r.fathom_calls?.received_at ?? "",
    url: r.fathom_calls?.meeting_url ?? null,
    score: r.score,
    points: r.points,
    good: r.good,
    fix: r.improve,
    checked: Boolean(r.checked_at),
  }));
}

export interface HuddleData {
  part: { id: string; title: string } | null;
  worry: string | null;
  people: string[];
  since: string;
  numbers: { label: string; n: number }[];
  today: { id: string; at: string; title: string; client: string; clientId: string; kind: "discovery" | "meeting" }[];
}

const DAY = 86400000;
const londonDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
/** Midnight in London, in UTC, whatever the clocks are doing. */
function londonMidnight(day: string): number {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const h = Number(new Date(utc).toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }));
  return utc - (h === 24 ? 0 : h) * 3600000;
}

export async function loadHuddle(supabase: Db, script: ScriptRow[], now: number): Promise<HuddleData> {
  const { data: hours } = await supabase.from("system_settings").select("days").maybeSingle();
  const working: number[] = hours?.days?.length ? hours.days : [1, 2, 3, 4, 5];
  const iso = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7;
  const today = londonDay(now);
  let last = londonDay(Date.parse(`${today}T12:00:00Z`) - DAY);
  for (let i = 0; i < 7 && !working.includes(iso(last)); i++) last = londonDay(Date.parse(`${last}T12:00:00Z`) - DAY);
  const [from, to] = [londonMidnight(last), londonMidnight(today)];
  const [h, ev] = await Promise.all([
    supabase.rpc("sales_huddle", { p_from: new Date(from).toISOString(), p_to: new Date(Math.min(to, from + 4 * DAY)).toISOString() }),
    supabase
      .from("schedule_events")
      .select("id, title, starts_at, client_id, clients!inner(name, stage), event_categories!inner(name)")
      .gte("starts_at", new Date(to).toISOString())
      .lt("starts_at", new Date(londonMidnight(londonDay(Date.parse(`${today}T12:00:00Z`) + DAY))).toISOString())
      .in("event_categories.name", ["Call", "Meeting"])
      .in("clients.stage", ["lead", "proposal"])
      .order("starts_at"),
  ]);
  // One part each working day, round and round, the same for everyone.
  const n = Math.floor(Date.parse(`${today}T12:00:00Z`) / DAY);
  const nth = Math.floor((n + 3) / 7) * working.length + working.filter((d) => d <= iso(today)).length;
  const parts = script.filter((s) => !s.part_id && (s.call === "discovery" || s.call === "meeting") && (s.say || script.some((q) => q.part_id === s.id)));
  parts.sort((a, b) => a.call.localeCompare(b.call) || a.position - b.position);
  const worries = script.filter((s) => s.call === "worry" && s.say);
  const d = h.data ?? {};
  const people = (d.people ?? []) as string[];
  const turn = people.length ? nth % people.length : 0;
  return {
    part: parts.length ? { id: parts[nth % parts.length].id, title: parts[nth % parts.length].title } : null,
    worry: worries.length ? worries[nth % worries.length].title : null,
    people: [...people.slice(turn), ...people.slice(0, turn)],
    since: last,
    numbers: [
      { label: "New leads", n: d.new_leads ?? 0 },
      { label: "Messages sent", n: d.messages ?? 0 },
      { label: "Calls booked", n: d.booked ?? 0 },
      { label: "Calls done", n: d.calls ?? 0 },
      { label: "Proposals sent", n: d.proposals ?? 0 },
    ],
    today: ((ev.data ?? []) as Db[]).map((e) => ({ id: e.id, at: e.starts_at, title: e.title, client: e.clients.name, clientId: e.client_id, kind: e.event_categories.name === "Meeting" ? "meeting" : "discovery" })),
  };
}
