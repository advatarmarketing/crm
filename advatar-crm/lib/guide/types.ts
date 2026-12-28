import { videosPerWeek, type PackageSettings } from "@/lib/packages";

/** The videographer guide (0094): styles, craft basics, running several clients. */
export interface Item {
  id: string;
  text: string;
}
export interface WatchVideo {
  youtube_id: string;
  title: string;
  channel: string;
}
export type SectionType = "table" | "steps" | "bullets" | "prompt";
export interface Section {
  id: string;
  title: string;
  type: SectionType;
  /** Rows of cells for a table (the first is the heading), lines for the rest. */
  items: string[] | string[][];
}
export type PageKey = "basics" | "several" | "ai";

export const GROUPS = [
  { id: "plan", label: "Plan" },
  { id: "film", label: "Film" },
  { id: "edit", label: "Edit" },
  { id: "deliver", label: "Deliver" },
] as const;
export type GroupId = (typeof GROUPS)[number]["id"];

export interface Style {
  id: string;
  key: string;
  position: number;
  title: string;
  used_for: string | null;
  example_url: string | null;
  example_title: string | null;
  example_channel: string | null;
  stand_in: boolean;
  plan: Item[];
  film: Item[];
  edit: Item[];
  deliver: Item[];
  guidelines: Item[];
  ai_help: boolean;
  query: string | null;
  active: boolean;
}
export interface StyleRef {
  id: string;
  style_id: string;
  youtube_id: string;
  title: string;
  channel: string | null;
  position: number;
  status: "review" | "approved" | "rejected" | "gone";
  source: "file" | "search" | "us";
}
export interface Recording {
  id: string;
  key: string | null;
  title: string;
  style_id: string | null;
  filename: string | null;
  drive_id: string | null;
  length: string | null;
  stops_early: boolean;
  note: string | null;
  chapters: { at: string; title: string }[];
  hidden: boolean;
}

export const STYLE_COLUMNS = "id, key, position, title, used_for, example_url, example_title, example_channel, stand_in, plan, film, edit, deliver, guidelines, ai_help, query, active";
export const REF_COLUMNS = "id, style_id, youtube_id, title, channel, position, status, source";
export const RECORDING_COLUMNS = "id, key, title, style_id, filename, drive_id, length, stops_early, note, chapters, hidden";

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const driveUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;
export const styleHref = (key: string, videoId?: string | null) => `/app/tools?stage=styles&style=${key}${videoId ? `&video=${videoId}` : ""}`;

/** Every line in a style's checklist, in order. */
export const checklistOf = (s: Pick<Style, GroupId>) => GROUPS.flatMap((g) => (s[g.id] ?? []).map((i) => ({ ...i, group: g.id })));

/** Lines typed one under another, keeping the id of any that didn't change, so ticks stay. */
export function linesToItems(text: string, had: Item[], max = 40): Item[] {
  const pool = [...had];
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*[-•*]\s+/, "").trim())
    .filter(Boolean)
    .slice(0, max)
    .map((t) => {
      const i = pool.findIndex((x) => x.text === t);
      return i >= 0 ? pool.splice(i, 1)[0] : { id: crypto.randomUUID().slice(0, 8), text: t.slice(0, 400) };
    });
}

/** One point is about 8 videos a month: how much of somebody's month a client takes. */
export const pointsFor = (videosAMonth: number) => videosAMonth / 8;
export const videosAMonth = (p: PackageSettings) => (videosPerWeek(p) * 52) / 12;
export const points = (n: number) => String(Math.round(n * 10) / 10);
