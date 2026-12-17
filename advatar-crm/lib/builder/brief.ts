/**
 * Website & CRM Builder (0075): the brief's preset boxes.
 *
 * The boxes are data, not UI code: adding a box here is all it takes to
 * show it on the brief page, save it, include it in the build
 * instruction and send it to the "what else do you need?" check.
 *
 * No hooks, no JSX and no server-only imports, so both the page and the
 * server actions can use it.
 */

/** "app" (0085): a website and CRM in one app, with logins (e.g. an online school). */
export type BuildKind = "website" | "crm" | "both" | "app";
export type BuildStatus = "draft" | "needs_info" | "ready" | "building" | "preview" | "live" | "failed" | "archived";

export const KIND_LABEL: Record<BuildKind, string> = { website: "Website", crm: "CRM", both: "Website + CRM", app: "Website + CRM in one app" };

export const STATUS_LABEL: Record<BuildStatus, string> = {
  draft: "Brief in progress",
  needs_info: "Questions to answer",
  ready: "Ready to build",
  building: "Building",
  preview: "Preview ready",
  live: "Live",
  failed: "Build failed",
  archived: "Archived",
};

/** "roles": the Logins and roles table (a JSON list of rows, kept as text). */
export type FieldType = "text" | "long" | "choice" | "multi" | "roles";

export interface BriefField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
}

export interface BriefSection {
  key: string;
  title: string;
  blurb?: string;
  /** Which kinds of build show this section. */
  kinds: BuildKind[];
  fields: BriefField[];
}

export type BriefValue = string | string[];
export type Brief = Record<string, BriefValue>;

/** What a website + CRM app can do (the school ones first). */
export const APP_FEATURES = [
  "Public website with free trial booking",
  "Timetable across time zones",
  "Zoom / Google Meet links per class",
  "Attendance",
  "Homework (set, hand in, mark)",
  "Progress reports",
  "Memorisation tracker (surah, ayah, juz)",
  "Tajweed notes per lesson",
  "Trial lesson → enrolment",
  "Monthly fees by card (Stripe)",
  "Family discounts",
  "Teacher hours and pay",
  "Arabic right-to-left with a Quran font",
  "Parent accounts",
  "Messages between teachers and families",
  "Emails and reminders",
  "Certificates",
  "Online booking",
  "Member area",
  "Shop",
];

