/**
 * Manual mode (0078): the prompts the CEO pastes into Claude Code, the
 * settings to put into Vercel, and reading the hand-back block that
 * Claude Code prints at the end. Pure: no database, no server-only
 * imports, so the brief page can build the prompts as you type.
 */

export type Role = "site" | "crm";

export interface Connector {
  /** The Advatar CRM's own address, e.g. https://app.advatar.co.uk (null if unknown). */
  origin: string | null;
  /** The site's public ID for the tracker (site_…). */
  publicId: string;
  role: Role;
}

const WHAT: Record<Role, string> = { site: "website", crm: "CRM" };

export function ingestUrl(origin: string | null): string | null {
  return origin ? `${origin.replace(/\/$/, "")}/api/ingest/v1` : null;
}

export function trackerSrc(origin: string | null): string {
  return `${(origin ?? "https://app.advatar.co.uk").replace(/\/$/, "")}/t.js`;
}

/** The one line that goes in the <head> of every public page. */
export function trackerTag(origin: string | null, publicId: string): string {
  return `<script defer src="${trackerSrc(origin)}" data-site="${publicId}"></script>`;
}

/**
 * How a site or CRM reports to the Advatar CRM. The same wording goes
 * into build, change and connect prompts, so every site is wired the
 * same way and the automatic builder can take a manual site over later.
 */
