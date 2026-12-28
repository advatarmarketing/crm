import type { ProfileRole } from "@/lib/supabase/types";

/**
 * Phone alerts (0092). What each kind of notification says on a phone, and who can
 * choose what. The bell keeps the full words: a phone's lock screen is public, so these
 * never carry a price, a password, a complaint, a note or what somebody wrote.
 */

export type Way = "both" | "phone" | "email" | "bell";
export const WAYS: { key: Way; label: string }[] = [
  { key: "both", label: "Phone, then email if I don't look" },
  { key: "phone", label: "Phone only" },
  { key: "email", label: "Email only" },
  { key: "bell", label: "Just the bell" },
];

export interface Group {
  key: string;
  label: string;
  hint?: string;
  start: Way;
}

const OTHER: Group = { key: "other", label: "Everything else", start: "email" };

/** What each role can choose, in the order they see it. */
export const GROUPS: Record<ProfileRole, Group[]> = {
  ceo: [
    { key: "enquiries", label: "New enquiries, and ones still waiting", start: "both" },
    { key: "proposals", label: "Proposals: opened, accepted, paid, or waiting for your OK", start: "both" },
    { key: "decisions", label: "Decisions and calls waiting for you", start: "both" },
    { key: "meetings", label: "Your calls and meetings, 15 minutes before", start: "phone" },
    { key: "morning", label: "The 8.30am summary", start: "phone" },
    { key: "messages", label: "Client messages with nobody on them", start: "both" },
    { key: "other", label: "Everything else", hint: "Uploads, feedback, tasks", start: "email" },
  ],
  operations_manager: [],
  staff: [
    { key: "enquiries", label: "New enquiries", start: "both" },
    { key: "messages", label: "Client messages", start: "both" },
    { key: "meetings", label: "Calls and meetings, 15 minutes before", start: "phone" },
    { key: "steps", label: "Steps due today, or late", start: "both" },
    { key: "feedback", label: "Client feedback and approvals", start: "both" },
    { key: "proposals", label: "Your proposals", start: "both" },
    { key: "clients", label: "New clients and tasks for you", start: "both" },
    OTHER,
  ],
  videographer: [
    { key: "clients", label: "New clients and videos for you", start: "both" },
    { key: "feedback", label: "Changes to make, and approvals", start: "both" },
    { key: "shoots", label: "Shoots: the day before, and 2 hours before", start: "both" },
    { key: "due", label: "Videos due tomorrow, and clients running low", start: "both" },
    { key: "journey", label: "Your Journey", start: "both" },
    OTHER,
  ],
  client: [
    { key: "ready", label: "A video is ready to watch", start: "both" },
    { key: "shoots", label: "Your shoot is tomorrow", start: "phone" },
    { key: "live", label: "A video is live", start: "phone" },
    { key: "report", label: "Your report is ready", start: "phone" },
    { key: "messages", label: "We replied to your message", start: "phone" },
  ],
};
GROUPS.operations_manager = GROUPS.staff;

export interface AlertRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  nudge?: number;
}

interface Look {
  group: string;
  one: string;
  /** "3 videos need checking". Without it, each one stays on its own. */
  many?: (n: number) => string;
  body?: string;
  /** Where several of them are. */
  list?: string;
  urgent?: boolean;
  /** Our own words, already safe to show: a time, an address or a count. */
  own?: boolean;
}