export const BRIEF_SECTIONS: BriefSection[] = [
  {
    key: "business",
    title: "The business",
    kinds: ["website", "crm", "both", "app"],
    fields: [
      { key: "business_name", label: "Business name", type: "text", required: true },
      { key: "pitch", label: "What they do, in one line", type: "text", required: true, placeholder: "Luxury hair salon in Edgware for weddings and events" },
      { key: "services", label: "Services or products (with prices if they show them)", type: "long", required: true, placeholder: "Bridal hair from £250\nEvent styling from £80\n…" },
      { key: "customers", label: "Who their customers are", type: "long", required: true, placeholder: "Brides aged 25–40, mostly North London, find them on Instagram" },
      { key: "area", label: "Where they work", type: "text", placeholder: "North London, or UK-wide, or online" },
      { key: "edge", label: "Why customers pick them over others", type: "long" },
    ],
  },
  {
    key: "website",
    title: "The website",
    kinds: ["website", "both", "app"],
    fields: [
      {
        key: "pages",
        label: "Pages",
        type: "multi",
        required: true,
        options: ["Home", "About", "Services", "Courses / classes", "Team / teachers", "Pricing", "Free trial", "Gallery / portfolio", "Reviews", "FAQ", "Blog", "Contact", "Booking", "Shop"],
      },
      { key: "extra_pages", label: "Any other pages", type: "text" },
      {
        key: "main_action",
        label: "The one thing visitors should do",
        type: "choice",
        required: true,
        options: ["Fill in an enquiry form", "Call", "Book online", "Buy online", "Message on WhatsApp", "Visit in person"],
      },
      { key: "form_fields", label: "What the enquiry form asks", type: "text", placeholder: "Name, email, phone, what they need, budget" },
      { key: "booking", label: "Online booking", type: "choice", options: ["No booking", "Calendly", "Another booking tool", "Build booking in"] },
      { key: "payments", label: "Taking payments", type: "choice", options: ["No payments", "Stripe", "Shopify", "Another way"] },
    ],
  },
  {
    key: "look",
    title: "Look and feel",
    blurb: "Filled from the client's brand kit where there is one.",
    kinds: ["website", "crm", "both", "app"],
    fields: [
      { key: "colours", label: "Brand colours", type: "text", placeholder: "#111111, #F26A21" },
      { key: "fonts", label: "Fonts", type: "text" },
      { key: "logo", label: "Logo (link)", type: "text" },
      { key: "tone", label: "Tone of voice", type: "long", placeholder: "Warm, premium, never salesy" },
      { key: "liked_sites", label: "Websites they like (links, and what they like about them)", type: "long" },
      { key: "photos", label: "Photos and videos to use", type: "long", help: "Links to a folder, or say if Advatar will film them." },
    ],
  },
  {
    key: "crm",
    title: "The CRM",
    kinds: ["crm", "both"],
    fields: [
      { key: "crm_users", label: "Who will use it, and what each person should see", type: "long", required: true, placeholder: "Owner sees everything; 2 receptionists see leads and bookings only" },
      { key: "stages", label: "Stages a lead goes through", type: "text", required: true, placeholder: "New → Contacted → Booked → Won / Lost" },
      { key: "lead_fields", label: "What to record about each lead", type: "long", placeholder: "Name, phone, event date, budget, how they found us" },
      {
        key: "lead_sources",
        label: "Where leads come from",
        type: "multi",
        options: ["Website form", "Meta ads", "TikTok ads", "Google ads", "Phone calls", "Walk-ins", "Referrals", "WhatsApp"],
      },
      { key: "automations", label: "Automatic emails, texts or reminders", type: "long", placeholder: "Text new leads within 5 minutes; remind staff to follow up after 2 days" },
      { key: "reports", label: "Numbers they want to see", type: "long", placeholder: "Leads per week by source, bookings, revenue" },
      { key: "import", label: "Existing customers or leads to bring in", type: "text", placeholder: "Spreadsheet of 400 past clients" },
      { key: "integrations", label: "Tools it should connect to", type: "text", placeholder: "Gmail, WhatsApp, Xero" },
    ],
  },
  {
    key: "app",
    title: "What the app does",
    blurb: "For a website and CRM in one app. Pick a blueprint to fill the blanks with a tried layout, then change anything.",
    kinds: ["app"],
    fields: [
      { key: "blueprint", label: "Blueprint", type: "choice", options: ["Online school", "Online Quran school", "Something else"] },
      { key: "features", label: "What it does", type: "multi", required: true, options: APP_FEATURES },
      { key: "app_more", label: "Anything else it must do", type: "long" },
      { key: "under_18", label: "Are any of the people using it under 18?", type: "choice", required: true, options: ["Yes, some are under 18", "No, adults only"] },
      { key: "time_zones", label: "Where the people using it are (time zones)", type: "text", placeholder: "UK, US East Coast, Canada, Australia" },
      { key: "safeguarding", label: "Safeguarding and privacy", type: "long", required: true, help: "Who may see whose details, consent, checks on staff, UK GDPR." },
      {
        key: "business_numbers",
        label: "Business numbers to send to Advatar each day",
        type: "long",
        required: true,
        help: "Daily totals only, never a name. They show on the client's Performance tab and in their reports.",
        placeholder: "Trial lessons booked, students enrolled, active students, lessons taught, fees collected",
      },
    ],
  },
  {
    key: "logins",
    title: "Logins and roles",
    blurb: "Everyone who logs in: what they see, what they can do, and how they get an account. Nobody sees more than their row says.",
    kinds: ["app"],
    fields: [{ key: "roles", label: "Logins and roles", type: "roles", required: true }],
  },
  {
    key: "app_crm",
    title: "Enquiries and sign-ups",
    blurb: "The CRM part: how an enquiry becomes a customer.",
    kinds: ["app"],
    fields: [
      { key: "stages", label: "Stages an enquiry goes through", type: "text", required: true, placeholder: "New → Trial booked → Trial done → Enrolled / Not now" },
      { key: "lead_fields", label: "What to record about each enquiry", type: "long", placeholder: "Parent's name, phone, email, child's age, level, preferred times" },
      {
        key: "lead_sources",
        label: "Where enquiries come from",
        type: "multi",
        options: ["Website form", "Meta ads", "TikTok ads", "Google ads", "Phone calls", "Walk-ins", "Referrals", "WhatsApp"],
      },
      { key: "automations", label: "Automatic emails, texts or reminders", type: "long" },
      { key: "reports", label: "Numbers the client wants to see", type: "long" },
      { key: "import", label: "Existing people to bring in", type: "text", placeholder: "Spreadsheet of 120 current students and their parents" },
      { key: "integrations", label: "Tools it should connect to", type: "text", placeholder: "Stripe, Zoom, Google Meet, Gmail" },
    ],
  },
  {
    key: "contact",
    title: "Contact details and domain",
    kinds: ["website", "crm", "both", "app"],
    fields: [
      { key: "phone", label: "Phone", type: "text" },
      { key: "email", label: "Email", type: "text" },
      { key: "address", label: "Address", type: "text" },
      { key: "hours", label: "Opening hours", type: "text" },
      { key: "socials", label: "Social media links", type: "long" },
      { key: "domain_status", label: "Web address", type: "choice", required: true, options: ["They have a domain", "Need to buy one", "Not sure yet"] },
      { key: "domain", label: "Domain name", type: "text", placeholder: "example.co.uk" },
    ],
  },
  {
    key: "search",
    title: "Being found on Google",
    kinds: ["website", "both", "app"],
    fields: [
      { key: "keywords", label: "What people would search to find them", type: "text", placeholder: "bridal hair Edgware, wedding hairstylist North London" },
    ],
  },
];

