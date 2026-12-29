/**
 * Your Journey (0055): paths, levels, where each person is, and what
 * they've ticked. The minimum-level marker is in journey_private, which
 * only the CEO can read; for everyone else that query simply comes back
 * empty, so nothing here can leak it.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type QueryableClient = { from: (table: string) => any };

import { loadChoices } from "@/lib/guide/choices";

export interface JourneyStep {
  id: string;
  text: string;
}

export interface JourneyLevel {
  id: string;
  path_id: string;
  key: string;
  position: number;
  title: string;
  summary: string | null;
  can_do: string[];
  clients_min: number | null;
  clients_max: number | null;
  clients_note: string | null;
  earn_min: number | null;
  earn_max: number | null;
  paid: boolean;
  vision: boolean;
  steps: JourneyStep[];
  /** 0094: the videographer guide. Missing before it's run, empty for a level without one. */
  goal?: string | null;
  learn?: JourneyStep[];
  practise?: JourneyStep[];
  with_clients?: JourneyStep[];
  watch?: { youtube_id: string; title: string; channel?: string | null }[];
  load_text?: string | null;
  load_max?: number | null;
  backlog?: string | null;
}

export interface JourneyPath {
  id: string;
  key: string;
  name: string;
  description: string | null;
  clients_word: string;
  position: number;
  levels: JourneyLevel[];
}

export interface JourneyTick {
  level_id: string;
  step_id: string;
  status: "pending" | "confirmed";
  evidence?: string | null;
}

export interface JourneyVideo {
  id: string;
  kind: "started" | "now" | "next";
  url: string | null;
  title: string;
  note: string | null;
  level_id: string | null;
  added_at: string;
}

export interface JourneyData {
  available: boolean;
  person: { id: string; name: string };
  path: JourneyPath | null;
  levelId: string | null;
  startedOn: string | null;
  reached: Record<string, string>;
  ticks: JourneyTick[];
  videos: JourneyVideo[];
  /** 0094: Learn and Practise ticks ("l:<id>", "p:<id>") for the level they're on. */
  learned: Record<string, string[]>;
  /** Sales training they've finished, for "everything ticked off". */
  training: { id: string; title: string }[];
  /** YouTube videos that stopped working. */
  dead: string[];
}

export { VIDEO_KINDS, clientsText, earnText } from "@/lib/journey-format";

export async function loadPaths(supabase: QueryableClient): Promise<{ available: boolean; paths: JourneyPath[] }> {
  const [p, l] = await Promise.all([
    supabase.from("journey_paths").select("*").order("position"),
    supabase.from("journey_levels").select("*").order("position"),
  ]);
  if (p.error) return { available: false, paths: [] };
  const levels = (l.data ?? []) as JourneyLevel[];
  return {
    available: true,
    paths: ((p.data ?? []) as Omit<JourneyPath, "levels">[]).map((path) => ({ ...path, levels: levels.filter((x) => x.path_id === path.id) })),
  };
}

/** The CEO's markers, by path. Empty for anyone else (RLS). */
export async function loadMinimums(supabase: QueryableClient): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("journey_private").select("path_id, minimum_level_id");
  return new Map(error ? [] : ((data ?? []) as { path_id: string; minimum_level_id: string | null }[]).filter((r) => r.minimum_level_id).map((r) => [r.path_id, r.minimum_level_id!]));
}

