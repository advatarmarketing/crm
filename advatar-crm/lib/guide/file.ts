import { z } from "zod";
import type { Item, Section, Style, WatchVideo } from "./types";

/**
 * The guide file the CEO uploads (0094). It's private: it links to our own
 * recordings, so it's read in memory and never saved in this repository.
 */
const line = z.string().trim().min(1).max(600);
const video = z.object({ youtube_id: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/), title: z.string().trim().min(1).max(300), channel: z.string().trim().max(200).default("") });
const cells = z.array(z.string().max(600)).min(1).max(8);

export const GuideFile = z.object({
  version: z.string(),
  journey: z
    .array(
      z.object({
        key: z.string().min(1),
        name: z.string(),
        load: z.string().default(""),
        load_max: z.number().int().min(0).max(100).nullable().default(null),
        backlog: z.string().default(""),
        goal: z.string().default(""),
        learn: z.array(line).default([]),
        practise: z.array(line).default([]),
        with_your_clients: z.array(line).default([]),
        proof_to_move_up: z.array(z.object({ step_id: z.string().min(1).max(80), text: line, original_text: z.string().nullable(), is_new: z.boolean() })).default([]),
        watch: z.array(video).default([]),
      })
    )
    .min(1),
  craft_basics: z.array(z.object({ title: line, type: z.enum(["table", "steps", "bullets"]), items: z.array(z.union([line, cells])).min(1) })),
  quality_check: z.array(line).min(1),
  multi_client_system: z.object({
    load: z.array(cells),
    board: z.array(line),
    backlog: z.array(cells),
    week: z.array(cells),
    monday: z.array(line),
    priority: z.array(line),
    shoots: z.array(line),
    comms: z.array(line),
    update: z.string(),
    handover: z.array(line),
    ready: z.array(line),
    overloaded: z.array(line),
    fix: z.array(line),
  }),
  styles: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{2,60}$/),
        title: line,
        used_for: z.string().default(""),
        example_video: z.object({ youtube_id: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/), title: z.string(), channel: z.string().default(""), kind: z.string() }).nullable(),
        checklist: z.object({ plan: z.array(line), film: z.array(line), edit: z.array(line), deliver: z.array(line) }),
        guidelines: z.array(line),
        reference_videos: z.array(video),
        query: z.string().default(""),
      })
    )
    .min(1),
  recordings: z.object({
    drive_folder: z.string().default(""),
    videos: z.array(
      z.object({
        id: z.string().min(1),
        title: line,
        style: z.string().nullable(),
        filename: z.string().default(""),
        drive_id: z.string().default(""),
        length: z.string().default(""),
        stops_early: z.boolean().default(false),
        note: z.string().default(""),
        chapters: z.array(z.object({ at: z.string(), title: z.string() })).default([]),
      })
    ),
    ignore_files: z.array(z.string()).default([]),
  }),
});
export type GuideFile = z.infer<typeof GuideFile>;

/** The file calls two packages something else. The CRM's names win. */
export const ourPackageNames = (t: string) => t.replace(/\bEssential\b/g, "Essentials").replace(/\bExcellence\b/g, "Accelerator");

/** The same words always get the same id, so loading twice changes nothing. */
export const items = (list: string[], prefix: string): Item[] => list.map((text, i) => ({ id: `${prefix}${i + 1}`, text }));

export function severalSections(m: GuideFile["multi_client_system"]): Section[] {
  const s = (id: string, title: string, type: Section["type"], list: Section["items"]): Section => ({ id, title, type, items: list });
  return [
    s("week", "Your week", "table", m.week),
    s("monday", "The Monday check", "steps", m.monday),
    s("priority", "What comes first", "steps", m.priority),
    s("backlog", "How far ahead each client is", "table", m.backlog),
    s("load", "How much one person can carry", "table", m.load.map((r) => r.map(ourPackageNames))),
    s("shoots", "Shoot days", "bullets", m.shoots.map(ourPackageNames)),
    s("comms", "Talking to clients", "bullets", m.comms),
    s("ready", "Ready for another client", "bullets", m.ready),
    s("overloaded", "Signs you have too much on", "bullets", m.overloaded),
    s("fix", "What to do about it", "steps", m.fix),
    s("board", "Where a video can be", "steps", m.board),
    s("handover", "On a handover card", "bullets", m.handover),
  ];
}

export function basicsSections(b: GuideFile["craft_basics"]): Section[] {
  return b.map((x, i) => ({ id: `b${i + 1}`, title: x.title, type: x.type, items: x.items as Section["items"] }));
}

export function styleValues(s: GuideFile["styles"][number]): Omit<Style, "id" | "key" | "position" | "active" | "ai_help" | "example_url" | "example_title" | "example_channel" | "stand_in"> & { example: { url: string; title: string; channel: string | null; stand_in: boolean } | null } {
  return {
    title: s.title,
    used_for: s.used_for || null,
    example: s.example_video ? { url: `https://www.youtube.com/watch?v=${s.example_video.youtube_id}`, title: s.example_video.title, channel: s.example_video.channel || null, stand_in: s.example_video.kind === "stand-in" } : null,
    plan: items(s.checklist.plan, "p"),
    film: items(s.checklist.film, "f"),
    edit: items(s.checklist.edit, "e"),
    deliver: items(s.checklist.deliver, "d"),
    guidelines: items(s.guidelines, "g"),
    query: s.query || null,
  };
}

export const watchOf = (list: GuideFile["journey"][number]["watch"]): WatchVideo[] => list.map((v) => ({ youtube_id: v.youtube_id, title: v.title, channel: v.channel }));