export function connectorSpec(c: Connector): string {
  const lines: string[] = [];
  lines.push("## The Advatar connection (keep it working in every change)");
  lines.push(`This ${WHAT[c.role]} reports to the Advatar CRM (the marketing agency's system). It has ${c.role === "crm" ? "four" : "five"} parts:`);
  lines.push("");
  lines.push("1. **Visitor tracker.** Put this exactly in the <head> of " + (c.role === "crm" ? "the public pages only (e.g. an enquiry or booking page), never on logged-in screens; if there are no public pages, leave it out:" : "every page (the root layout):"));
  lines.push("   ```html");
  lines.push(`   ${trackerTag(c.origin, c.publicId)}`);
  lines.push("   ```");
  lines.push('   In Next.js use `next/script` with `strategy="afterInteractive"` and keep the `data-site` attribute. It sets no cookies and stores nothing on the visitor\'s device, so it needs no cookie banner. It counts page views (also in single-page navigation), time on page, scrolling, clicks, forms started and sent, and loading speed by itself.');
  lines.push('   Mark the main actions so they can be counted as goals: `data-advatar-goal="enquiry"` on the main contact or booking buttons, `"call"` on phone links, `"email"` on email links, and a short name of your own for anything else important (e.g. `"donate"`, `"book"`). For something that isn\'t a click (e.g. a booking confirmed in a widget), call `window.advatar?.goal("book")`.');
  lines.push('   Give each form a short name with `data-advatar-form="contact"` (or `"booking"`, `"newsletter"`…). On the page-not-found page (Next.js `app/not-found.tsx`) add `<meta name="advatar:404" />` so broken links show up.');
  lines.push("2. **Settings.** The hosting has two settings: `ADVATAR_INGEST_URL` and `ADVATAR_CLIENT_KEY`. Use them only in server-side code (API routes, server actions), never in the browser. Never print, log or commit the key, and never ask me for it. If they aren't set (e.g. on your machine), skip sending without breaking anything.");
  lines.push("3. **`lib/advatar.ts`** with `sendLead()`, `sendLeads()`, `sendLeadEvent()` and `sendHeartbeat()`. Every call sends the headers `Authorization: Bearer {ADVATAR_CLIENT_KEY}` and `Content-Type: application/json`:");
  lines.push('   - New lead: `POST {ADVATAR_INGEST_URL}/leads` with `{"external_id": "<your own unique id for the lead>", "name": "...", "email": "...", "phone": "...", "source": "<e.g. Website form, Instagram DM, Meta ads>", "utm_source": "...", "utm_medium": "...", "utm_campaign": "...", "page": "<page path>", "message": "...", "created_at": "<ISO time>", "status": "new|contacted|booked|won|lost", "stage": "<your own stage name>", "value": 0, "extra": {"<field>": "<value>"}}`. Only `external_id` is required. `extra` holds up to 30 short business fields of your own (text, numbers or true/false; under 4KB), e.g. `{"ring_size": "M", "budget": 2500}`. Sending the same `external_id` again updates the lead; where it first came from is kept.');
  lines.push("   - Where leads came from: when a visitor first lands with `utm_source`, `utm_medium` or `utm_campaign` in the address, keep them (sessionStorage, first visit wins) and send them with any lead they make, through hidden form fields.");
  lines.push('   - Many at once: `POST {ADVATAR_INGEST_URL}/leads/batch` with `{"leads": [ … up to 100 leads … ]}`. The answer lists how each one went.');
  lines.push('   - Status change or sale: `POST {ADVATAR_INGEST_URL}/leads/{external_id}/events` with `{"type": "status", "status": "contacted|booked|won|lost", "stage": "<your own stage name>"}` (send `stage` alone when only the stage name changed) or `{"type": "sale", "value": 250, "currency": "GBP"}`.');
  lines.push(`   - Heartbeat: \`POST {ADVATAR_INGEST_URL}/heartbeat\` with \`{"kind": "${c.role === "crm" ? "crm" : "website"}"}\`.`);
  lines.push("   - Never make a visitor wait for these or show them an error from them. Retry a failed send a few times in the background. Sending the same lead again is safe.");
  lines.push('4. **`GET /api/advatar/ping`**: calls `sendHeartbeat()` and returns `{"ok": true}` only if Advatar answered with a 2xx, otherwise `{"ok": false}`. Never return the key or error details. Add a daily Vercel cron for it in vercel.json (e.g. `"0 6 * * *"`). The Advatar CRM calls this route to check the connection.');
  if (c.role === "site") {
    lines.push('5. **Google verification.** When the setting `GOOGLE_SITE_VERIFICATION` is set, put `<meta name="google-site-verification" content="{its value}" />` in the <head> of every page (in Next.js: `verification: { google: process.env.GOOGLE_SITE_VERIFICATION }` in the root layout\'s metadata); leave it out when it isn\'t set. Then the site can be verified in Google Search Console by adding the setting in Vercel, with no code change.');
  }
  if (c.role === "crm") {
    lines.push("");
    lines.push("In the CRM:");
    lines.push("- Send every new lead with `sendLead`, every move to a new stage with a status event (map the CRM's own stages onto contacted, booked, won or lost, and send the stage's own name as `stage`), and every sale with its amount.");
    lines.push("- Add a quick **Add a lead** form for leads that arrive by Instagram or Facebook DM, WhatsApp, phone or walk-in: name, handle or phone, where they came from (a list: Instagram DM, Facebook DM, TikTok, WhatsApp, Phone, Walk-in, Referral, Other) and a note. It saves the lead and sends it with `sendLead` with that as `source`.");
    lines.push("- Nightly catch-up: `GET /api/advatar/sync` (protected by Vercel's `CRON_SECRET`) sends every lead created or changed in the last 48 hours with `sendLeads` (100 at a time), so nothing is missed if a send failed. Add a daily cron for it in vercel.json (e.g. `\"30 2 * * *\"`).");
    lines.push("- Each lead has its own page at a stable address (e.g. `/leads/{id}`), so the Advatar CRM can link straight to it.");
  } else {
    lines.push("");
    lines.push("On the website: every enquiry, contact, booking or sign-up form sends each submission with `sendLead` (from the server), as well as whatever else it does.");
  }
  return lines.join("\n");
}

function handbackBlock(role: Role): string {
  return [
    "```",
    "ADVATAR-HANDBACK",
    `role: ${role === "crm" ? "crm" : "website"}`,
    "site_url: <its live address if you know it, otherwise: add after Vercel>",
    "repo: https://github.com/<owner>/<name>",
    ...(role === "crm" ? ["lead_url: <the address of one lead's page, with {external_id} where the lead's id goes, e.g. https://…/leads/{external_id}>"] : []),
    "END",
    "```",
  ].join("\n");
}

