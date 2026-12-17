import { missingRequired, parseRoles, valueText, type Brief, type RoleRow } from "@/lib/builder/brief";
import { connectorSpec, handbackBlock, type Connector } from "@/lib/builder/manual";
import { parseMetricSpecs, type MetricSpec } from "@/lib/builder/metrics";

/**
 * Phase 5: building a website + CRM in one app (with logins) with Claude
 * Code, one step at a time. First the brief is checked ("Check the
 * brief"), then a pack of nine prompts, each one pull request:
 * 0 Plan, 1 Foundation, 2 Public website, 3 CEO/manager area, 4 Teacher
 * (staff) area, 5 Student/parent (customer) area, 6 Payments and emails,
 * 7 Advatar connection, 8 Final check. Pure: the brief page builds it as
 * you type.
 */

export const APP_STEPS = ["app0", "app1", "app2", "app3", "app4", "app5", "app6", "app7", "app8"] as const;
export type AppStep = (typeof APP_STEPS)[number];

// -----------------------------------------------------------------
// Check the brief
// -----------------------------------------------------------------

export interface GateResult {
  ok: boolean;
  /** Must be fixed before the pack is made. */
  problems: string[];
  /** Worth a look, but don't block. */
  warnings: string[];
  roles: RoleRow[];
  metrics: MetricSpec[];
}

const OWNER = /\b(ceo|owner|director|founder|head|principal|admin)\b/i;
const PARENT = /\b(parent|guardian|carer|family)\b/i;
const EVERYTHING = /\beverything\b|\ball\b/i;
const CONTACT = /\b(phone|email|e-mail|address|contact)/i;
const NEGATED = /\b(never|not|no|without|except|hidden)\b/i;

export function checkAppBrief(brief: Brief): GateResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const missing = missingRequired("app", brief);
  if (missing.length) problems.push(`Fill in: ${missing.join(", ")}.`);

  const roles = (parseRoles(typeof brief.roles === "string" ? brief.roles : "") ?? []).filter((r) => r.who.trim());
  if (roles.length < 2) problems.push("Logins and roles needs at least two rows (e.g. the owner and the customers).");
  const seen = new Set<string>();
  for (const r of roles) {
    const name = r.who.trim();
    const k = name.toLowerCase();
    if (seen.has(k)) problems.push(`"${name}" is in the logins table twice.`);
    seen.add(k);
    const gaps = [!r.sees.trim() && "what they see", !r.does.trim() && "what they can do", !r.account.trim() && "how they get an account"].filter(Boolean);
    if (gaps.length) problems.push(`${name}: say ${gaps.join(", ")}.`);
  }
  if (roles.length && !roles.some((r) => OWNER.test(r.who) || EVERYTHING.test(r.sees))) {
    warnings.push("Nobody sees everything. Usually the owner (CEO) does, so someone can always fix things.");
  }

  const minors = /yes/i.test(valueText(brief.under_18));
  const safeguarding = valueText(brief.safeguarding);
  if (minors) {
    if (!roles.some((r) => PARENT.test(r.who))) problems.push("Some users are under 18, so add a Parent (or guardian) login: parents pay, give consent and see their children's progress.");
    if (safeguarding && !/consent/i.test(safeguarding)) problems.push("Some users are under 18: say how parents give consent in Safeguarding and privacy.");
    const staffSeeContacts = roles.filter((r) => /teacher|tutor|coach|staff|instructor/i.test(r.who) && CONTACT.test(r.sees) && !NEGATED.test(r.sees));
    for (const r of staffSeeContacts) warnings.push(`${r.who.trim()} can see contact details. With children involved, teachers usually shouldn't see a family's phone, email or address.`);
  }
  if (safeguarding && !/gdpr|privacy|data protection/i.test(safeguarding)) warnings.push("Safeguarding and privacy doesn't mention UK GDPR or privacy.");

  const features = Array.isArray(brief.features) ? brief.features : [];
  const metrics = parseMetricSpecs(valueText(brief.business_numbers));
  if (isFilledText(brief.business_numbers) && metrics.length === 0) problems.push("Business numbers: list the daily totals to send, e.g. \"Students enrolled, Fees collected (money)\".");
  const personal = valueText(brief.business_numbers).match(/\b(names?|emails?|phone numbers?|addresses?|dates? of birth)\b/i);
  if (personal) problems.push(`Business numbers must be totals only, never "${personal[0]}". Personal details stay in the client's app.`);
  if (features.some((f) => /stripe/i.test(f)) && /^no payments$/i.test(valueText(brief.payments))) problems.push('"Monthly fees by card (Stripe)" is ticked but Taking payments says No payments.');
  if (features.some((f) => /parent/i.test(f)) && !roles.some((r) => PARENT.test(r.who))) warnings.push('"Parent accounts" is ticked but there is no Parent row in Logins and roles.');
  if (features.some((f) => /arabic|right-to-left/i.test(f)) && !/arab|quran|rtl|right/i.test(valueText(brief.fonts))) warnings.push("Arabic right-to-left is ticked: name the Arabic or Quran font in Fonts (e.g. Amiri Quran, KFGQPC Uthmanic) or leave it to the builder.");

  return { ok: problems.length === 0, problems, warnings, roles, metrics };
}

