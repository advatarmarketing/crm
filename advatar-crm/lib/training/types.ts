/** Shared shapes for sales training (0091). Safe for the browser. */

export interface TrainingItem {
  id: string;
  key: string | null;
  kind: "day" | "step" | "point";
  position: number;
  title: string;
  watch: string | null;
  learn: string | null;
  practise: string | null;
  done_when: string | null;
  video_at: number | null;
  links: { t: string; u: string }[];
  parts: string[];
  needs_note: boolean;
  test: PracticeKind | null;
  passes: number;
}
export type PracticeKind = "discovery" | "full";
export const PRACTICE_NAME: Record<PracticeKind, string> = { discovery: "Discovery call", full: "Full call" };

export interface PracticeClient {
  id: string;
  name: string;
  who: string;
  hard: boolean;
  /** CEO only. */
  brief?: string;
  opener?: string;
}

/** One of the 10 points on one call. */
export interface Point {
  t: string;
  got: boolean;
  why: string;
  quote: string | null;
}
export interface Score {
  points: Point[];
  score: number;
  good: string | null;
  good_quote: string | null;
  fix: string | null;
  fix_quote: string | null;
}

export interface TalkLine {
  us: boolean;
  t: string;
}
export interface PracticeRun {
  id: string;
  person_id: string;
  client_name: string;
  kind: PracticeKind;
  test_item: string | null;
  lines: TalkLine[];
  started_at: string;
  finished_at: string | null;
  points: Point[] | null;
  score: number | null;
  good: string | null;
  good_quote: string | null;
  fix: string | null;
  fix_quote: string | null;
}

export const PASS = 8;
export const KNOWN = 5;
export const TRIES = 3;
export const STEP_NAME = (n: number | null, steps: TrainingItem[]) => (n ? `Step ${n}: ${steps.find((s) => s.position === n)?.title ?? ""}` : "In training: no real leads yet");

/** "12:30" for 750 seconds. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function seconds(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}
/** The training video, opened at the right moment. */
export function videoAt(url: string, at: number | null): string {
  if (at === null) return url;
  try {
    const u = new URL(url);
    u.searchParams.set("t", `${at}s`);
    return u.toString();
  } catch {
    return url;
  }
}

/** Script lines with names left as gaps, for learning by heart. */
export const spoken = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => `[${k.replace(/_/g, " ")}]`);

/** "Money: “It's a lot.”" is a worry of the kind money. */
export function worryOf(title: string): { kind: string; words: string } | null {
  const m = title.match(/^([^:]{2,40}):\s*["“]?(.+?)["”]?$/);
  return m ? { kind: m[1].trim().toLowerCase(), words: m[2] } : null;
}

export interface BoardRow {
  id: string;
  name: string;
  step: number | null;
  started_on: string | null;
  passed_at: string | null;
  focus: string | null;
  days_done: number;
  stuck: string | null;
  leads: number;
  reached: number;
  booked: number;
  due: number;
  turned_up: number;
  came_of_due: number;
  good: number;
  proposals: number;
  closed: number;
  old_enough: number;
  stayed: number;
  reply_minutes: number | null;
  talks: number;
  practice: { n: number; best: number | null; last: number | null };
  calls: { n: number; avg: number | null; n14: number; avg14: number | null };
}

export const howLong = (mins: number | null) => (mins === null ? "No replies yet" : mins < 1 ? "Under a minute" : mins < 90 ? `${mins} min` : mins < 2880 ? `${Math.round(mins / 60)} hours` : `${Math.round(mins / 1440)} days`);