function finishLines(role: Role): string[] {
  return [
    "Finish with:",
    "- a short plain-English summary of what you did, and anything still needed from the client (photos, wording, logins);",
    "- the names (never the values) of the settings I need to add in Vercel;",
    "- this hand-back block, filled in, exactly in this format (I paste it into the Advatar CRM):",
    "",
    handbackBlock(role),
  ];
}

export interface BuildPromptInput {
  role: Role;
  /** The full build instruction from the brief (lib/builder/instruction.ts). */
  instruction: string;
  templateName: string | null;
  templateRepo: string | null;
  needsDatabase: boolean;
  /** For a two-part build: the other part's role. */
  otherPart: Role | null;
  repoName: string;
  connector: Connector;
}

/** The prompt that builds a site or CRM from scratch in a new, empty repo. */
export function buildPrompt(p: BuildPromptInput): string {
  const what = WHAT[p.role];
  const lines: string[] = [];
  lines.push(`You're in a new, empty GitHub repository (${p.repoName}) made for an Advatar client's ${what}. Build the finished ${what} here, ready to put live on Vercel.`);
  if (p.otherPart) {
    lines.push(
      p.role === "crm"
        ? "This is the CRM half of a two-part build: the website is built separately, in its own repository. Build only the CRM here."
        : "This is the website half of a two-part build: the CRM is built separately, in its own repository. Build only the website here; its forms still send each enquiry through the Advatar connection."
    );
  }
  lines.push("");
  lines.push("## Steps");
  let n = 0;
  if (p.templateRepo) {
    lines.push(
      `${++n}. Bring in the template: clone https://github.com/${p.templateRepo} (\`--depth 1\`) into a temporary folder and copy everything except its .git folder into this repository. Keep its LICENSE; replace its README with a short one about this project. Commit: "Start from the ${p.templateName ?? "chosen"} template".`
    );
  } else {
    lines.push(`${++n}. Start a modern Next.js project (App Router, TypeScript) in this repository.`);
  }
  lines.push(`${++n}. Customise it, following the build instruction below.`);
  lines.push(`${++n}. Add the Advatar connection (below), so it reports to the Advatar CRM.`);
  if (p.needsDatabase) {
    lines.push(
      `${++n}. It has its own Supabase database. Use Supabase Auth for logins. Read \`NEXT_PUBLIC_SUPABASE_URL\` and \`NEXT_PUBLIC_SUPABASE_ANON_KEY\` (safe for the browser) and \`SUPABASE_SERVICE_ROLE_KEY\` (server only) from settings; never put values in the code. Put every database change (tables, security rules, starter data) in \`supabase/migrations/0001_<name>.sql\`, \`0002_…\` and so on, with row-level security on every table. Don't try to connect to the database yourself: I run the SQL in the Supabase SQL editor. So in the chat, give me two code blocks: **PASTE** (all the SQL in one block, safe to run twice) and **VERIFY** (one query that returns one row per check, each saying OK or PROBLEM).`
    );
  } else {
    lines.push(`${++n}. It has no database. If the template needs an account we don't have (a CMS, Shopify and so on), make it work without it and tell me.`);
  }
  lines.push(`${++n}. Install, then run the project's own build, lint and type checks. Fix every error until they all pass.`);
  lines.push(`${++n}. Commit with clear messages and push. Then open a pull request into main and give me its link, so I can press Merge (Vercel puts main live).`);
  lines.push(`${++n}. ${finishLines(p.role).join("\n")}`);
  lines.push("");
  lines.push(connectorSpec(p.connector));
  lines.push("");
  lines.push("## Build instruction");
  lines.push(p.instruction.trim());
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export interface ChangePromptInput {
  role: Role;
  name: string;
  clientName: string | null;
  liveUrl: string | null;
  summary: string | null;
  /** Earlier changes, newest first. */
  history: string[];
  request: string;
  /** null when we don't know (a linked site). */
  hasDatabase: boolean | null;
  connector: Connector;
}

/** A ready prompt for one change, to paste into Claude Code in the site's repo. */
export function changePrompt(p: ChangePromptInput): string {
  const what = WHAT[p.role];
  const lines: string[] = [];
  lines.push(`This repository is ${p.clientName ? `${p.clientName}'s` : "a client's"} live ${what} (${p.name}${p.liveUrl ? `, ${p.liveUrl}` : ""}). Make the one change below and keep everything else as it is.`);
  lines.push("");
  lines.push("## The change");
  lines.push(p.request.trim());
  if (p.summary?.trim()) {
    lines.push("");
    lines.push("## About it");
    lines.push(p.summary.trim());
  }
  if (p.history.length) {
    lines.push("");
    lines.push("## Earlier changes (newest first)");
    for (const h of p.history.slice(0, 10)) lines.push(`- ${h}`);
  }
  lines.push("");
  lines.push("## Rules");
  lines.push(`- Keep the Advatar connection working: the tracker tag (\`data-site="${p.connector.publicId}"\`), \`lib/advatar.ts\`, \`/api/advatar/ping\`${p.role === "crm" ? ", \`/api/advatar/sync\`" : ""} and their daily crons, the goal and form markers, and the ADVATAR_* settings. If the change adds a form, give it a \`data-advatar-form\` name and send its submissions with \`sendLead\`; mark new main buttons with \`data-advatar-goal\`. If any part of the connection below is missing, add it.`);
  lines.push("- Don't change any settings' values and never ask me for keys.");
  lines.push("- UK English. Phone first. Accessible. Keep page titles and descriptions good for search.");
  if (p.hasDatabase !== false) {
    lines.push(
      `- ${p.hasDatabase ? "For any database change" : "If the change needs a database change"}, add a new numbered file in supabase/migrations (never edit old ones), and give me **PASTE** and **VERIFY** SQL in the chat as code blocks for me to run in Supabase.`
    );
  }
  lines.push("- Run the project's build, lint and type checks and fix every error.");
  lines.push("- Commit, push, open a pull request into main and give me its link to merge.");
  lines.push('- End with one line that starts "WHAT CHANGED:", in plain English.');
  lines.push("");
  lines.push(connectorSpec(p.connector));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export interface ConnectPromptInput {
  role: Role;
  name: string;
  clientName: string | null;
  liveUrl: string | null;
  connector: Connector;
}

/** For a site that already exists: connect it without redesigning it. */
export function connectPrompt(p: ConnectPromptInput): string {
  const what = WHAT[p.role];
  const lines: string[] = [];
  lines.push(`This repository is ${p.clientName ? `${p.clientName}'s` : "a client's"} existing, live ${what} (${p.name}${p.liveUrl ? `, ${p.liveUrl}` : ""}). Connect it to the Advatar CRM without changing how it looks or what it says.`);
  lines.push("");
  lines.push("## Steps");
  lines.push("1. Read the project: its framework, its pages, and where its forms are handled.");
  lines.push("2. Add the Advatar connection (below).");
  if (p.role === "site") {
    lines.push(
      "3. Search basics: only add what's missing, and don't change any wording visitors see. A unique page title and meta description on every page, one main heading (H1) per page, alt text on images, sitemap.xml, a robots.txt that points to it, canonical tags, Open Graph tags for sharing, and JSON-LD structured data describing the organisation (Organization, NGO, LocalBusiness or a more specific type, whichever fits)."
    );
  } else {
    lines.push("3. Send the leads it already holds too: a one-off script or route that sends every existing lead with `sendLeads` (100 at a time; safe to repeat), and tell me how to run it.");
  }
  lines.push("4. Run the project's build, lint and type checks and fix every error.");
  lines.push("5. Commit, push, open a pull request into main and give me its link to merge.");
  lines.push(`6. ${finishLines(p.role).join("\n")}`);
  lines.push("");
  lines.push(connectorSpec(p.connector));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export interface EnvRow {
  name: string;
  /** A fixed value to copy, or null when it comes from somewhere else. */
  value: string | null;
  /** Where the value comes from, in plain words. */
  from: string;
  secret?: boolean;
}

/** The settings to add in Vercel for a manual or linked site. */
export function envRows(origin: string | null, needsDatabase: boolean, role: Role = "site"): EnvRow[] {
  const rows: EnvRow[] = [
    { name: "ADVATAR_INGEST_URL", value: ingestUrl(origin), from: "Copy it from here" },
    { name: "ADVATAR_CLIENT_KEY", value: null, from: "Press Make the key below: it's shown once", secret: true },
  ];
  if (role === "site") {
    rows.push({
      name: "GOOGLE_SITE_VERIFICATION",
      value: null,
      from: "Optional, only if Google Search Console asks to verify the site: Search Console → Add property → URL prefix → HTML tag, and copy just the content=\"…\" code",
    });
  }
  if (needsDatabase) {
    rows.push(
      { name: "NEXT_PUBLIC_SUPABASE_URL", value: null, from: "Supabase → Project Settings → API: the Project URL" },
      { name: "NEXT_PUBLIC_SUPABASE_ANON_KEY", value: null, from: "Supabase → Project Settings → API Keys: the anon (publishable) key" },
      { name: "SUPABASE_SERVICE_ROLE_KEY", value: null, from: "Supabase → Project Settings → API Keys: the service_role (secret) key", secret: true }
    );
  }
  return rows;
}

/** A web address typed or pasted in, as https://host[/path]; null if it isn't one. */
export function cleanSiteUrl(input: string, allowLocal = false): string | null {
  let s = input.trim().replace(/[)>.,;]+$/, "");
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (u.protocol !== "https:" && !(allowLocal && local && u.protocol === "http:")) return null;
  if (u.username || u.password) return null;
  if (!local && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return null;
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.protocol}//${u.host}${path}`;
}

/**
 * How to open one lead in the client's own CRM, e.g.
 * https://their-crm.vercel.app/leads/{external_id}. Without the
 * {external_id} placeholder the lead's id is added on the end.
 */
export function cleanLeadLink(input: string, allowLocal = false): string | null {
  const s = input.trim().replace(/[)>.,;]+$/, "");
  if (!s || s.length > 300) return null;
  let u: URL;
  try {
    u = new URL(s.split("{external_id}").join("x"));
  } catch {
    return null;
  }
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (u.protocol !== "https:" && !(allowLocal && local && u.protocol === "http:")) return null;
  if (u.username || u.password) return null;
  if (!local && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return null;
  return s;
}

/** A GitHub repository as https://github.com/owner/name; null if it isn't one. */
export function cleanRepoUrl(input: string): string | null {
  const s = input.trim().replace(/[)>.,;]+$/, "").replace(/\.git$/, "");
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})\/?$/) ?? s.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/);
  if (!m) return null;
  return `https://github.com/${m[1]}/${m[2]}`;
}

