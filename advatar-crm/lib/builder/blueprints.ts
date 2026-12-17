import { isFilled, rolesValue, type Brief, type RoleRow } from "@/lib/builder/brief";

/**
 * Blueprints for "Website + CRM in one app" builds (Phase 5). A blueprint
 * is a tried starting point: it only ever fills boxes that are empty, so
 * nothing typed is lost, and every value can be changed afterwards.
 */

export type BlueprintId = "school" | "quran";

export const BLUEPRINTS: { id: BlueprintId; label: string; blurb: string }[] = [
  { id: "school", label: "Online school", blurb: "Classes on Zoom or Meet, a timetable across time zones, homework, progress and monthly fees." },
  { id: "quran", label: "Online Quran school", blurb: "The online school plus a memorisation tracker by surah, ayah and juz, tajweed notes and Arabic right-to-left." },
];

/** The blueprint a brief's "Blueprint" choice points at, if any. */
export function blueprintOf(choice: string | string[] | undefined): BlueprintId | null {
  if (choice === "Online school") return "school";
  if (choice === "Online Quran school") return "quran";
  return null;
}

export const SCHOOL_ROLES: RoleRow[] = [
  {
    who: "CEO",
    sees: "Everything, including money: fees, payments, teacher pay and every report",
    does: "Everything: run the school, change prices and discounts, add or remove managers and teachers, export data",
    account: "Made first, when the app is set up",
  },
  {
    who: "Manager",
    sees: "Everything except the money settings and teacher pay",
    does: "Manage enquiries and trials, enrol students, build the timetable, assign teachers, send messages, see reports",
    account: "The CEO invites them by email",
  },
  {
    who: "Teacher",
    sees: "Only their own classes and students (never a family's phone, email or address)",
    does: "Take attendance, set and mark homework, record progress, write lesson notes",
    account: "The CEO or a manager invites them by email",
  },
  {
    who: "Student",
    sees: "Their own timetable, lesson links, homework, progress and payments",
    does: "Join lessons, hand in homework, see feedback, pay fees (adults only)",
    account: "Made when they enrol; they get an email to set a password",
  },
  {
    who: "Parent",
    sees: "Their own children: timetable, attendance, homework, progress and payments",
    does: "Pay fees, give consent, message the school, add a brother or sister",
    account: "Made when their child enrols (needed for anyone under 18)",
  },
];

const SCHOOL_FEATURES = [
  "Public website with free trial booking",
  "Timetable across time zones",
  "Zoom / Google Meet links per class",
  "Attendance",
  "Homework (set, hand in, mark)",
  "Progress reports",
  "Trial lesson → enrolment",
  "Monthly fees by card (Stripe)",
  "Family discounts",
  "Teacher hours and pay",
  "Parent accounts",
  "Emails and reminders",
];

const QURAN_FEATURES = [
  ...SCHOOL_FEATURES,
  "Memorisation tracker (surah, ayah, juz)",
  "Tajweed notes per lesson",
  "Arabic right-to-left with a Quran font",
  "Certificates",
];

const SAFEGUARDING =
  "Parents give consent before a child's first lesson, and it is recorded with the date. " +
  "Teachers never see a family's phone number, email or address; all contact goes through the app. " +
  "Each teacher's DBS check (number, date, renewal date) is recorded and only the CEO and managers can see it. " +
  "Lessons for under-18s are not recorded unless the parent has agreed. " +
  "The app follows UK GDPR: a clear privacy notice, the least data needed, families can ask for their data or for it to be deleted, and data is kept in the UK or EU.";

const NUMBERS =
  "trial_lessons_booked (count), students_enrolled (count), active_students (count), lessons_taught (count), " +
  "attendance_rate (percent), fees_collected (money, GBP), teacher_hours (hours)";

function common(id: BlueprintId): Brief {
  const quran = id === "quran";
  return {
    blueprint: quran ? "Online Quran school" : "Online school",
    pitch: quran ? "Online Quran classes for children and adults, live with qualified teachers" : "Live online classes for children and adults, with qualified teachers",
    services: quran
      ? "Qaida (learning to read)\nTajweed\nHifz (memorisation)\nIslamic studies\nOne-to-one and small-group classes, monthly fees"
      : "One-to-one classes\nSmall-group classes\nMonthly fees, family discounts",
    customers: "Families with children aged 5–16, and adults, in the UK and around the world. Parents book and pay for children.",
    area: "Online, worldwide",
    pages: ["Home", "About", "Courses / classes", "Team / teachers", "Pricing", "Free trial", "Reviews", "FAQ", "Contact"],
    main_action: "Book online",
    form_fields: "Parent's name, email, phone, child's first name and age, level, preferred days and times, time zone",
    booking: "Build booking in",
    payments: "Stripe",
    features: quran ? QURAN_FEATURES : SCHOOL_FEATURES,
    under_18: "Yes, some are under 18",
    time_zones: "UK, Europe, US, Canada, Australia",
    safeguarding: SAFEGUARDING,
    business_numbers: NUMBERS,
    roles: rolesValue(SCHOOL_ROLES),
    ...(quran ? { fonts: "The brand's own font for English; Amiri for Arabic text and Amiri Quran (or KFGQPC Uthmanic Hafs) for ayat" } : {}),
    stages: "New enquiry → Trial booked → Trial done → Enrolled / Not now",
    lead_fields: "Parent's (or adult student's) name, email and phone; the student's first name and age; level; preferred days and times; time zone",
    lead_sources: ["Website form", "Meta ads", "Referrals", "WhatsApp"],
    automations: "Trial booking confirmation and reminder 24 hours and 1 hour before. Follow-up after the trial. Monthly payment receipts and a reminder if a payment fails. Homework reminders.",
    reports: "Trials booked, trial-to-enrolment rate, active students, lessons taught, attendance, fees collected, teacher hours",
    integrations: "Stripe, Zoom, Google Meet",
  };
}

/** The blueprint's values. */
export function blueprintBrief(id: BlueprintId): Brief {
  return common(id);
}

/**
 * Fills only the empty boxes. Returns the new brief and the keys it filled,
 * so the page can say what came from the blueprint.
 */
export function fillBlanks(brief: Brief, extra: Brief): { brief: Brief; filled: string[] } {
  const out: Brief = { ...brief };
  const filled: string[] = [];
  for (const [k, v] of Object.entries(extra)) {
    if (isFilled(out[k]) || !isFilled(v)) continue;
    out[k] = v;
    filled.push(k);
  }
  return { brief: out, filled };
}
