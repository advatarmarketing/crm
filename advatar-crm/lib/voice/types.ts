/** What can be asked for by voice (0098). Anything that isn't here can't be done. */
export const DOES = [
  "add_event", "move_event", "cancel_event",
  "move_video", "move_many", "rename_video", "note_video", "order_video", "posted_video",
  "tick_step", "due_step", "give_step",
  "add_todo", "change_todo", "finish_todo",
  "log_contact", "follow_up", "lead_stage", "add_note",
  "question", "refuse", "unclear",
] as const;
export type Does = (typeof DOES)[number];
export const ASKS = ["late", "whats_on", "client", "todos", "follow_ups", "other"] as const;
export type Asks = (typeof ASKS)[number];
export const REFUSALS = ["delete", "money", "password", "send", "other"] as const;

/** One thing that was asked for, as understood. Only names, days and short refs: nothing here can change anything. */
export interface Wish {
  id: string;
  do: Does;
  /** The words that asked for it, copied from what was said. */
  heard: string;
  client: { said: string | null; ref: string | null };
  /** The shoot, call, video, step or to-do. More than one ref means it could be any of them. */
  thing: { said: string | null; refs: string[] };
  person: { said: string | null; ref: string | null };
  when: { said: string | null; date: string | null; time: string | null };
  /** "Back a week": days to move by. */
  shift: number | null;
  /** move_many: which days, and what. */
  span: { from: string | null; to: string | null; what: "videos" | "calendar" | "both" } | null;
  kind: "shoot" | "call" | "meeting" | "other" | null;
  /** The to-do, note, title or what was said on a call. */
  text: string | null;
  /** order_video: place in the month. lead_stage: the stage. */
  number: number | null;
  ask: Asks | null;
  no: (typeof REFUSALS)[number] | null;
  /** Answers given by pressing a button. Never set by the AI. */
  picked?: { client?: string; thing?: string; person?: string; date?: string; time?: string };
}

export interface Choice {
  label: string;
  set: NonNullable<Wish["picked"]>;
}

export interface Line {
  key: string;
  wish: string;
  /** The client it's about, or "Your to-dos". */
  group: string;
  clientId: string | null;
  what: string;
  was: string | null;
  now: string;
  /** Knock-on effects, worst first. */
  warn: string[];
  ask: { q: string; choices: Choice[] } | null;
  /** Why it can't be done. */
  problem: string | null;
  /** Something that would follow from another line. Off until it's ticked. */
  offered: boolean;
  /** Goes with a message to the client, when it's a date they'd want to know. */
  tell: "client" | null;
  /** Whether this day can be changed on the line itself. */
  day: string | null;
  /** What it will do, in short form. Different on Confirm means something changed. */
  mark?: string;
  /** False while it needs an answer or can't be done. */
  ready?: boolean;
}

export interface Tell {
  to: "client" | "team";
  name: string;
  clientId: string | null;
  messageId: string | null;
  changes: string;
  /** The whole message, for someone on the team. */
  text: string | null;
  phone: string | null;
}

export interface Answer {
  title: string;
  lines: { text: string; sub?: string; href?: string }[];
  note?: string;
}

export interface Preview {
  wishes: Wish[];
  lines: Line[];
  answers: Answer[];
  /** What it won't do, in plain words. */
  said: string[];
}

export interface Done {
  id: string;
  at: string;
  lines: { what: string; was: string | null; now: string; group: string }[];
  undone: boolean;
  /** Whose dates moved, and what to tell them. */
  tell: Tell[];
}