function isFilledText(v: Brief[string] | undefined) {
  return valueText(v).length > 0;
}

// -----------------------------------------------------------------
// The prompt pack
// -----------------------------------------------------------------

export interface AppPackInput {
  name: string;
  clientName: string | null;
  /** The full build instruction from the brief (lib/builder/instruction.ts). */
  instruction: string;
  brief: Brief;
  repoName: string;
  origin: string | null;
  publicId: string;
}

export interface AppPhase {
  id: AppStep;
  n: number;
  title: string;
  /** One line for the step list. */
  short: string;
  prompt: string;
}

interface PhaseDef {
  title: string;
  short: string;
  read: string[];
  scope: string[];
  notTouch: string[];
  ticks: string[];
  sql?: boolean;
  stopForOk?: boolean;
}

const has = (brief: Brief, re: RegExp) => (Array.isArray(brief.features) ? brief.features : []).some((f) => re.test(f));

/** Roles grouped by the area of the app they use. */
function areas(roles: RoleRow[]) {
  const pick = (re: RegExp) => roles.filter((r) => re.test(r.who));
  const owners = pick(/\b(ceo|owner|director|founder|head|principal|admin|manager|office)\b/i);
  const staff = pick(/\b(teacher|tutor|coach|staff|instructor|trainer|therapist)\b/i);
  const customers = pick(/\b(student|pupil|parent|guardian|member|customer|client|learner|patient)\b/i);
  const named = (rs: RoleRow[], fallback: string) => (rs.length ? rs.map((r) => r.who.trim()).join(" and ") : fallback);
  return {
    owners: named(owners, "the owner and managers"),
    staff: named(staff, "staff"),
    customers: named(customers, "customers"),
  };
}