export async function loadJourney(supabase: QueryableClient, profileId: string, name: string): Promise<JourneyData> {
  const empty: JourneyData = { available: false, person: { id: profileId, name }, path: null, levelId: null, startedOn: null, reached: {}, ticks: [], videos: [], learned: {}, training: [], dead: [] };
  const { available, paths } = await loadPaths(supabase);
  if (!available) return empty;
  const [m, r, t, v, learn, gone, choices, trained] = await Promise.all([
    supabase.from("journey_members").select("path_id, level_id, started_on").eq("profile_id", profileId).maybeSingle(),
    supabase.from("journey_reached").select("level_id, reached_on").eq("profile_id", profileId),
    supabase.from("journey_ticks").select("*").eq("profile_id", profileId),
    supabase.from("journey_videos").select("id, kind, url, title, note, level_id, added_at").eq("profile_id", profileId).order("added_at"),
    supabase.from("journey_learning").select("level_id, item_id").eq("profile_id", profileId),
    supabase.from("guide_dead").select("youtube_id"),
    loadChoices(supabase),
    supabase.from("training_progress").select("item_id, training_items(title, position)").eq("person_id", profileId),
  ]);
  const member = m.data as { path_id: string; level_id: string | null; started_on: string } | null;
  const found = member ? paths.find((p) => p.id === member.path_id) ?? null : null;
  // 0102: only the videos somebody pressed Keep on.
  const path = found && { ...found, levels: found.levels.map((l) => (l.watch?.length ? { ...l, watch: l.watch.filter((w) => choices.by.get(w.youtube_id) === "keep") } : l)) };
  return {
    available: true,
    person: { id: profileId, name },
    path,
    levelId: member?.level_id ?? null,
    startedOn: member?.started_on ?? null,
    reached: Object.fromEntries(((r.data ?? []) as { level_id: string; reached_on: string }[]).map((x) => [x.level_id, x.reached_on])),
    ticks: (t.data ?? []) as JourneyTick[],
    videos: (v.data ?? []) as JourneyVideo[],
    learned: ((learn.data ?? []) as { level_id: string; item_id: string }[]).reduce<Record<string, string[]>>((m2, x) => ({ ...m2, [x.level_id]: [...(m2[x.level_id] ?? []), x.item_id] }), {}),
    training: ((trained.data ?? []) as { item_id: string; training_items: { title: string; position: number } | null }[])
      .filter((x) => x.training_items)
      .sort((a, b) => a.training_items!.position - b.training_items!.position)
      .map((x) => ({ id: x.item_id, title: x.training_items!.title })),
    dead: ((gone.data ?? []) as { youtube_id: string }[]).map((x) => x.youtube_id),
  };
}

export interface TeamJourneyRow {
  id: string;
  name: string;
  role: string;
  pathId: string | null;
  levelId: string | null;
  waiting: number;
  /** Every proof at their level is signed off. */
  ready: boolean;
}

/** Everyone on the team and where they are. Management only (RLS). */
export async function loadTeamJourneys(supabase: QueryableClient): Promise<TeamJourneyRow[]> {
  const [people, members, ticks, levels] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role").in("role", ["operations_manager", "staff", "videographer"]).order("full_name"),
    supabase.from("journey_members").select("profile_id, path_id, level_id"),
    supabase.from("journey_ticks").select("profile_id, level_id, step_id, status"),
    supabase.from("journey_levels").select("id, steps"),
  ]);
  const byId = new Map(((members.data ?? []) as { profile_id: string; path_id: string; level_id: string | null }[]).map((x) => [x.profile_id, x]));
  const waiting = new Map<string, number>();
  const all = (ticks.data ?? []) as { profile_id: string; level_id: string; step_id: string; status: string }[];
  const stepsOf = new Map(((levels.data ?? []) as { id: string; steps: JourneyStep[] }[]).map((l) => [l.id, l.steps]));
  const signed = new Set(all.filter((t) => t.status === "confirmed").map((t) => `${t.profile_id}:${t.level_id}:${t.step_id}`));
  const ready = (id: string) => {
    const l = byId.get(id)?.level_id;
    const steps = l ? stepsOf.get(l) ?? [] : [];
    return steps.length > 0 && steps.every((s) => signed.has(`${id}:${l}:${s.id}`));
  };
  for (const t of all.filter((x) => x.status === "pending")) waiting.set(t.profile_id, (waiting.get(t.profile_id) ?? 0) + 1);
  return ((people.data ?? []) as { id: string; full_name: string | null; role: string }[]).map((p) => ({
    id: p.id,
    name: p.full_name?.trim() || "Name not set",
    role: p.role,
    pathId: byId.get(p.id)?.path_id ?? null,
    levelId: byId.get(p.id)?.level_id ?? null,
    waiting: waiting.get(p.id) ?? 0,
    ready: ready(p.id),
  }));
}
