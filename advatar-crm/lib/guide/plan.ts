import type { JourneyStep } from "@/lib/journey";
import { basicsSections, items, severalSections, styleValues, watchOf, type GuideFile } from "./file";
import type { Section } from "./types";

/**
 * What loading the guide file would do (0094), worked out before anything is
 * saved. It only fills empty places. Where somebody has written their own, it
 * keeps theirs and shows both.
 */
export interface Change {
  /** Where: a level or a style. */
  where: string;
  what: string;
}
export interface Keep extends Change {
  mine: string;
  file: string;
}
export interface Ask {
  id: string;
  where: string;
  from: string;
  to: string;
  people: string[];
}
type Row = Record<string, unknown>;
export interface Op {
  table: "journey_levels" | "styles" | "style_refs" | "recordings" | "guide_pages" | "guide_private" | "system_checks";
  /** Missing for a new row. */
  match?: Row;
  values: Row;
  /** For a new reference video: which style it belongs to, by key. */
  style?: string;
}
export interface GuidePlan {
  changes: Change[];
  keeps: Keep[];
  asks: Ask[];
  notes: string[];
  ops: Op[];
}

export interface GuideNow {
  levels: { id: string; key: string; title: string; goal: string | null; learn: unknown; practise: unknown; with_clients: unknown; watch: unknown; load_text: string | null; load_max: number | null; backlog: string | null; steps: JourneyStep[] }[];
  signed: { level_id: string; step_id: string; name: string }[];
  styles: ({ id: string; key: string } & Row)[];
  refs: { style_id: string; youtube_id: string }[];
  recordings: { id: string; key: string | null; filename: string | null; style_id: string | null; drive_id: string | null }[];
  pages: { key: string; sections: Section[] }[];
  priv: { drive_folder: string | null; ignore_files: string[] } | null;
  quality: number;
}

const show = (v: unknown): string => {
  if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) ? x.join(" · ") : typeof x === "object" && x ? String((x as Row).text ?? (x as Row).title ?? "") : String(x))).join("\n");
  return v === null || v === undefined ? "" : String(v);
};
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);