function phases(brief: Brief, roles: RoleRow[], metrics: MetricSpec[]): PhaseDef[] {
  const a = areas(roles);
  const quran = has(brief, /memoris|tajweed|quran/i);
  const rtl = has(brief, /arabic|right-to-left/i);
  const stripe = has(brief, /stripe|fees/i) || /stripe/i.test(valueText(brief.payments));
  const minors = /yes/i.test(valueText(brief.under_18));
  const rolesList = roles.map((r) => r.who.trim()).filter(Boolean).join(", ") || "the roles in BRIEF.md";

  return [
    {
      title: "Plan",
      short: "Claude Code reads the brief and writes PLAN.md. No app code yet.",
      read: ["The brief below, all of it."],
      scope: [
        "Save the brief below, word for word, as `BRIEF.md` in the repository root.",
        "Write `PLAN.md`: the pages of the public website; every logged-in screen for each role; the database tables with their columns; a table of who can read and change each table (one row per table, one column per role: " + rolesList + "); how accounts are made and invited; the outside services needed (Supabase, Vercel, Stripe, Zoom or Meet, email); the business numbers and how each is counted; risks and open questions for the client.",
        "Split the work into the nine steps of this pack (0 Plan to 8 Final check) and say what each step delivers.",
        "Start a Next.js project (App Router, TypeScript, Tailwind) with a README, so later steps have somewhere to build. No pages or database yet.",
      ],
      notTouch: ["No app code, database or login yet: this step is only the plan."],
      ticks: ["BRIEF.md is the brief, unchanged.", "PLAN.md has the who-can-see-what table for every table and role.", "Every open question for the client is listed at the end of PLAN.md."],
      stopForOk: true,
    },
    {
      title: "Foundation: logins, roles and security",
      short: "Supabase Auth, one role per person, row-level security for every role, test logins.",
      read: ["BRIEF.md and PLAN.md (as agreed)."],
      scope: [
        "Supabase Auth with email and password and password reset. A `profiles` table with each person's role (" + rolesList + "), set only by the server or an owner, never by the person themselves.",
        "Every table from PLAN.md with row-level security switched on and policies for each role exactly as the PLAN.md table says. Nobody sees more than their row of the Logins and roles table." + (minors ? " Children's records are only visible to their own parents, their own teachers and the owners." : ""),
        "Invites: the roles that invite others (see BRIEF.md) can send an invite email; the new person sets their own password.",
        "Middleware that sends each role to its own area after login and keeps them out of the others (also checked on the server, not just hidden).",
        "Put the SQL in `supabase/migrations/0001_….sql` onwards. Give me **PASTE** (all the SQL in one code block, safe to run twice) and **VERIFY** (one query returning one row per check, each OK or PROBLEM, including a check that RLS is on for every table).",
        "A seed script (or SQL) that makes one test login per role with a made-up name, and tell me how to run it. Never real people's details.",
        "Tests that prove each role can only read and change what PLAN.md allows (at least one allowed and one blocked check per role).",
        ...(rtl ? ["Set up right-to-left support now: `dir` on <html> per language, and logical CSS (margin-inline etc.) everywhere."] : []),
      ],
      notTouch: ["No public pages or role screens beyond a plain landing page for each role (they come in steps 2 to 5)."],
      ticks: ["RLS is on for every table, and VERIFY says OK for every check.", "A test login exists for each role and lands in its own area.", "A logged-in person can't reach another role's pages or data by typing the address."],
      sql: true,
    },
    {
      title: "Public website",
      short: "The pages visitors see, the free trial or enquiry form, search basics.",
      read: ["BRIEF.md (the website, look and feel, contact and search sections) and PLAN.md."],
      scope: [
        "Every public page in BRIEF.md, in the brand's colours, fonts and tone, phone first. Real wording from the brief; mark anything missing as [to come from the client].",
        "The main action from the brief (e.g. book a free trial) with its form. Each submission is saved in the database as an enquiry and shown in the staff area later.",
        ...(minors ? ["Forms ask for the parent's or guardian's details first; ask only the child's first name and age, nothing more."] : []),
        ...(rtl ? ["Arabic text right-to-left with a proper Arabic font" + (quran ? " and a Quran font for any ayah shown (e.g. Amiri Quran or KFGQPC Uthmanic Hafs)" : "") + ", self-hosted or from Google Fonts."] : []),
        "Search basics: page titles and descriptions, one H1 per page, alt text, sitemap.xml with public pages only, robots.txt that blocks the logged-in areas, Open Graph tags, JSON-LD.",
        "Privacy notice and cookie-free by default.",
      ],
      notTouch: ["Login, roles and security rules from step 1.", "The logged-in areas."],
      ticks: ["Every page in BRIEF.md exists and works on a phone.", "A test enquiry or trial booking is saved.", "Lighthouse accessibility and SEO are 90 or more on the home page."],
    },
    {
      title: `${a.owners} area`,
      short: "The CRM: enquiries, trials, enrolment, people, timetable and reports.",
      read: ["BRIEF.md (what the app does, logins and roles, enquiries and sign-ups) and PLAN.md."],
      scope: [
        `The logged-in area for ${a.owners}: a dashboard with today's numbers; enquiries moving through the stages in BRIEF.md; trial booking → enrolment; people (students, families, staff) with search; inviting and removing logins.`,
        ...(has(brief, /timetable/i) ? ["The timetable: classes with a teacher, students, a weekly time stored in UTC and shown in each person's own time zone (" + (valueText(brief.time_zones) || "several countries") + "), and a Zoom or Meet link per class."] : []),
        "Reports: the numbers in BRIEF.md over a chosen period.",
        "Money screens (prices, discounts, payments, staff pay) are visible only to the roles BRIEF.md allows; managers without money access never see them, also not through the database.",
        ...(minors ? ["DBS record per teacher (number, date, renewal) seen only by the owners, with a reminder before renewal."] : []),
      ],
      notTouch: ["Login and security rules (only add policies for new tables, following PLAN.md).", "The public website."],
      ticks: ["Each owner/manager role sees exactly what BRIEF.md says (test with each test login).", "An enquiry can go from the website form to enrolled.", "Times show correctly for two different time zones."],
      sql: true,
    },
    {
      title: `${a.staff} area`,
      short: "Own classes and students only: attendance, homework, progress, notes.",
      read: ["BRIEF.md and PLAN.md, the logins and roles table especially."],
      scope: [
        `The logged-in area for ${a.staff}: their own timetable and classes only, with the lesson link; their own students only.`,
        ...(has(brief, /attendance/i) ? ["Attendance per lesson (present, late, absent, excused)."] : []),
        ...(has(brief, /homework/i) ? ["Homework: set it, see what's handed in, mark it with feedback."] : []),
        ...(has(brief, /progress/i) ? ["Progress notes per lesson and a progress report per student per month."] : []),
        ...(quran ? ["Memorisation tracker: per student, which surah and ayah range was memorised or revised and when, rolled up by juz (all 30 juz and 114 surahs with ayah counts as fixed data); tajweed notes per lesson."] : []),
        ...(has(brief, /teacher hours|pay/i) ? ["Their own hours taught (from attendance), without pay rates unless BRIEF.md says they may see them."] : []),
        ...(minors ? ["They never see a family's phone, email or address: contact goes through messages in the app."] : []),
      ],
      notTouch: ["Other areas, except shared components.", "Security rules (only add policies for new tables)."],
      ticks: [`${a.staff} test login sees only their own classes and students.`, "They can't open another teacher's student by changing the address.", "Everything works on a phone."],
      sql: true,
    },
    {
      title: `${a.customers} area`,
      short: "Own timetable, lessons, homework, progress and payments.",
      read: ["BRIEF.md and PLAN.md."],
      scope: [
        `The logged-in area for ${a.customers}: their own timetable in their own time zone with join links, homework to hand in, feedback and progress${quran ? " (including the memorisation tracker)" : ""}, and their payments.`,
        ...(minors ? ["Parents see each of their own children (switch between them), give consent (recorded with date and time) and can add another child. Children's own logins, if any, show nothing about payments or other family members."] : []),
        "Their own details and password; a way to ask for their data or for it to be deleted (UK GDPR).",
      ],
      notTouch: ["Other areas.", "Security rules (only add policies for new tables)."],
      ticks: ["Each customer test login sees only their own (or their own children's) things.", ...(minors ? ["Consent is recorded before a child's first lesson."] : []), "Everything works on a phone."],
      sql: true,
    },
    {
      title: "Payments and emails",
      short: stripe ? "Stripe monthly fees, discounts, receipts, reminders and emails." : "Emails and reminders.",
      read: ["BRIEF.md (payments, automations) and PLAN.md."],
      scope: [
        ...(stripe
          ? [
              "Stripe: monthly subscriptions per student, created at enrolment" + (has(brief, /family/i) ? ", with family discounts (e.g. 10% off the second child) applied automatically" : "") + ". Stripe Checkout and the customer portal for card changes. A webhook (with signature check) updates payments in the database. Keys only in Vercel settings: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.",
              "Failed payment: email the payer and flag it for the owners.",
            ]
          : []),
        "Emails (e.g. Resend, key in `RESEND_API_KEY`): the automations in BRIEF.md, invites, trial confirmations and reminders (24 hours and 1 hour before, in the person's own time zone), receipts.",
        ...(has(brief, /teacher hours|pay/i) ? ["Teacher pay summary per month for the owners only, from hours taught."] : []),
      ],
      notTouch: ["Security rules (only add policies for new tables).", "Pages outside payments and emails, apart from adding links to them."],
      ticks: ["A test payment in Stripe test mode updates the app.", "Every email has a plain-text version and works on a phone.", "No key is in the code."],
      sql: true,
    },
    {
      title: "Advatar connection",
      short: "Tracker on public pages, enquiries to Advatar, daily business numbers, import.",
      read: ["The Advatar connection section below, and PLAN.md."],
      scope: [
        "Add the Advatar connection below, all six parts.",
        "Map the app's stages onto Advatar's: trial booked → booked, enrolled → won (send the first month's fee as a sale), not now → lost.",
        metrics.length ? `Business numbers: ${metrics.map((m) => m.key).join(", ")}, each counted as PLAN.md says.` : "Business numbers: the totals in BRIEF.md, each counted as PLAN.md says.",
        "A one-off import (a script or protected route) that sends every existing enquiry and customer with `sendLeads` (100 at a time, adult contact only, safe to repeat) and the business numbers for the past with the `days` form. Tell me how to run it.",
      ],
      notTouch: ["Anything that isn't the connection."],
      ticks: ["The tracker is on public pages and on none of the logged-in pages.", "`/api/advatar/ping` returns {\"ok\": true} once the settings are in Vercel.", "No child's details and no lesson details are ever sent."],
    },
    {
      title: "Final check",
      short: "Role-by-role security, phone, accessibility and speed. Fix what's found.",
      read: ["BRIEF.md, PLAN.md and the whole app."],
      scope: [
        "Security, role by role: log in as each test login and try to read and change other roles' and other people's data, through the pages and straight through Supabase with the anon key. Fix anything that leaks.",
        "Check every table has RLS and every API route checks the role on the server.",
        "Phone: every screen at 375px wide, no sideways scrolling.",
        "Accessibility: keyboard use, labels, contrast; Lighthouse 90+ on public pages.",
        "Speed: Lighthouse performance 90+ on the home page; images sized and lazy-loaded.",
        "Write `CHECKS.md`: what was tested per role and the result.",
      ],
      notTouch: ["No new features."],
      ticks: ["CHECKS.md shows every role tested, with nothing leaking.", "Lighthouse scores are in CHECKS.md.", "Build, lint, type checks and tests all pass."],
    },
  ];
}

