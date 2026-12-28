/** The message library's words and small sums, safe to use in the browser (0089). */

export type MsgChannel = "whatsapp" | "dm" | "email";
export type Sender = "lead" | "videographer" | "ceo";

export const MSG_CHANNELS: Record<MsgChannel, string> = { whatsapp: "WhatsApp", dm: "Direct message", email: "Email" };
export const SENDERS: Record<Sender, string> = { lead: "Client lead", videographer: "Client lead or videographer", ceo: "Only the CEO" };

export interface SystemMessage {
  id: string;
  key: string | null;
  stage_id: number | null;
  position: number;
  title: string;
  when_to_use: string | null;
  channel: MsgChannel;
  subject: string | null;
  body: string;
  who: Sender;
  steps: string[];
  ticks: boolean;
  many: boolean;
  money: boolean;
  other_person: boolean;
  active: boolean;
}

/** A message offered on a step, and whether it already went out for that step. */
export interface StepMessage {
  id: string;
  title: string;
  sent: boolean;
}

/**
 * The details the CRM knows how to fill in. A {{detail}} that isn't here,
 * or that the CRM has nothing for, is asked for before anything is sent.
 */
export const DETAILS: Record<string, string> = {
  first_name: "Their first name",
  business: "Their business name",
  my_name: "Your first name",
  lead_name: "Their client lead",
  videographer: "Their videographer",
  referrer: "Who referred them",
  referrer_first: "First name of who referred them",
  call_day: "Day of the next call",
  call_time: "Time of the next call",
  call_link: "Link to the next call",
  meeting_day: "Day of the next meeting",
  meeting_time: "Time of the next meeting",
  meeting_link: "Link to the next meeting",
  shoot_day: "Day of the next shoot",
  shoot_time: "Time of the next shoot",
  shoot_place: "Where the shoot is",
  shoot_change_by: "Last moment to change the shoot (48 hours before)",
  changes: "What has changed, with the new dates",
  first_video_by: "When the first video is due (3 days after the shoot)",
  day_3: "3 days after they signed",
  day_7: "7 days after they signed",
  day_14: "14 days after they signed",
  proposal_link: "Link to their proposal",
  app_link: "Link to their app",
  booking_link: "Link to our enquiry form",
  review_link: "Our Google review link",
  video_title: "The video's name",
  video_link: "Link to watch the video",
  video_date: "When the video goes out",
  post_link: "Link to the live post",
  posted: "What was posted this week",
  ready: "How many videos are ready",
  covered_until: "The date their finished videos last until",
  report_month: "The month the report is for",
  report_link: "Link to their report",
  invoice_number: "Invoice number",
  invoice_amount: "Invoice amount",
  invoice_date: "When the invoice was due",
};

/** What to type, for the details only a person knows. */
const ASK: Record<string, string> = {
  time_1: "First time to offer, e.g. Tuesday at 10am",
  time_2: "Second time to offer",
  one_good_thing: "One thing they do well",
  date_1: "First date to offer",
  date_2: "Second date to offer",
  date: "Date",
  goal: "Their goal, in their words",
  problem: "The problem, in their words",
  reason: "Why this package suits them",
  concern: "What they wanted to think about",
  answer: "Your honest answer to that",
  fix: "What we're doing about it",
  action: "What we'll do",
  agreed: "What was agreed",
  first_thing: "The first thing they'll get, e.g. your new plan",
  what_changed: "What we've changed",
  plan: "What you'd suggest next",
  check_date: "The day you'll check with them",
  win: "What went well",
  the_win: "The win you're pleased with",
  results: "Their real results so far",
  when: "When they'll hear back",
  length: "How long it takes",
};

const TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const keyOf = (raw: string) => raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export const detailLabel = (key: string) => {
  const words = DETAILS[key] ?? ASK[key] ?? key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Every {{detail}} in the text, once each, in order. */
export function detailsIn(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN)].map((m) => keyOf(m[1])))];
}

/** Fills in what's known. Anything unknown stays as {{detail}}. */
export function fillIn(text: string, values: Record<string, string>): string {
  return text.replace(TOKEN, (_, raw: string) => values[keyOf(raw)]?.trim() || `{{${keyOf(raw)}}}`);
}

/** True when nothing is missing, so it's safe to send. */
export const isReady = (text: string) => Boolean(text.trim()) && !/\{\{|\}\}/.test(text);

/** The text in pieces, so gaps can be highlighted. */
export function pieces(text: string): { text: string; gap: boolean }[] {
  const out: { text: string; gap: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index), gap: false });
    out.push({ text: detailLabel(keyOf(m[1])), gap: true });
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), gap: false });
  return out;
}

/** Takes out the sentence (or line) a detail is in, e.g. "We need from you: …" when there's nothing. */
export function leaveOut(text: string, key: string): string {
  const has = (s: string) => [...s.matchAll(TOKEN)].some((m) => keyOf(m[1]) === key);
  return text
    .split("\n")
    .map((line) => {
      if (!has(line)) return line;
      const left = (line.match(/.+?(?:[.!?]+(?=\s|$)|$)\s*/g) ?? [line]).filter((s) => !has(s));
      return left.length ? left.join("").trim() : null;
    })
    .filter((l): l is string => l !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The Replier leaves gaps as [square brackets]; ours are {{details}}, so they're caught the same way. */
export const bracketsToDetails = (text: string) => text.replace(/\[([^\]\n]{1,80})\](?!\()/g, (_, x: string) => `{{${keyOf(x) || "detail"}}}`);

/** A phone number for WhatsApp: digits only, UK 07… becomes 447… Null when it can't be one. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  let d = (phone ?? "").replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `44${d.slice(1)}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** Opens their chat with the text in it. With no number, WhatsApp asks who it's for. */
export const whatsappLink = (phone: string | null | undefined, text: string) => `https://wa.me/${whatsappNumber(phone) ?? ""}?text=${encodeURIComponent(text)}`;

/** Messages to choose from, grouped by stage. */
export interface MessageGroup {
  label: string;
  items: { id: string; title: string }[];
}

export interface MessageDraft {
  message: Pick<SystemMessage, "id" | "title" | "when_to_use" | "channel" | "subject" | "body" | "many" | "other_person">;
  clientName: string;
  phone: string | null;
  instagram: string | null;
  emails: string[];
  /** The CRM can send email itself. If not, it opens in the person's own email app. */
  canEmail: boolean;
  /** This person can use the Professional Replier. */
  canPersonalise: boolean;
  values: Record<string, string>;
  /** When the message is about one video: which one. */
  videos: { id: string; label: string; values: Record<string, string> }[];
  /** Past sends to this client, newest first. */
  history: { at: string; by: string | null; channel: MsgChannel; body: string }[];
  /** It already went out for this step, so say so before it goes again. */
  already: boolean;
  outOfHours: boolean;
  /** Asking for a Google review: nothing offered, no 5 stars. The database checks it too. */
  review?: boolean;
}

export const reviewWordsOk = (text: string) => !/discount|voucher|gift|reward|prize|freebie|money off|% ?off|£|in return|(?:5|five)[ -]?stars?|thank_you_gift/i.test(text);
