import { connectorSpec, type Connector } from "@/lib/builder/manual";
/**
 * What the AI builder is asked to do in a session, and the checklist its
 * work is graded against. Pure: no database, no server-only imports.
 */

export const DB_ENV_NAMES = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "DATABASE_URL",
  "POSTGRES_URL",
];

const MOUNT = "/workspace/site";

/** How a site or CRM sends its leads to the Advatar CRM. */
export const CONNECTOR_SPEC = `## The Advatar connector (sending leads to the Advatar CRM)
The hosting has two settings: ADVATAR_INGEST_URL and ADVATAR_CLIENT_KEY. Use them only in server-side code (an API route, server action or serverless function), never in the browser, because the key is secret. If they aren't set, skip sending without breaking anything.
- New lead: POST {ADVATAR_INGEST_URL}/leads with headers "Authorization: Bearer {ADVATAR_CLIENT_KEY}" and "Content-Type: application/json", body:
  {"external_id": "<your own unique id for the lead>", "name": "...", "email": "...", "phone": "...", "source": "<e.g. Website form, Meta ads>", "utm_source": "...", "utm_medium": "...", "utm_campaign": "...", "page": "<page path>", "message": "...", "created_at": "<ISO time>"}
  Only external_id is required. Pass on the utm_* values from the visitor's landing URL (keep them from the first page they landed on).
- Status change or sale: POST {ADVATAR_INGEST_URL}/leads/{external_id}/events with the same headers, body {"type": "status", "status": "contacted|booked|won|lost"} or {"type": "sale", "value": 250, "currency": "GBP"}.
- Put this in one small module (e.g. lib/advatar.ts) with sendLead() and sendLeadEvent(). Never make the visitor wait for it or show them an error from it; retry a failed send a few times in the background.`;

export interface BuildTaskInput {
  role: "site" | "crm";
  templateName: string;
  templateRepo: string;
  branch: string;
  /** True when this session continues an earlier attempt on the same branch. */
  continuing: boolean;
  needsDatabase: boolean;
  instruction: string;
  /** What went wrong last time (e.g. the end of a failed build log). */
  retryNote: string | null;
  /** For a two-part build: the other part's role. */
  otherPart: "site" | "crm" | null;
  /** The full connection (tracker + leads) when the site's public ID is known (0078+). */
  connector?: Connector | null;
}

export function buildTask(t: BuildTaskInput): string {
  const what = t.role === "crm" ? "CRM" : "website";
  const lines: string[] = [];
  lines.push(`Build the client's ${what} in the code store at ${MOUNT}, starting from the ${t.templateName} template, and push it to the branch \`${t.branch}\`.`);
  if (t.otherPart) {
    lines.push(
      t.role === "crm"
        ? "This is the CRM half of a two-part build: the website is built separately. Build only the CRM here."
        : "This is the website half of a two-part build: the CRM is built separately. Build only the website here; its enquiry forms still send each lead to the Advatar connector."
    );
  }
  lines.push("");
  lines.push("Steps (start every command with `cd " + MOUNT + " &&`):");
  if (t.continuing) {
    lines.push(`1. You are on \`${t.branch}\`, which already has earlier work. Carry on from it; don't start again.`);
  } else {
    lines.push(`1. Create the branch: \`cd ${MOUNT} && git checkout -b ${t.branch}\`.`);
    lines.push(
      `2. Bring in the template: \`git clone --depth 1 https://github.com/${t.templateRepo} /tmp/template\`, then copy everything except its .git folder into ${MOUNT} (replace the starter README; keep the template's LICENSE). Commit: "Start from the ${t.templateName} template".`
    );
  }
  lines.push(`${t.continuing ? 2 : 3}. Customise it, following the build instruction below.`);
  lines.push(`${t.continuing ? 3 : 4}. Install and run the build with the template's own scripts. Fix every error until it passes.`);
  if (t.needsDatabase) {
    lines.push(
      `${t.continuing ? 4 : 5}. It has its own Supabase database. The hosting already has these settings: ${DB_ENV_NAMES.join(", ")}. Use them by name; never put values in the code. Put every database change (tables, security rules, starter data) in supabase/migrations/<number>_<name>.sql as plain SQL, safe to run once, in name order. Advatar runs them on the database after you push; don't try to connect to it yourself. If the template uses another login service that needs an account we don't have (e.g. Clerk), switch it to Supabase Auth.`
    );
  } else {
    lines.push(
      `${t.continuing ? 4 : 5}. It has no database. If the template needs an account we don't have (e.g. a CMS or Shopify), make the site work without it and list it in your summary.`
    );
  }
  lines.push(`${t.continuing ? 5 : 6}. Commit with clear messages and push: \`git push -u origin ${t.branch}\`. Never push to main.`);
  lines.push(`${t.continuing ? 6 : 7}. End with a short plain-English summary: what you built, and anything still needed from the client.`);
  if (t.retryNote?.trim()) {
    lines.push("");
    lines.push("## What went wrong last time (fix this first)");
    lines.push(t.retryNote.trim().slice(0, 6000));
  }
  lines.push("");
  lines.push(t.connector ? connectorSpec(t.connector) : CONNECTOR_SPEC);
  lines.push("");
  lines.push("## Build instruction");
  lines.push(t.instruction.trim());
  return lines.join("\n");
}