function promptFor(i: number, def: PhaseDef, p: AppPackInput, gate: GateResult): string {
  const L: string[] = [];
  const who = p.clientName ? `${p.clientName}'s` : "a client's";
  L.push(`This repository (${p.repoName}) is ${who} new app: a public website and a CRM in one, with logins (${p.name}). We build it in nine steps, one pull request each. **This is step ${i} of 8: ${def.title}.** Do only this step.`);
  L.push("");
  L.push("## Read first");
  for (const r of def.read) L.push(`- ${r}`);
  if (i > 0) L.push("- The code as it is now on main (earlier steps are merged).");
  L.push("");
  L.push("## Do exactly this");
  def.scope.forEach((s, n) => L.push(`${n + 1}. ${s}`));
  L.push("");
  L.push("## Don't touch");
  for (const s of def.notTouch) L.push(`- ${s}`);
  L.push("- Never put keys or passwords in the code, a prompt or the chat; they go in Vercel settings. Never ask me for them.");
  if (def.sql) L.push("- For database changes, add new numbered files in supabase/migrations (never edit old ones) and give me **PASTE** and **VERIFY** SQL as code blocks in the chat. Don't connect to the database yourself.");
  L.push("");
  L.push("## Tick list (all true before you finish)");
  for (const t of def.ticks) L.push(`- [ ] ${t}`);
  L.push("- [ ] Install, then the project's build, lint, type checks and tests all pass (fix every error).");
  L.push("- [ ] UK English, phone first, accessible.");
  L.push("");
  L.push("## Finish");
  L.push(`Commit on a new branch \`step-${i}-${def.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}\`, push, open a pull request into main and give me its link. Then a short plain-English summary: what's done, what's still needed from the client, and the names (never the values) of any new Vercel settings.`);
  if (def.stopForOk) L.push("**Then stop and wait for my OK on PLAN.md before anything else.**");
  else L.push("Then stop: the next step comes in its own prompt.");
  if (i === 7 || i === 8) {
    L.push("");
    L.push("At the very end, print this hand-back block, filled in, exactly in this format (I paste it into the Advatar CRM):");
    L.push("");
    L.push(handbackBlock("app"));
  }
  if (i === 0) {
    L.push("");
    if (gate.roles.length) {
      L.push("## Logins and roles (from the brief)");
      L.push("| Who | Sees | Can do | How they get an account |");
      L.push("|---|---|---|---|");
      for (const r of gate.roles) L.push(`| ${[r.who, r.sees, r.does, r.account].map((x) => x.replace(/\|/g, "/").replace(/\n/g, " ").trim() || "—").join(" | ")} |`);
      L.push("");
    }
    L.push("## The brief (save as BRIEF.md)");
    L.push(p.instruction.trim());
  }
  if (i === 7) {
    L.push("");
    const connector: Connector = { origin: p.origin, publicId: p.publicId, role: "site", app: { metrics: gate.metrics } };
    L.push(connectorSpec(connector));
  }
  return L.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** The nine prompts, or none while the brief doesn't pass the check. */
export function appPack(p: AppPackInput): { gate: GateResult; phases: AppPhase[] } {
  const gate = checkAppBrief(p.brief);
  if (!gate.ok) return { gate, phases: [] };
  const defs = phases(p.brief, gate.roles, gate.metrics);
  return {
    gate,
    phases: defs.map((d, i) => ({ id: APP_STEPS[i], n: i, title: d.title, short: d.short, prompt: promptFor(i, d, p, gate) })),
  };
}

/** The step to do next: the first one not ticked. */
export function currentStep(done: readonly string[]): AppStep | null {
  return APP_STEPS.find((s) => !done.includes(s)) ?? null;
}