export function sectionsFor(kind: BuildKind): BriefSection[] {
  return BRIEF_SECTIONS.filter((s) => s.kinds.includes(kind));
}

export function fieldsFor(kind: BuildKind): BriefField[] {
  return sectionsFor(kind).flatMap((s) => s.fields);
}

export function isFilled(value: BriefValue | undefined): boolean {
  if (Array.isArray(value)) return value.some((v) => v.trim());
  if (typeof value === "string" && value.startsWith("[")) {
    const rows = parseRoles(value);
    if (rows) return rows.some((r) => r.who.trim());
  }
  return typeof value === "string" && value.trim().length > 0;
}

export function valueText(value: BriefValue | undefined): string {
  if (Array.isArray(value)) return value.map((v) => v.trim()).filter(Boolean).join(", ");
  if (typeof value === "string" && value.startsWith("[")) {
    const rows = parseRoles(value);
    if (rows) return rolesText(rows);
  }
  return (value ?? "").trim();
}

// -----------------------------------------------------------------
// Logins and roles (kind "app")
// -----------------------------------------------------------------

export interface RoleRow {
  /** e.g. "Teacher" */
  who: string;
  /** What they can see. */
  sees: string;
  /** What they can do. */
  does: string;
  /** How they get an account, e.g. "The manager invites them". */
  account: string;
}

export const ROLE_LIMITS = { rows: 10, who: 60, cell: 400 };

/** The table from its saved text; null if it isn't a table. */
export function parseRoles(text: string | undefined | null): RoleRow[] | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const cell = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").slice(0, max) : "");
  return raw
    .slice(0, ROLE_LIMITS.rows)
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({ who: cell(r.who, ROLE_LIMITS.who), sees: cell(r.sees, ROLE_LIMITS.cell), does: cell(r.does, ROLE_LIMITS.cell), account: cell(r.account, ROLE_LIMITS.cell) }));
}

