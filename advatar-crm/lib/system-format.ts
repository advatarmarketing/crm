/** The System's words and small sums, safe to use in the browser (0088). */

import type { StepMessage } from "./message-format";

export type Owner = "lead" | "videographer" | "ceo";
export type RunState = "open" | "done" | "closed" | "before";

export const OWNERS: Record<Owner, string> = { lead: "Client lead", videographer: "Videographer", ceo: "CEO" };

export const HOW_CAME: { id: string; label: string }[] = [
  { id: "form", label: "Filled in the form" },
  { id: "dm", label: "Instagram or TikTok message" },
  { id: "referred", label: "Referred by someone" },
  { id: "outreach", label: "We reached out" },
  { id: "met", label: "Met in person" },
  { id: "existing", label: "Already or used to be a client" },
];

export const SERVICES: { id: string; label: string }[] = [
  { id: "filming", label: "Filming" },
  { id: "posting", label: "Posting for them" },
  { id: "approvals", label: "They approve videos" },
  { id: "ads", label: "Ads" },
  { id: "web", label: "Website" },
  { id: "app", label: "App or CRM" },
  { id: "sales", label: "Sales team" },
  { id: "partner", label: "Partnership deal" },
];

export interface SystemStage {
  id: number;
  name: string;
  goal: string | null;
  done_when: string | null;
  always: string | null;
  repeats: "month" | "week" | null;
  /** 0096: only for clients with one of these services. Not one of the 12 everyone goes through. */
  service?: string[] | null;
}

export interface SystemStep {
  id: string;
  key: string | null;
  stage_id: number;
  position: number;
  text: string;
  how: string | null;
  owner: Owner;
  must: boolean;
  due: string | null;
  needs: string[];
  came: string[];
  auto_key: string | null;
  link: string | null;
  active: boolean;
}

export interface StepRow {
  id: string;
  runId: string;
  stageId: number;
  clientId: string;
  position: number;
  text: string;
  how: string | null;
  owner: Owner;
  must: boolean;
  due: string | null;
  link: string | null;
  dueAt: string | null;
  doneAt: string | null;
  doneBy: string | null;
  why: string | null;
  skipReason: string | null;
  /** 0098: the one person it's been given to, instead of whoever it normally belongs to. */
  given?: string | null;
  /** That person is whoever is looking. */
  givenMe?: boolean;
  /** 0089: the messages this step needs, that this person may send. */
  messages?: StepMessage[];
}

export interface RunRow {
  id: string;
  stageId: number;
  label: string | null;
  state: RunState;
  note: string | null;
  startsAt: string;
  finishedAt: string | null;
  periodStart: string | null;
  steps: StepRow[];
}

/* When a step is due, as the CEO picks it. Stored as e.g. "start+1h". */
export const DUE_FROM: { id: string; label: string }[] = [
  { id: "start", label: "the stage starting" },
  { id: "signed", label: "the day they signed" },
  { id: "call", label: "the call" },
  { id: "meeting", label: "the meeting" },
  { id: "shoot", label: "the shoot" },
  { id: "end", label: "the end of their month" },
  { id: "golive", label: "it going live" },
];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface DueParts {
  from: string;
  n: number;
  unit: "h" | "d" | "w";
}

export function parseDue(due: string | null): DueParts | null {
  const m = due?.match(/^([a-z]+)([+-]\d+)([hdw])$/);
  return m ? { from: m[1], n: Number(m[2]), unit: m[3] as DueParts["unit"] } : null;
}

export function joinDue(p: DueParts | null): string | null {
  if (!p) return null;
  const n = Math.max(-999, Math.min(999, Math.round(p.n) || 0));
  return `${p.from}${n < 0 ? "-" : "+"}${Math.abs(n)}${p.unit}`;
}

/** "Within 1 working hour", "3 days before the shoot", "Friday". */
export function dueWords(due: string | null): string {
  const p = parseDue(due);
  if (!p) return "No set time";
  if (p.from === "week") return WEEKDAYS[Math.min(6, Math.max(0, p.n - 1))];
  const from = DUE_FROM.find((f) => f.id === p.from)?.label ?? p.from;
  if (p.n === 0) return p.from === "start" ? "The same day" : `On the day of ${from}`.replace("day of the day", "day");
  const abs = Math.abs(p.n);
  const unit = p.unit === "h" ? "working hour" : p.unit === "w" ? "working day" : "day";
  return `${abs} ${unit}${abs === 1 ? "" : "s"} ${p.n < 0 ? "before" : "after"} ${from}`;
}

const TZ = "Europe/London";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

export type DueTone = "late" | "today" | "soon" | "later" | "none";

/** How a due time reads right now. `now` is passed in so server and browser agree. */
export function dueNow(dueAt: string | null, now: number): { tone: DueTone; label: string } {
  if (!dueAt) return { tone: "none", label: "" };
  const due = new Date(dueAt);
  const today = dayKey(new Date(now));
  const day = dayKey(due);
  const time = due.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const date = due.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  if (due.getTime() < now) {
    const days = Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
    return { tone: "late", label: days <= 0 ? `Late, was due ${time}` : `${days} day${days === 1 ? "" : "s"} late` };
  }
  if (day === today) return { tone: "today", label: `Today by ${time}` };
  if (day === dayKey(new Date(now + 86400000))) return { tone: "soon", label: "Tomorrow" };
  return { tone: "later", label: date };
}

export const isOpenStep = (s: { doneAt: string | null; skipReason: string | null }) => !s.doneAt && !s.skipReason;

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" });

/** Where a step's "Open" button goes, for this client and this person. */
export function stepLink(link: string | null, clientId: string, role: string): string | null {
  if (!link) return null;
  if (role === "videographer" && link.startsWith("/app/clients/")) return `/app/my-clients/${clientId}`;
  if (role === "videographer" && !link.startsWith("/app/uploads")) return null;
  return link.replace("{id}", clientId);
}

/** The database's own messages are written for people; anything else is not. */
export function plainError(message: string): string {
  if (/fetch|network|load failed/i.test(message)) return "No connection. Check your internet and try again.";
  if (/permission denied|row-level|violates|does not exist|schema cache/i.test(message)) return "That couldn't be saved. Refresh the page and try again.";
  return message;
}