const team = (kind: string): Look | null => {
  switch (kind) {
    case "website_enquiry":
      return { group: "enquiries", one: "New enquiry", body: "Someone wants to work with us. The first to reply usually wins.", many: (n) => `${n} new enquiries`, list: "/app/prospects?tab=enquiries", urgent: true };
    case "enquiry_waiting":
      return { group: "enquiries", one: "An enquiry is still waiting", body: "Nobody has replied in a working hour.", many: (n) => `${n} enquiries are still waiting`, list: "/app/prospects?tab=enquiries", urgent: true };
    case "proposal":
      return { group: "proposals", one: "News on a proposal", many: (n) => `News on ${n} proposals`, list: "/app/prospects" };
    // A client's leads, and the sales service (0096).
    case "lead_new":
      return { group: "enquiries", one: "A new lead to call", body: "Call within 5 minutes.", many: (n) => `${n} new leads to call`, list: "/app/calls", urgent: true };
    case "lead_late":
      return { group: "enquiries", one: "A lead hasn't been called yet", body: "It's been over an hour.", many: (n) => `${n} leads haven't been called yet`, list: "/app/calls", urgent: true };
    case "lead_back":
      return { group: "meetings", one: "", own: true };
    case "calls_today":
      return { group: "steps", one: "", own: true };
    case "sales_ok":
      return { group: "decisions", one: "News on the sales service", many: (n) => `${n} bits of news on the sales service` };
    case "sales_answer":
      return { group: "feedback", one: "A client answered about our sales calls" };
    // The Business (0097). A phone never says what the decision is about.
    case "decision_ask":
      return { group: "decisions", one: "A decision needs you", many: (n) => `${n} decisions need you`, list: "/app/business?tab=decide", urgent: true };
    case "decision_done":
      return { group: "decisions", one: "The CEO has answered you", many: (n) => `The CEO has answered ${n} of your questions`, list: "/app/ask" };
    // Given by the CEO out loud (0098).
    case "step_given":
      return { group: "steps", one: "A step is yours", many: (n) => `${n} steps are yours` };
    case "plan_check":
      return { group: "steps", one: "Monday: check the plan" };
    case "hire_old":
      return { group: "other", one: "Still hiring?" };
    case "meeting":
      return { group: "decisions", one: "A recorded call needs you", many: (n) => `${n} recorded calls need you`, list: "/app/prospects?tab=calls" };
    case "training":
      return { group: "decisions", one: "News from sales training", list: "/app/journey/sales" };
    case "journey_ready":
      return { group: "decisions", one: "Someone is ready for review", many: (n) => `${n} people are ready for review`, list: "/app/journey/team" };
    case "guide_review":
      return { group: "other", one: "Something to check in the videographer guide", many: () => "A few things to check in the videographer guide", list: "/app/tools/guide" };
    case "report_drafted":
      return { group: "steps", one: "A monthly report is ready to check", many: (n) => `${n} monthly reports are ready to check`, list: "/app/system?tab=happy" };
    case "action_new":
      return { group: "steps", one: "Something new for you to do", many: (n) => `${n} new things for you to do`, list: "/app/dashboard" };
    case "action_due":
      return { group: "steps", one: "Something you agreed is due today", many: (n) => `${n} things you agreed are due today`, list: "/app/dashboard" };
    case "case_answer":
      return { group: "other", one: "A client answered about their case study" };
    case "client_at_risk":
      return { group: "messages", one: "A client needs you", many: (n) => `${n} clients need you`, urgent: true };
    case "message":
      return { group: "messages", one: "A client sent a message", many: (n) => `${n} client messages`, list: "/app/messages" };
    case "message_waiting":
      return { group: "messages", one: "A client is waiting for an answer", many: (n) => `${n} clients are waiting for an answer`, list: "/app/messages", urgent: true };
    case "live_moment":
      return { group: "messages", one: "A client has something happening now", body: "Reply within the hour.", many: (n) => `${n} clients have something happening now`, list: "/app/dashboard", urgent: true };
    case "live_waiting":
      return { group: "messages", one: "A client is waiting for a yes or no", many: (n) => `${n} clients are waiting for a yes or no`, list: "/app/dashboard", urgent: true };
    case "needs_done":
      return { group: "clients", one: "A client sent what we need", many: (n) => `${n} clients sent what we need`, list: "/app/dashboard" };
    case "live_first":
      return { group: "clients", one: "A video to do first", many: (n) => `${n} videos to do first`, list: "/app/my-work", urgent: true };
    case "meeting_soon":
      return { group: "meetings", one: "", own: true };
    case "steps_today":
      return { group: "steps", one: "", own: true };
    case "step_late":
      return { group: "steps", one: "A step is late", many: (n) => `${n} steps are late`, list: "/app/dashboard" };
    case "morning":
      return { group: "morning", one: "", own: true };
    case "upload_client_feedback":
      return { group: "feedback", one: "A client left feedback", many: (n) => `${n} notes from clients`, list: "/app/uploads" };
    case "client_decision":
      return { group: "feedback", one: "A client checked a video", many: (n) => `Clients checked ${n} videos`, list: "/app/uploads" };
    case "upload_feedback":
      return { group: "feedback", one: "Feedback on a video", many: (n) => `${n} notes on your videos`, list: "/app/uploads" };
    case "video_approved":
      return { group: "feedback", one: "Your video was approved", many: (n) => `${n} videos were approved`, list: "/app/uploads" };
    case "client_assigned":
    case "client_created":
      return { group: "clients", one: "You have a new client", many: (n) => `You have ${n} new clients`, list: "/app/my-clients" };
    case "task_assigned":
      return { group: "clients", one: "A new task for you", many: (n) => `${n} new tasks for you`, list: "/app/my-work" };
    case "task_updated":
    case "task_deadline_changed":
      return { group: "clients", one: "A task of yours changed", many: (n) => `${n} of your tasks changed`, list: "/app/my-work" };
    case "shoot_tomorrow":
    case "shoot_soon":
      return { group: "shoots", one: "", own: true };
    case "videos_due":
      return { group: "due", one: "", own: true };
    case "running_low":
      return { group: "due", one: "A client has under a week of videos left", many: (n) => `${n} clients have under a week of videos left`, list: "/app/my-dashboard" };
    case "journey":
      return { group: "journey", one: "Good news in Your Journey", many: () => "Good news in Your Journey", list: "/app/journey" };
    case "upload_new_version":
    case "asset_added":
      return { group: "other", one: "A video needs checking", many: (n) => `${n} videos need checking`, list: "/app/uploads" };
    default:
      return null;
  }
};