export interface EditTaskInput {
  /** The full connection (tracker + leads) when the site's public ID is known (0078+). */
  connector?: Connector | null;
  role: "site" | "crm";
  baseBranch: string;
  branch: string;
  continuing: boolean;
  needsDatabase: boolean;
  request: string;
  /** Recent changes, oldest first, so the builder knows the history. */
  history: string[];
  brief: string;
  retryNote: string | null;
}

export function editTask(t: EditTaskInput): string {
  const what = t.role === "crm" ? "CRM" : "website";
  const lines: string[] = [];
  lines.push(`Make this change to the client's ${what} in the code store at ${MOUNT}, and push it to the branch \`${t.branch}\`.`);
  lines.push("");
  lines.push("## The change, in the business owner's words");
  lines.push(t.request.trim());
  lines.push("");
  lines.push("Steps (start every command with `cd " + MOUNT + " &&`):");
  lines.push(
    t.continuing
      ? `1. You are on \`${t.branch}\`, which already has earlier work on this change. Carry on from it.`
      : `1. You start on \`${t.baseBranch}\` (the latest version). Create the branch: \`git checkout -b ${t.branch}\`.`
  );
  lines.push("2. Make the change, and only the change: keep everything else as it is. If the request is unclear, make the most sensible reading of it and say what you assumed.");
  lines.push("3. Install and run the build. Fix every error until it passes.");
  if (t.needsDatabase) lines.push("4. Database changes go in a new supabase/migrations/<number>_<name>.sql file (plain SQL, safe to run once). Never edit an existing migration.");
  lines.push(`${t.needsDatabase ? 5 : 4}. Commit and push: \`git push -u origin ${t.branch}\`. Never push to main.`);
  lines.push(`${t.needsDatabase ? 6 : 5}. End with two or three plain-English sentences on what you changed.`);
  if (t.history.length) {
    lines.push("");
    lines.push("## Earlier changes (for context)");
    for (const h of t.history.slice(-8)) lines.push(`- ${h.slice(0, 300)}`);
  }
  if (t.retryNote?.trim()) {
    lines.push("");
    lines.push("## What went wrong last time (fix this first)");
    lines.push(t.retryNote.trim().slice(0, 6000));
  }
  lines.push("");
  lines.push(t.connector ? connectorSpec(t.connector) : CONNECTOR_SPEC);
  lines.push("");
  lines.push("## The original brief (for context)");
  lines.push(t.brief.trim().slice(0, 12000));
  return lines.join("\n");
}

export function editRubric(t: { branch: string; request: string }): string {
  return `# Checklist for this change
- The branch \`${t.branch}\` is pushed to origin with the change committed (main is untouched).
- The change asked for is made: ${t.request.trim().slice(0, 400).replace(/\n+/g, " ")}
- Nothing else about the site changed unless the request needed it.
- The project installs and its build script finishes with no errors.
- It still works on a phone.
- No passwords, keys or tokens appear anywhere in the code.
`;
}

export function buildRubric(t: { role: "site" | "crm"; branch: string; needsDatabase: boolean }): string {
  const rows = [
    `The branch \`${t.branch}\` is pushed to origin and has the work committed on it (main is untouched).`,
    "The project installs and its build script finishes with no errors.",
    "Every page, section and feature the brief asks for exists.",
    "All visible text is real copy written from the brief: no lorem ipsum, placeholder names, invented reviews, prices or numbers.",
    "The brand colours, fonts and logo from the brief are applied wherever the brief gives them.",
    "It works on a phone: no sideways scrolling, readable text, tappable buttons.",
    "No passwords, keys or tokens appear anywhere in the code.",
    "The template's licence file is still there.",
  ];
  if (t.role === "site") rows.push("Every enquiry form works, shows a clear thank-you, and sends the lead to the Advatar connector from server-side code, as the connector section describes.");
  if (t.role === "crm") rows.push("Logins and roles match the brief, and each role sees only what the brief allows.");
  if (t.role === "crm") rows.push("Every new lead, status change and sale is sent to the Advatar connector from server-side code, as the connector section describes.");
  if (t.needsDatabase) rows.push("Every database change is in supabase/migrations as plain .sql files, in order.");
  return `# Checklist for this build\n${rows.map((r) => `- ${r}`).join("\n")}\n`;
}

export function branchFor(kind: "build" | "edit", attempt: number, stamp = Date.now()): string {
  return kind === "build" ? `advatar/build-${attempt}` : `advatar/edit-${stamp.toString(36)}`;
}

/** Names for the code store and the Vercel site. */
export function repoName(slug: string, role: "site" | "crm"): string {
  return `${slug}-${role === "crm" ? "crm" : "site"}`.slice(0, 90);
}
