/** Extra services (0096): closing a client's leads. Shared shapes and small sums, safe in the browser. */

export type CheckKey = "leads" | "offer" | "room" | "quick" | "worth" | "terms";
export const CHECKS: { key: CheckKey; ask: string }[] = [
  { key: "leads", ask: "Do they get at least 20 real leads a month, now or expected from our ads?" },
  { key: "offer", ask: "Is there one clear offer with a fixed price, explained in one sentence?" },
  { key: "room", ask: "Can they take on more customers without the quality dropping?" },
  { key: "quick", ask: "Do they answer our questions within a day?" },
  { key: "worth", ask: "Is each sale worth enough to pay for the calling?" },
  { key: "terms", ask: "Have they agreed in writing: our share, what counts as our lead, when we're paid, refunds, and who handles complaints?" },
];
export type Checks = Partial<Record<CheckKey, { yes?: boolean; note?: string; n?: number; how?: "now" | "expected" }>>;

export interface SalesRow {
  client_id: string;
  checks: Checks;
  asked_at: string | null;
  approved_at: string | null;
  said_no: string | null;
  hours_from: string;
  hours_to: string;
  days: number[];
  hours_set: boolean;
  from_number: string | null;
  started_at: string | null;
  paused_at: string | null;
}
export interface Terms {
  share: number | null;
  per_sale: number | null;
  counts: string;
  paid_when: string;
  refunds: string;
  complaints: string;
  refund_off: boolean;
  where_agreed: string;
  agreed_on: string;
}
export interface Offer {
  name: string | null;
  line: string | null;
  who_for: string | null;
  gets: string | null;
  price: string | null;
  start_dates: string | null;
  refunds: string | null;
  next_steps: string | null;
  welcomed_by: string | null;
  complaints: string | null;
  for_children: boolean;
  questions: { q: string; a: string }[];
  sent_at?: string | null;
  ok_at?: string | null;
  ok_name?: string | null;
  ok_where?: string | null;
  change_note?: string | null;
}
export interface ScriptPart {
  id: string;
  key: string;
  kind: "part" | "message";
  position: number;
  title: string;
  say: string;
  tip: string | null;
  minutes: number | null;
}
export interface Recording {
  id: string;
  title: string;
  url: string;
  sent_at?: string | null;
  ok_at: string | null;
  ok_name?: string | null;
  ok_where?: string | null;
  change_note: string | null;
}
export interface SalesNumbers {
  leads: number;
  spoken: number;
  booked: number;
  joined: number;
  money: number;
  currency: string;
  reasons: { why: string; n: number }[];
}
export interface SalesUpdate {
  id: string;
  from_at: string;
  to_at: string;
  numbers: SalesNumbers;
  words: string;
  sent_at: string;
}
export interface OwedRow {
  lead_id: string;
  name: string | null;
  won_at: string;
  value: number | null;
  currency: string;
  ours: boolean;
  existing: boolean;
  counts: boolean;
  why: string | null;
  amount: number | null;
  refunded_at: string | null;
  settled_at: string | null;
  settled_amount: number | null;
  given_back_at: string | null;
  due: number;
}
export interface CallRow {
  id: string;
  client_id: string;
  client: string;
  name: string | null;
  phone: boolean;
  email: boolean;
  status: "new" | "contacted" | "booked" | "won" | "lost";
  lead_at: string;
  value: number | null;
  currency: string;
  lost_why: string | null;
  asked: string | null;
  next_at: string | null;
  next_how: "call" | "message" | "booked";
  tries: number;
  step: number;
  stopped: boolean;
  at: string;
}
export interface CallCard {
  lead: {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    message: string | null;
    source: string | null;
    utm_source: string | null;
    utm_medium: string | null;
    status: CallRow["status"];
    value: number | null;
    currency: string;
    lead_at: string;
    from_advatar: boolean;
    existing_customer: boolean;
    lost_why: string | null;
    is_test: boolean;
    extra: Record<string, unknown> | null;
  };
  client: { id: string; name: string };
  work: { tries: number; step: number; next_at: string | null; next_how: CallRow["next_how"]; stopped: boolean } | null;
  tries: { id: string; at: string; result: string; for_when: string | null; note: string | null; score: number | null; who: string; mine: boolean }[];
  before: { id: string; lead_at: string; status: string }[];
  offer: Offer | null;
  script: ScriptPart[];
  from_number: string | null;
}