export function planGuide(file: GuideFile, now: GuideNow, allow: string[] = []): GuidePlan {
  const p: GuidePlan = { changes: [], keeps: [], asks: [], notes: [], ops: [] };

  /** Fills the empty ones, and notes where ours says something else. */
  const fill = (where: string, have: Row, want: [field: string, label: string, value: unknown][]): Row => {
    const out: Row = {};
    for (const [field, label, value] of want) {
      if (blank(value)) continue;
      if (blank(have[field])) {
        out[field] = value;
        p.changes.push({ where, what: label });
      } else if (show(have[field]) !== show(value)) p.keeps.push({ where, what: label, mine: show(have[field]), file: show(value) });
    }
    return out;
  };

  for (const j of file.journey) {
    const l = now.levels.find((x) => x.key === j.key);
    if (!l) {
      p.notes.push(`There's no level for “${j.name}” on the Videographer path, so it was left out.`);
      continue;
    }
    const out = fill(l.title, l as unknown as Row, [
      ["goal", "The goal", j.goal],
      ["learn", `Learn (${j.learn.length})`, items(j.learn, "l")],
      ["practise", `Practise (${j.practise.length})`, items(j.practise, "p")],
      ["with_clients", `With your clients (${j.with_your_clients.length})`, items(j.with_your_clients, "c")],
      ["watch", `Videos to watch (${j.watch.length})`, watchOf(j.watch)],
      ["load_text", "Load points", j.load],
      ["load_max", "Most points at this level", j.load_max],
      ["backlog", "How far ahead to be", j.backlog],
    ]);
    // Proofs keep their ids, so old sign-offs stay with them.
    let steps = l.steps;
    for (const s of j.proof_to_move_up) {
      const had = steps.find((x) => x.id === s.step_id);
      if (!had) {
        if (s.is_new) {
          steps = [...steps, { id: s.step_id, text: s.text }];
          p.changes.push({ where: l.title, what: `New proof: ${s.text}` });
        } else p.notes.push(`${l.title}: you've taken out “${s.original_text}”, so its new wording was left out.`);
        continue;
      }
      if (had.text === s.text) continue;
      if (had.text !== s.original_text) {
        p.keeps.push({ where: l.title, what: "A proof", mine: had.text, file: s.text });
        continue;
      }
      const people = now.signed.filter((x) => x.level_id === l.id && x.step_id === s.step_id).map((x) => x.name);
      const id = `${l.key}:${s.step_id}`;
      if (people.length) {
        p.asks.push({ id, where: l.title, from: had.text, to: s.text, people });
        if (!allow.includes(id)) continue;
      }
      steps = steps.map((x) => (x.id === s.step_id ? { ...x, text: s.text } : x));
      p.changes.push({ where: l.title, what: `Proof reworded: ${s.text}` });
    }
    if (steps !== l.steps) out.steps = steps;
    if (Object.keys(out).length) p.ops.push({ table: "journey_levels", match: { id: l.id }, values: out });
  }

  file.styles.forEach((f, i) => {
    const v = styleValues(f);
    const had = now.styles.find((x) => x.key === f.id);
    const example = v.example ? { example_url: v.example.url, example_title: v.example.title, example_channel: v.example.channel, stand_in: v.example.stand_in } : {};
    if (!had) {
      const { example: _drop, ...rest } = v;
      void _drop;
      p.ops.push({ table: "styles", values: { key: f.id, position: i, ...rest, ...example, ai_help: ["talking-head", "testimonial"].includes(f.id) } });
      p.changes.push({ where: "Styles", what: `New: ${f.title}` });
    } else {
      const out = fill(String(had.title), had, [
        ["title", "Name", v.title],
        ["used_for", "What it's for", v.used_for],
        ["plan", "Plan", v.plan],
        ["film", "Film", v.film],
        ["edit", "Edit", v.edit],
        ["deliver", "Deliver", v.deliver],
        ["guidelines", "Guidelines", v.guidelines],
        ["query", "Weekly search", v.query],
      ]);
      if (v.example && blank(had.example_url)) {
        Object.assign(out, example);
        p.changes.push({ where: String(had.title), what: "Example video" });
      } else if (v.example && had.example_url !== v.example.url) p.keeps.push({ where: String(had.title), what: "Example video", mine: String(had.example_url), file: v.example.url });
      if (Object.keys(out).length) p.ops.push({ table: "styles", match: { id: had.id }, values: out });
    }
    let added = 0;
    f.reference_videos.forEach((r, n) => {
      if (had && now.refs.some((x) => x.style_id === had.id && x.youtube_id === r.youtube_id)) return;
      added++;
      p.ops.push({ table: "style_refs", style: f.id, values: { youtube_id: r.youtube_id, title: r.title, channel: r.channel || null, position: n, status: "approved", source: "file" } });
    });
    if (added) p.changes.push({ where: f.title, what: `${added} reference video${added === 1 ? "" : "s"}` });
  });

  file.recordings.videos.forEach((r, i) => {
    const had = now.recordings.find((x) => x.key === r.id || (r.filename && x.filename?.toLowerCase() === r.filename.toLowerCase()));
    const style = file.styles.find((s) => s.title === r.style)?.id;
    if (!had) {
      p.ops.push({ table: "recordings", ...(style ? { style } : {}), values: { key: r.id, title: r.title, filename: r.filename || null, drive_id: r.drive_id || null, length: r.length || null, stops_early: r.stops_early, note: r.note || null, chapters: r.chapters, position: i } });
      p.changes.push({ where: "Our recordings", what: `${r.title}${r.drive_id ? "" : " (waiting for the video)"}${style ? "" : " (you choose the style)"}` });
    } else if (!had.drive_id && r.drive_id) {
      p.ops.push({ table: "recordings", match: { id: had.id }, values: { drive_id: r.drive_id } });
      p.changes.push({ where: "Our recordings", what: `Link for ${r.title}` });
    }
  });

  for (const [key, label, sections] of [
    ["basics", "Craft basics", basicsSections(file.craft_basics)],
    ["several", "Running several clients", severalSections(file.multi_client_system)],
  ] as const) {
    const had = now.pages.find((x) => x.key === key);
    if (!had || !had.sections.length) {
      p.ops.push({ table: "guide_pages", ...(had ? { match: { key } } : {}), values: { key, sections } });
      p.changes.push({ where: label, what: `${sections.length} sections` });
    } else
      for (const s of sections) {
        const mine = had.sections.find((x) => x.id === s.id);
        if (!mine) p.notes.push(`${label}: you've taken out “${s.title}”, so it was left out.`);
        else if (show(mine.items) !== show(s.items)) p.keeps.push({ where: label, what: s.title, mine: show(mine.items), file: show(s.items) });
      }
  }

  if (now.quality === 0) {
    file.quality_check.forEach((text, i) => p.ops.push({ table: "system_checks", values: { key: `q-${i + 1}`, list: "quality", position: i + 1, text } }));
    p.changes.push({ where: "Quality check", what: `${file.quality_check.length} points. From then on a videographer ticks them before sending a video` });
  }

  const folder = file.recordings.drive_folder.trim();
  const ignore = file.recordings.ignore_files.filter((f) => !now.priv?.ignore_files.includes(f));
  const priv: Row = {};
  if (folder && !now.priv?.drive_folder) priv.drive_folder = folder;
  if (ignore.length) priv.ignore_files = [...(now.priv?.ignore_files ?? []), ...ignore];
  if (Object.keys(priv).length) {
    p.ops.push({ table: "guide_private", match: { id: true }, values: priv });
    p.changes.push({ where: "Our recordings", what: [priv.drive_folder ? "Your Drive folder" : null, ignore.length ? `${ignore.length} files to leave out` : null].filter(Boolean).join(", ") });
  }
  return p;
}
