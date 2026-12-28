/** Shared shapes for call mode, drafts and reviews (0090). Safe for the browser. */

export type Who = "them" | "us" | "call" | "answers" | "notes";
export const WHO: Record<Who, string> = { them: "They said", us: "We said", call: "From the call", answers: "Typed on the call", notes: "From our notes" };

export interface Fact {
  key: string | null;
  what: string;
  text: string;
  quote: string | null;
  who: Who | null;
}
export interface Ask {
  what: string;
  question: string | null;
}
export interface Decide {
  text: string;
  quote: string;
  who: Who;
}
export interface Sources {
  facts: Fact[];
  ask: Ask[];
  decide: Decide[];
}

/** What a proposal needs to know, and what we call it. `ask`: chase it if they didn't say. */
export const WANTED: { key: string; label: string; ask: boolean }[] = [
  { key: "why_now", label: "Why they got in touch now", ask: true },
  { key: "more_of", label: "What they want more of", ask: false },
  { key: "problem", label: "Their problem", ask: true },
  { key: "found_by", label: "How customers find them", ask: false },
  { key: "tried", label: "What they've tried", ask: true },
  { key: "goal", label: "Their goal", ask: true },
  { key: "value", label: "What a customer is worth", ask: true },
  { key: "capacity", label: "If they can handle more customers", ask: false },
  { key: "camera", label: "Who will be on camera", ask: true },
  { key: "limits", label: "What we must never show, say or use", ask: true },
  { key: "decision_maker", label: "Who decides", ask: true },
  { key: "budget", label: "Their budget", ask: true },
  { key: "start", label: "When they want to start", ask: true },
];

export type CallKind = "discovery" | "meeting" | "kickoff" | "monthly";
export const CALL_NAME: Record<CallKind, string> = { discovery: "Discovery call", meeting: "Formal meeting", kickoff: "Kick-off call", monthly: "Monthly meeting" };

export interface ScriptRow {
  id: string;
  key: string | null;
  call: CallKind | "worry" | "fit";
  part_id: string | null;
  position: number;
  title: string;
  say: string | null;
  tip: string | null;
  minutes: number | null;
  field: string | null;
  active: boolean;
}

export type Answers = Record<string, { q: string; field: string | null; a: string }>;
export type Fit = "problem" | "money" | "decider" | "soon" | "proud";

export interface SalesCall {
  id: string;
  client_id: string;
  call: CallKind;
  started_by: string | null;
  started_at: string;
  finished_at: string | null;
  answers: Answers;
  notes: string | null;
  fit: Fit[];
  outcome: Outcome | null;
  decided_by: string | null;
}
export type Outcome = "good" | "ceo" | "notyet" | "yes" | "thinking" | "no" | "done";
export const OUTCOME: Record<Outcome, string> = { good: "Good fit", ceo: "The CEO decides", notyet: "Not yet", yes: "They said yes", thinking: "Still deciding", no: "They said no", done: "Kick-off done" };

/** What each answer was about, newest call first. */
export function answersByField(calls: Pick<SalesCall, "answers">[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of calls) for (const a of Object.values(c.answers ?? {})) if (a.field && a.a?.trim() && !out[a.field]) out[a.field] = a.a.trim();
  return out;
}

export interface Review {
  call_id: string;
  missed: { part: string; note: string }[];
  ours_pct: number | null;
  good: string | null;
  good_quote: string | null;
  improve: string | null;
  improve_quote: string | null;
  /** The 10-point score (0091). Counts once the CEO has checked it. */
  points?: { t: string; got: boolean; why: string; quote: string | null }[] | null;
  score?: number | null;
  checked_at?: string | null;
}