export const RESULT_WORDS: Record<string, string> = {
  no_answer: "No answer",
  messaged: "Sent a message",
  call_back: "Asked us to call back",
  booked: "Booked",
  won: "Joined",
  not_for_them: "Not for them",
  stop: "Asked us to stop",
  note: "Note",
  again: "Opened again",
};
export const WHY_NOT = ["Price", "Not the right time", "Not what they wanted", "Went with someone else", "Too far", "Never replied", "Wrong number", "Other"];

/** Which message fits where they are. */
export function messageKey(c: Pick<CallCard, "work" | "lead">): string {
  if (c.lead.status === "won") return "msg-joined";
  const w = c.work;
  if (c.lead.status === "booked" && w?.next_how === "booked") return "msg-booked";
  const step = w?.step ?? 0;
  // Never "I just rang you" when we haven't.
  if (step <= 0) return c.lead.phone && (w?.tries ?? 0) > 0 ? "msg-missed" : "msg-first";
  return step <= 2 ? "msg-2" : step <= 4 ? "msg-7" : step <= 6 ? "msg-14" : "msg-month";
}

/** Fills in what we know. Anything we don't is left in square brackets for the person to finish. */
export function fillScript(text: string, v: { name?: string | null; me?: string | null; client: string; offer: Offer | null; bookedFor?: string | null }): string {
  const o = v.offer;
  const known: Record<string, string | null | undefined> = {
    name: v.name?.trim().split(/\s+/)[0],
    our_name: v.me?.trim().split(/\s+/)[0],
    client_business: v.client,
    offer: o?.name,
    offer_line: o?.line,
    offer_gets: o?.gets,
    offer_price: o?.price,
    offer_starts: o?.start_dates,
    offer_next: o?.next_steps,
    offer_welcome: o?.welcomed_by,
    booked_for: v.bookedFor,
  };
  const gap: Record<string, string> = { name: "[their name]", date: "[a start date]", booked_for: "[day and time]", our_name: "[your name]" };
  return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => known[k]?.trim() || gap[k] || `[${k.replace(/_/g, " ")}]`).replace(/([.!?])\s*\.(?!\.)/g, "$1");
}

/** A UK number as WhatsApp wants it, or null when it isn't one we can use. */
export function waNumber(phone: string | null): string | null {
  const d = (phone ?? "").replace(/[^\d+]/g, "");
  const n = d.startsWith("+") ? d.slice(1) : d.startsWith("00") ? d.slice(2) : d.startsWith("0") ? `44${d.slice(1)}` : d;
  return /^\d{10,15}$/.test(n) ? n : null;
}

export const cash = (n: number, currency = "GBP") => new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);

const TZ = "Europe/London";
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
/** "Now", "Late since 10:20", "Today 14:00", "Tue 6 Jan, 09:00". */
export function whenWords(iso: string, now: number): { words: string; tone: "now" | "today" | "later" } {
  const t = new Date(iso);
  const time = t.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const date = t.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const today = day(t) === day(new Date(now));
  if (t.getTime() <= now) return { words: now - t.getTime() < 10 * 60000 ? "Now" : `Waiting since ${today ? time : date}`, tone: "now" };
  return today ? { words: `Today ${time}`, tone: "today" } : { words: `${date}, ${time}`, tone: "later" };
}
export const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const dayMonth = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" });

/** A day and time picked in a browser is London time, whatever the phone's own clock says. */
export function londonTime(date: string, time: string): string | null {
  const guess = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  const shown = guess.toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [h, m] = shown.split(":").map(Number);
  const [wh, wm] = time.split(":").map(Number);
  let diff = h * 60 + m - (wh * 60 + wm);
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return new Date(guess.getTime() - diff * 60000).toISOString();
}
