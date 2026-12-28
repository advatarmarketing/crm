/** Shapes for happy clients (0095). Safe for the browser. */

export type ScoreKind = "day14" | "day30" | "monthly" | "rescue" | "other";
export const SCORE_KIND: Record<ScoreKind, string> = { day14: "Day 14", day30: "Day 30", monthly: "Monthly meeting", rescue: "After a fix", other: "Another time" };

export interface Score {
  id: string;
  score: number;
  words: string | null;
  kind: ScoreKind;
  asked_on: string;
  added_by: string | null;
  created_at: string;
}

export interface Flag {
  id: string;
  kind: string;
  reason: string;
  raised_at: string;
}

export interface Rescue {
  id: string;
  reason: string;
  started_at: string;
  started_by: string | null;
  their_words: string | null;
  wrong: string | null;
  fix: string | null;
  fix_by: string | null;
  what: string | null;
  doing: string | null;
  need: string | null;
  ceo_call: "refund" | "leaving" | "unhappy" | null;
  score_after: number | null;
  change: string | null;
  finished_at: string | null;
  stopped_why: string | null;
}
export const CEO_CALL = { refund: "They want a refund", leaving: "They might leave", unhappy: "Still unhappy after the fix" } as const;

export interface Action {
  id: string;
  client_id: string;
  kind: "agreed" | "rescue" | "win" | "referral" | "ceo";
  key: string | null;
  rescue_id: string | null;
  call_id: string | null;
  position: number;
  text: string;
  how: string | null;
  owner: "lead" | "videographer" | "ceo";
  message_key: string | null;
  due_at: string | null;
  done_at: string | null;
}

export interface Review {
  asked_at: string | null;
  reminded_at: string | null;
  done_at: string | null;
}
export function reviewWords(r: Review | null, dueOn: string | null, waiting: boolean): string {
  if (r?.done_at) return "They've left a review.";
  if (r?.reminded_at) return "Asked, and reminded once. Leave it there.";
  if (r?.asked_at) return "Asked. One reminder, a week later.";
  if (waiting) return "Waiting for the rescue plan. Then we still ask.";
  return dueOn ? `We ask on ${dueOn}. Everyone gets asked, happy or not.` : "Not asked yet.";
}

export interface StoryRow {
  kind: "renewal" | "case";
  content: StoryContent;
  updated_at: string;
  shared_at: string | null;
  status: "draft" | "asked" | "yes" | "no";
  permit_name: string | null;
  permit_at: string | null;
  permit_words: string | null;
  published_at: string | null;
}

export interface StoryFact {
  label: string;
  value: string;
}
export interface StoryContent {
  title?: string;
  start?: string;
  did?: string;
  changed?: string;
  next?: string;
  /** Case study only: what they said, who said it and a video to show. */
  quote?: string;
  person?: string;
  link?: string;
  facts?: StoryFact[];
}

export interface Happy {
  scores: Score[];
  flags: Flag[];
  rescue: Rescue | null;
  /** Rescue plans that are over, newest first. */
  past: Rescue[];
  actions: Action[];
  wins: { id: string; what: string; created_at: string }[];
  review: Review | null;
  reviewDue: string | null;
  /** Leads and clients they sent us. */
  sent: { id: string; name: string; joined: boolean }[];
  signedOn: string | null;
  stories: Pick<StoryRow, "kind" | "status" | "shared_at" | "published_at">[];
  month: { label: string; reportId: string | null; checked: boolean; sent: boolean; problem: string | null; from: string; to: string } | null;
  openMeeting: boolean;
  meetingReady: boolean;
  /** Message ids by their key, for the buttons that open one. */
  messages: Record<string, string>;
  today: string;
  /** The latest day a fix can be promised for. */
  lastDay: string;
}

export const daysSince = (day: string | null, now: number) => (day ? Math.floor((now - Date.parse(`${day}T00:00:00Z`)) / 86400000) : null);

/** Which of the asks this most likely is. */
export function likelyKind(signedOn: string | null, scores: Score[], now: number): ScoreKind {
  const d = daysSince(signedOn, now);
  if (d === null) return "other";
  if (d >= 10 && d <= 24 && !scores.some((s) => s.kind === "day14")) return "day14";
  if (d > 24 && d <= 42 && !scores.some((s) => s.kind === "day30")) return "day30";
  return "other";
}

/** "2027-01-14" as 14 Jan. */
export const dayWords = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** What's been agreed in a meeting, kept as one line each while it's being typed: "what | who | date". */
export interface Agreed {
  text: string;
  owner: "lead" | "videographer" | "ceo";
  due: string;
}
export const packAgreed = (rows: Agreed[]) => rows.map((r) => [r.text.replace(/[|\n]/g, " "), r.owner, r.due].join(" | ")).join("\n");
export const unpackAgreed = (s: string): Agreed[] =>
  s
    .split("\n")
    .filter((l) => l.includes(" | "))
    .map((l) => {
      const [text, owner, due] = l.split(" | ");
      return { text: text ?? "", owner: (["lead", "videographer", "ceo"].includes(owner) ? owner : "lead") as Agreed["owner"], due: /^\d{4}-\d{2}-\d{2}$/.test(due ?? "") ? due : "" };
    });