/** Reads Claude Code's hand-back block (or any text with site_url:/repo: lines). */
export function parseHandback(text: string, allowLocal = false): { siteUrl: string | null; repo: string | null; role: Role | null; leadUrl: string | null } {
  const field = (name: string) => {
    const m = text.match(new RegExp(`^\\s*[-*]?\\s*${name}\\s*:\\s*(.+?)\\s*$`, "im"));
    return m ? m[1].replace(/^[`<"']+|[`>"']+$/g, "") : null;
  };
  const site = field("site_url");
  const repo = field("repo");
  const role = field("role");
  const lead = field("lead_url");
  return {
    leadUrl: lead && !/^(none|n\/a|-)$/i.test(lead) ? cleanLeadLink(lead, allowLocal) : null,
    siteUrl: site ? cleanSiteUrl(site, allowLocal) : null,
    repo: repo ? cleanRepoUrl(repo) : null,
    role: role ? (/crm/i.test(role) ? "crm" : /web|site/i.test(role) ? "site" : null) : null,
  };
}

/** Where to paste the tracker on site builders we don't have the code for. */
export const NO_CODE_HELP: { name: string; where: string }[] = [
  { name: "Wix", where: "Settings → Custom code → Add custom code: paste it, choose All pages and Head, then Apply." },
  { name: "WordPress", where: "Install the free WPCode plugin → Code Snippets → Header & Footer: paste it in Header, then Save." },
  { name: "Squarespace", where: "Settings → Advanced → Code injection: paste it in Header, then Save." },
  { name: "Shopify", where: "Online Store → Themes → … → Edit code → theme.liquid: paste it just before </head>, then Save." },
  { name: "Webflow", where: "Site settings → Custom code → Head code: paste it, Save, then Publish." },
];