export function rolesValue(rows: RoleRow[]): string {
  return JSON.stringify(rows.slice(0, ROLE_LIMITS.rows));
}

/** The table as plain lines, for the build instruction. */
export function rolesText(rows: RoleRow[]): string {
  return rows
    .filter((r) => r.who.trim())
    .map((r) => `${r.who.trim()}: sees ${r.sees.trim() || "(not said)"}. Can ${r.does.trim() || "(not said)"}. Account: ${r.account.trim() || "(not said)"}.`)
    .join("\n");
}

/** Required boxes still empty, by label. */
export function missingRequired(kind: BuildKind, brief: Brief): string[] {
  return fieldsFor(kind)
    .filter((f) => f.required && !isFilled(brief[f.key]))
    .map((f) => f.label);
}

/**
 * Keeps only boxes this kind of build has, in the right shape and to a
 * sensible length. Anything else the browser sends is dropped.
 */
export function cleanBrief(kind: BuildKind, input: unknown): Brief {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const out: Brief = {};
  for (const f of fieldsFor(kind)) {
    const v = raw[f.key];
    if (f.type === "roles") {
      const rows = typeof v === "string" ? parseRoles(v) : null;
      const kept = (rows ?? []).filter((r) => r.who.trim() || r.sees.trim() || r.does.trim() || r.account.trim());
      if (kept.length) out[f.key] = rolesValue(kept);
    } else if (f.type === "multi") {
      if (!Array.isArray(v)) continue;
      const picked = v.filter((x): x is string => typeof x === "string" && (f.options ?? []).includes(x));
      if (picked.length) out[f.key] = Array.from(new Set(picked));
    } else if (typeof v === "string") {
      const max = f.type === "long" ? 3000 : 300;
      const t = v.slice(0, max);
      if (f.type === "choice" && t && !(f.options ?? []).includes(t)) continue;
      if (t.trim()) out[f.key] = t;
    }
  }
  return out;
}

// -----------------------------------------------------------------
// The builder's own questions ("What else do you need to know?")
// -----------------------------------------------------------------

export interface BuildQuestion {
  id: string;
  question: string;
  why: string;
  type: "text" | "choice";
  choices: string[];
  answer: string;
}

export function cleanQuestions(input: unknown): BuildQuestion[] {
  if (!Array.isArray(input)) return [];
  const out: BuildQuestion[] = [];
  for (const q of input.slice(0, 20)) {
    if (!q || typeof q !== "object") continue;
    const r = q as Record<string, unknown>;
    const question = typeof r.question === "string" ? r.question.trim().slice(0, 300) : "";
    if (!question) continue;
    const choices = Array.isArray(r.choices) ? r.choices.filter((c): c is string => typeof c === "string" && !!c.trim()).map((c) => c.trim().slice(0, 120)).slice(0, 8) : [];
    out.push({
      id: typeof r.id === "string" && /^[a-z0-9-]{1,40}$/.test(r.id) ? r.id : `q${out.length + 1}`,
      question,
      why: typeof r.why === "string" ? r.why.trim().slice(0, 300) : "",
      type: r.type === "choice" && choices.length >= 2 ? "choice" : "text",
      choices,
      answer: typeof r.answer === "string" ? r.answer.slice(0, 2000) : "",
    });
  }
  return out;
}

export function unanswered(questions: BuildQuestion[]): BuildQuestion[] {
  return questions.filter((q) => !q.answer.trim());
}

/** What the status should be after a save, given the brief and questions. */
export function statusAfter(kind: BuildKind, brief: Brief, questions: BuildQuestion[], checked: boolean, current: BuildStatus): BuildStatus {
  if (current === "building" || current === "preview" || current === "live" || current === "failed" || current === "archived") return current;
  if (missingRequired(kind, brief).length || unanswered(questions).length) return questions.length || checked ? "needs_info" : "draft";
  return checked ? "ready" : "draft";
}

/** Turns a name into something safe for a web address or code folder. */
export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || "client"
  );
}