const client = (kind: string): Look | null => {
  switch (kind) {
    case "upload_shared":
    case "submission_shared":
    case "upload_new_version":
    case "upload_new_version_client":
      return { group: "ready", one: "Your video is ready to watch", many: (n) => `${n} videos are ready to watch`, list: "/app/portal/videos" };
    case "shoot_tomorrow":
      return { group: "shoots", one: "", own: true };
    case "video_live":
      return { group: "live", one: "Your video is live", many: (n) => `${n} of your videos are live`, list: "/app/portal/videos" };
    case "report_ready":
      return { group: "report", one: "Your report is ready", list: "/app/portal/reports" };
    case "sales_update":
      return { group: "report", one: "Your weekly sales update is ready", list: "/app/portal/sales" };
    case "sales_ask":
      return { group: "report", one: "Something to check before we call your leads", list: "/app/portal/sales" };
    case "case_ask":
      return { group: "report", one: "Can we share your story?" };
    case "story_ready":
      return { group: "report", one: "Your story so far is ready to read" };
    case "live_answer":
      return { group: "messages", one: "We answered about what's happening", list: "/app/portal#live" };
    case "message_reply":
      return { group: "messages", one: "We replied to your message", list: "/app/portal/messages" };
    default:
      return null;
  }
};

export function lookOf(kind: string, role: ProfileRole): Look {
  if (role === "client") return client(kind) ?? { group: "none", one: "Something new from us" };
  const look = team(kind) ?? { group: "other", one: "Something new in the CRM", many: (n: number) => `${n} new things in the CRM` };
  // A group this role can't choose goes in with everything else.
  return GROUPS[role].some((g) => g.key === look.group) ? look : { ...look, group: "other" };
}

export function wayFor(role: ProfileRole, group: string, ways: Record<string, unknown> | null | undefined): Way {
  const g = GROUPS[role].find((x) => x.key === group);
  // Something a client can't choose never reaches their phone. Its email carries on as before.
  if (!g) return "email";
  const chosen = ways?.[group];
  return WAYS.some((w) => w.key === chosen) ? (chosen as Way) : g.start;
}

/** One card per kind, except the ones that are about a time. */
export const tagOf = (r: AlertRow, role: ProfileRole) => (lookOf(r.kind, role).own ? r.id : r.kind);

export function wordsFor(rows: AlertRow[], count: number, role: ProfileRole): { title: string; body: string } {
  const r = rows[0];
  const look = lookOf(r.kind, role);
  // Someone's own title for a call could say anything. The phone gets the time.
  if (r.kind === "meeting_soon") return { title: `You have a call or meeting at ${r.title.match(/(\d\d:\d\d)$/)?.[1] ?? "any minute"}`, body: "Tap to open it." };
  // The time only, never whose lead it is.
  if (r.kind === "lead_back") return { title: r.title, body: "Tap to open it." };
  if (look.own) return { title: r.title, body: r.body ?? "" };
  if (count > 1 && look.many) return { title: look.many(count), body: "Tap to see them." };
  if (r.kind === "website_enquiry" && r.nudge) return { title: "Still waiting: a new enquiry", body: "Nobody has opened it yet." };
  return { title: look.one, body: look.body ?? "Tap to open it." };
}

/** Quiet hours, on the clock in London. The same time twice means none. */
export function isQuiet(now: Date, from: string, to: string): boolean {
  const t = now.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [a, b] = [from.slice(0, 5), to.slice(0, 5)];
  if (a === b) return false;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export const TIMES = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
