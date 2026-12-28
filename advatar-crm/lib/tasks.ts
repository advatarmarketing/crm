// Structural, for the same reason as lib/profile-fields.ts — see the
// note there.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type QueryableClient = { from: (table: string) => any };

export type TaskPriority = "urgent" | "high" | "normal" | "low";

/**
 * The four levels, in the order the list reads in.
 *
 * `normal` carries no pill. A to-do list where every row wears a
 * coloured label tells you nothing — the same reasoning that keeps
 * only overdue rows tinted in TodoPanel. `low` does carry one, quietly,
 * so that deliberately parking something is visible rather than
 * silent; otherwise "low" and "never got round to setting it" would
 * look identical.
 */
export const TASK_PRIORITIES: {
  id: TaskPriority;
  label: string;
  /** The .pill class that paints it, or null for no pill at all. */
  pill: string | null;
}[] = [
  { id: "urgent", label: "Urgent", pill: "pill pill-danger" },
  { id: "high", label: "High", pill: "pill pill-warn" },
  { id: "normal", label: "Normal", pill: null },
  { id: "low", label: "Low", pill: "pill" },
];

const RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export function priorityRank(p: TaskPriority | null | undefined): number {
  return RANK[p ?? "normal"] ?? RANK.normal;
}

export function priorityLabel(p: TaskPriority | null | undefined): string {
  return TASK_PRIORITIES.find((x) => x.id === (p ?? "normal"))?.label ?? "Normal";
}

export function isTaskPriority(v: unknown): v is TaskPriority {
  return v === "urgent" || v === "high" || v === "normal" || v === "low";
}

/**
 * Fills in each to-do's priority without letting a missing column take
 * the page down.
 *
 * Deliberately a SECOND query rather than another name in the page's
 * `.select(...)`. PostgREST rejects the whole query when one column
 * does not exist, so adding "priority" to the main select would empty
 * the to-do list on every page of the app on any database where 0037
 * has not been run yet — and this app adds columns through migrations
 * run by hand, so "the code is deployed, the database isn't" is the
 * normal state of things here rather than a rare one. See
 * lib/profile-fields.ts, which exists because exactly that took the
 * Calendar tab down once.
 *
 * So a failure here is a shrug: every to-do reads as `normal`,
 * `priorityAvailable` comes back false, and the priority control hides
 * itself until the migration is run.
 */
export async function withTaskPriorities<T extends { id: string }>(
  supabase: QueryableClient,
  entries: T[]
): Promise<{ tasks: (T & { priority: TaskPriority })[]; priorityAvailable: boolean }> {
  // No to-dos to fill in, but someone may add one and then open it, so
  // ask the cheapest question that still answers whether the column is
  // there.
  if (entries.length === 0) {
    const { error } = await supabase.from("tasks").select("priority").limit(1);
    return { tasks: [], priorityAvailable: !error };
  }

  const { data, error } = await supabase
    .from("tasks")
    .select("id, priority")
    .in(
      "id",
      entries.map((e) => e.id)
    );

  if (error) {
    return {
      tasks: entries.map((e) => ({ ...e, priority: "normal" as TaskPriority })),
      priorityAvailable: false,
    };
  }

  const byId = new Map<string, TaskPriority>();
  for (const row of (data ?? []) as { id: string; priority: unknown }[]) {
    if (row.id && isTaskPriority(row.priority)) byId.set(row.id, row.priority);
  }

  return {
    tasks: entries.map((e) => ({ ...e, priority: byId.get(e.id) ?? ("normal" as TaskPriority) })),
    priorityAvailable: true,
  };
}

/**
 * 0074: each to-do's link (what it's about, e.g. the Replier message a
 * "Decide on" to-do is for) and whether the signed-in person has pinned
 * it to their dashboard. Read on their own so that, before 0074, the
 * to-dos still load (with no links and no pin button).
 */
export async function withTaskExtras<T extends { id: string }>(
  supabase: QueryableClient,
  entries: T[]
): Promise<{ tasks: (T & { link: string | null; pinned: boolean })[]; pinsAvailable: boolean }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const ids = entries.map((e) => e.id);
  const [links, pins] = await Promise.all([
    ids.length ? db.from("tasks").select("id, link").in("id", ids) : Promise.resolve({ data: [], error: null }),
    db.from("task_pins").select("task_id"),
  ]);
  const linkById = new Map<string, string>();
  if (!links.error) for (const r of (links.data ?? []) as { id: string; link: string | null }[]) if (r.link && r.link.startsWith("/app/")) linkById.set(r.id, r.link);
  const pinned = new Set<string>(pins.error ? [] : ((pins.data ?? []) as { task_id: string }[]).map((p) => p.task_id));
  return {
    tasks: entries.map((e) => ({ ...e, link: linkById.get(e.id) ?? null, pinned: pinned.has(e.id) })),
    pinsAvailable: !pins.error,
  };
}

/**
 * 0086: each to-do's place in its person's list (1 = top; null = not
 * placed yet). Asked separately, like priority, so the lists still load
 * before that migration has been run (orderAvailable is then false and
 * no drag handles are shown).
 */
export async function withTaskPositions<T extends { id: string }>(
  supabase: QueryableClient,
  entries: T[]
): Promise<{ tasks: (T & { position: number | null })[]; orderAvailable: boolean }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const ids = entries.map((e) => e.id);
  const { data, error } = ids.length ? await db.from("tasks").select("id, position").in("id", ids) : await db.from("tasks").select("position").limit(1);
  if (error) return { tasks: entries.map((e) => ({ ...e, position: null })), orderAvailable: false };
  const byId = new Map<string, number>();
  for (const r of (data ?? []) as { id?: string; position: number | null }[]) if (r.id && typeof r.position === "number") byId.set(r.id, r.position);
  return { tasks: entries.map((e) => ({ ...e, position: byId.get(e.id) ?? null })), orderAvailable: true };
}

/**
 * The order a person's list reads in: to-dos not placed yet first (most
 * urgent, then in the order given, i.e. by due date), then the ones
 * they've dragged into place, top to bottom. Pure.
 */
export function inListOrder<T extends { priority?: TaskPriority | null; position?: number | null }>(list: T[]): T[] {
  return list
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const pa = a.t.position ?? null;
      const pb = b.t.position ?? null;
      if (pa === null && pb !== null) return -1;
      if (pa !== null && pb === null) return 1;
      if (pa !== null && pb !== null && pa !== pb) return pa - pb;
      return priorityRank(a.t.priority) - priorityRank(b.t.priority) || a.i - b.i;
    })
    .map((x) => x.t);
}

/**
 * Everything the three functions above add, asked for at the same time
 * instead of one after another. Same answers, a third of the wait.
 */
export async function withTaskEverything<T extends { id: string }>(supabase: QueryableClient, entries: T[]) {
  const [a, b, c] = await Promise.all([withTaskPriorities(supabase, entries), withTaskExtras(supabase, entries), withTaskPositions(supabase, entries)]);
  return {
    tasks: entries.map((e, i) => ({ ...e, priority: a.tasks[i].priority, link: b.tasks[i].link, pinned: b.tasks[i].pinned, position: c.tasks[i].position })),
    priorityAvailable: a.priorityAvailable,
    pinsAvailable: b.pinsAvailable,
    orderAvailable: c.orderAvailable,
  };
}
