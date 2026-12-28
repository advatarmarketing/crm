/** The Business (0097): the shapes, and nothing that needs a server. Dates are UK days, "2026-12-28". */

export interface Word {
  id: string;
  key: string;
  kind: "size" | "fix" | "hire";
  position: number;
  title: string;
  body: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  meta: any;
}

export interface FactClient {
  id: string;
  name: string;
  active: boolean;
  created: string;
  /** Was with us before the CRM kept track, so never a "new" one. */
  existing: boolean;
  signed: string | null;
  left: string | null;
  referred: boolean;
  how: string | null;
  monthly: number | null;
}

export interface Facts {
  today: string;
  /** The day the CRM started keeping calls, scores and steps. Nothing before it is real. */
  began: string | null;
  clients: FactClient[];
  /** Discovery calls. came: null = nobody has said. */
  calls: { id: string | null; client: string; day: string; came: boolean | null }[];
  /** Formal meetings that happened. yes: null = still deciding. */
  meetings: { client: string; day: string; yes: boolean | null; by: string | null }[];
  paid: { client: string; day: string; amount: number }[];
  scores: { client: string; day: string; score: number }[];
  delivered: { client: string; month: string; promised: number; posted: number }[];
  behind: { client: string; videos: number }[];
  late: { client: string; steps: number }[];
  rescues: string[];
  /** Clients who joined in the last 6 months: which must-do steps before the weekly rhythm are missing. */
  whole: { client: string; missing: number }[];
  /** Times the CEO had to answer a client in the last 30 days. */
  ceoAnswers: number;
  ceo: string[];
  people: { id: string; name: string; role: string; max: number | null; filming: number }[];
  names: Record<string, string>;
  finished: { id: string; client: string; day: string }[];
  hours: { client: string; kind: "filming" | "editing" | "other"; hours: number; day: string; video: string | null }[];
  costs: { client: string; people: number | null; tools: number | null; hours: number | null }[];
  /** From the proposal they paid: hours a month, and the hours we allow for one video. */
  price: { client: string; hours: number; perVideo: [number, number] | null }[];
  spend: { month: string; amount: number; note: string | null }[];
  truths: { key: string; ok: boolean; since: string | null; checked: string }[];
}

export interface Num {
  key: string;
  label: string;
  cells: { main: string; sub: string | null; few: boolean }[];
}

export interface Fix {
  key: string;
  why: string;
  who: { id: string; name: string }[];
  /** What we couldn't check on the way down, and why. */
  unsure: string[];
}

export interface Move {
  key: string;
  text: string;
  ok: boolean;
  detail: string;
  /** How long it's been true, in days. Null when it isn't, or nobody has checked yet. */
  days: number | null;
}

export interface Size {
  now: Word;
  next: Word | null;
  range: string;
  active: number;
  people: number;
  moves: Move[];
  ready: boolean;
}

export interface Worth {
  id: string;
  name: string;
  pays: number | null;
  people: number | null;
  tools: number | null;
  left: number | null;
  hours: number;
  perHour: number | null;
  covered: number | null;
  coveredFrom: "you" | "proposal" | null;
  /** Hours for one finished video, and how many of the finished ones we know it for. */
  perVideo: number | null;
  known: number;
  finished: number;
  priced: [number, number] | null;
  flag: string | null;
}

export interface Win {
  spent: number;
  clients: number;
  each: number | null;
  first30: number | null;
  first30n: number;
  months: { month: string; amount: number | null; note: string | null; joined: number }[];
}

export const DECIDE = { price: "A price or discount", partnership: "A partnership", refund: "A refund", ending: "Ending a client", hiring: "Hiring someone", level: "Moving someone up a level", other: "Something else" } as const;
export type DecideKind = keyof typeof DECIDE;

export interface Decision {
  id: string;
  kind: DecideKind;
  client_id: string | null;
  problem: string;
  suggestion: string;
  reason: string;
  needed_by: string;
  asked_by: string | null;
  asked_at: string;
  answer: "yes" | "no" | "talk" | null;
  answer_note: string | null;
  answered_at: string | null;
  withdrawn_at: string | null;
}
export const ANSWER = { yes: "Yes", no: "No", talk: "Talk to me" } as const;

export interface Plan {
  quarter: string;
  goal: string;
  things: { text: string; owner: string; done?: boolean }[];
  stop: string | null;
}

export const HIRE_ROLE = { sales: "Sales person", videographer: "Videographer", lead: "Client lead", other: "Someone else" } as const;
export type HireRole = keyof typeof HIRE_ROLE;
export interface Hire {
  id: string;
  role: HireRole;
  title: string;
  job: string | null;
  pay: string | null;
  suits: string | null;
  not_for: string | null;
  opened_at: string;
  closed_at: string | null;
  seen: number | null;
  result: string | null;
}
export interface HirePerson {
  id: string;
  hire_id: string;
  name: string;
  contact: string | null;
  video_url: string | null;
  marks: Record<string, { score: number; note?: string }>;
  out_at: string | null;
}

/** The CEO's week: what should be in it. Closing calls and decisions tick themselves. */
export const WEEK = [
  { key: "biz-monday", text: "Monday overview" },
  { key: "biz-sales", text: "One training session with sales" },
  { key: "biz-video", text: "One training session with videographers" },
] as const;

export const pounds = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;
export const londonDay = (t: string | number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(t));
export const hrs = (n: number) => `${Math.round(n * 10) / 10}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
export const quarterOf = (day: string) => `${day.slice(0, 4)}-${String(Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
export const mondayOf = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
export const monthName = (m: string, year = false) => new Date(`${m}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const quarterName = (q: string) => {
  const end = new Date(`${q}T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 2);
  return `${monthName(q)} to ${monthName(end.toISOString().slice(0, 10), true)}`;
};
