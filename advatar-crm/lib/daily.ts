/**
 * Daily tasks (0073): each person's own daily habits, ticked off day by
 * day, and the totals they add up to ("92 pages of Qur'an read").
 *
 * Private to their owner (owner-only RLS on every table), so everything
 * here reads with the signed-in person's own session.
 *
 * Days are the person's own calendar days, worked out in their browser
 * (YYYY-MM-DD), never the server's: a tick at 11pm in London belongs to
 * that day, whatever time it is on the server.
 */

export interface DailyGroup {
  id: string;
  name: string;
  active: boolean;
  pinned: boolean;
  created_at: string;
  retired_at: string | null;
}

export interface DailyTask {
  id: string;
  group_id: string;
  text: string;
  amount: number | null;
  unit: string | null;
  position: number;
  created_at: string;
  removed_at: string | null;
}

export interface DailyCheck {
  task_id: string;
  day: string;
  amount: number | null;
}

export interface DailyState {
  /** False until 0073 has been run. */
  ready: boolean;
  groups: DailyGroup[];
  tasks: DailyTask[];
  checks: DailyCheck[];
}

/** The date as YYYY-MM-DD in the local time zone of wherever this runs. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** YYYY-MM-DD plus n days (no time zones involved: calendar arithmetic). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** "2 pages" from "Read 2 pages of Qur'an": a suggestion for what a tick counts for. */
export function guessAmount(text: string): { amount: number; unit: string } | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z'-]*)(?:\s+([A-Za-z][A-Za-z'-]*))?/);
  if (!m || m.index === undefined) return null;
  // A time or a date isn't an amount: "Post at 9 am", "Pay by 5 pm", "Call on 3 June".
  const before = text.slice(0, m.index).trim().split(/\s+/).pop() ?? "";
  if (/^(at|by|before|after|until|till|on|from|to|around|about)$/i.test(before)) return null;
  if (/^(am|pm|o'clock|oclock|hrs?|th|st|nd|rd|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)$/i.test(m[2])) return null;
  const amount = Number(m[1]);
  if (!(amount > 0)) return null;
  // "10 sales calls" -> "sales calls"; "2 pages of Qur'an" -> "pages".
  const stop = /^(of|a|an|the|per|in|for|to|with|on|at|from|each|every|before|after|and|or|by)$/i;
  const words = [m[2], m[3]].filter((w): w is string => Boolean(w));
  const keep: string[] = [];
  for (const w of words) {
    if (stop.test(w)) break;
    keep.push(w.toLowerCase());
  }
  return keep.length ? { amount, unit: keep.join(" ") } : null;
}

/** "92 pages", "1 page", "14 days" (a task with no amount counts days). */
export function amountText(total: number, unit: string | null, days?: number): string {
  if (!unit) {
    const n = days ?? total;
    return `${n} ${n === 1 ? "day" : "days"}`;
  }
  const n = Math.round(total * 100) / 100;
  const u = n === 1 ? singular(unit) : unit;
  return `${n.toLocaleString("en-GB")} ${u}`;
}

function singular(unit: string): string {
  if (/ies$/i.test(unit)) return unit.replace(/ies$/i, "y");
  if (/(ss|us)$/i.test(unit)) return unit;
  return unit.replace(/s$/i, "");
}

export interface TaskStats {
  task: DailyTask;
  /** Days ticked in the range. */
  days: number;
  /** Sum of what each tick counted for (amount), or days when the task has no amount. */
  total: number;
  /** Days in the range the task existed for (from when it was added, to today or when removed). */
  possible: number;
  /** Ticked days in a row, up to today (or yesterday, while today isn't ticked yet). */
  streak: number;
  best: number;
  /** Ticked days in the range, for the little calendar strip. */
  ticked: Set<string>;
}

/**
 * Totals for each task between two days (inclusive). `today` caps the
 * range, so "this month" means up to today, not the end of the month.
 */
export function taskStats(tasks: DailyTask[], checks: DailyCheck[], from: string, to: string, today: string): TaskStats[] {
  const end = to < today ? to : today;
  const byTask = new Map<string, DailyCheck[]>();
  for (const c of checks) {
    const list = byTask.get(c.task_id);
    if (list) list.push(c);
    else byTask.set(c.task_id, [c]);
  }
  return tasks.map((task) => {
    const all = (byTask.get(task.id) ?? []).slice().sort((a, b) => a.day.localeCompare(b.day));
    const inRange = all.filter((c) => c.day >= from && c.day <= end);
    const total = inRange.reduce((a, c) => a + (task.unit ? Number(c.amount ?? task.amount ?? 1) : 1), 0);
    const added = task.created_at.slice(0, 10);
    const stop = task.removed_at ? minDay(task.removed_at.slice(0, 10), end) : end;
    const start = added > from ? added : from;
    const possible = stop >= start ? daysBetween(start, stop) + 1 : 0;
    const set = new Set(all.map((c) => c.day));
    // Streak: counts back from today; an unticked today doesn't break it yet.
    let streak = 0;
    let d = set.has(today) ? today : addDays(today, -1);
    while (set.has(d)) {
      streak++;
      d = addDays(d, -1);
    }
    let best = 0;
    let run = 0;
    let prev: string | null = null;
    for (const c of all) {
      run = prev && addDays(prev, 1) === c.day ? run + 1 : 1;
      if (run > best) best = run;
      prev = c.day;
    }
    return { task, days: inRange.length, total, possible: Math.max(possible, inRange.length), streak, best, ticked: new Set(inRange.map((c) => c.day)) };
  });
}

function minDay(a: string, b: string) {
  return a < b ? a : b;
}

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** First and last day of the month that `day` is in. */
export function monthRange(day: string): { from: string; to: string } {
  const [y, m] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/**
 * Everything for the signed-in person: their groups, every task (the
 * removed ones too, for the totals) and every tick. Ticks are read in
 * pages, since years of them pass the API's 1,000-row limit.
 */
export async function loadDaily(supabase: Db, opts: { checksSince?: string; activeOnly?: boolean } = {}): Promise<DailyState> {
  let gq = supabase.from("daily_groups").select("id, name, active, pinned, created_at, retired_at").order("created_at", { ascending: false });
  if (opts.activeOnly) gq = gq.eq("active", true);
  const { data: groups, error } = await gq;
  if (error) return { ready: false, groups: [], tasks: [], checks: [] };
  const groupIds = ((groups ?? []) as DailyGroup[]).map((g) => g.id);
  if (!groupIds.length) return { ready: true, groups: [], tasks: [], checks: [] };
  const { data: tasks } = await supabase
    .from("daily_tasks")
    .select("id, group_id, text, amount, unit, position, created_at, removed_at")
    .in("group_id", groupIds)
    .order("position")
    .order("created_at");
  const taskRows = ((tasks ?? []) as DailyTask[]).map((t) => ({ ...t, amount: t.amount == null ? null : Number(t.amount) }));
  const taskIds = taskRows.map((t) => t.id);
  const checks: DailyCheck[] = [];
  if (taskIds.length) {
    for (let page = 0; page < 50; page++) {
      let q = supabase.from("daily_checks").select("task_id, day, amount").in("task_id", taskIds).order("day").order("task_id");
      if (opts.checksSince) q = q.gte("day", opts.checksSince);
      const { data } = await q.range(page * 1000, page * 1000 + 999);
      const rows = (data ?? []) as DailyCheck[];
      checks.push(...rows.map((c) => ({ ...c, amount: c.amount == null ? null : Number(c.amount) })));
      if (rows.length < 1000) break;
    }
  }
  return { ready: true, groups: (groups ?? []) as DailyGroup[], tasks: taskRows, checks };
}
