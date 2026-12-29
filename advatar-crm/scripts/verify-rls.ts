/**
 * Phase 11 — the actual "attempt select/insert/update/delete as each
 * role and confirm the gaps named in the request don't exist" script.
 *
 * This is Supabase's documented "run as user" technique done through
 * the real client libraries rather than the SQL editor's `set local
 * request.jwt.claims` trick (see supabase/RLS_TESTING.md for that
 * version, useful for a one-off manual check) — it signs in as each
 * of the four real test accounts with the ANON key, exactly the way
 * the deployed app itself authenticates, and runs the same
 * `@supabase/supabase-js` calls the app's own code uses. That matters
 * here specifically because it exercises the actual RLS policies
 * under a real authenticated session, not a service-role bypass.
 *
 * Run with: `npm run verify:rls` (after `npm run seed:test-accounts`).
 * Exits non-zero if anything fails — safe to wire into CI once this
 * project has a CI pipeline and a real (ideally disposable/staging)
 * Supabase project to run against.
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/types";
import { TEST_EMAILS, TEST_PASSWORD } from "./seed-test-accounts";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const ACME_CLIENT_ID = "00000000-0000-0000-0000-0000000000a1";
const BETA_CLIENT_ID = "00000000-0000-0000-0000-0000000000b2";

type Result = { name: string; pass: boolean; detail?: string };
const results: Result[] = [];

function record(name: string, pass: boolean, detail?: string) {
  results.push({ name, pass, detail });
  console.log(`${pass ? "✅ PASS" : "❌ FAIL"} — ${name}${detail ? ` (${detail})` : ""}`);
}

/** Asserts a select came back with exactly zero rows — "never receives". */
function expectEmpty(name: string, data: unknown[] | null, error: { message: string } | null) {
  if (error) {
    // An explicit error (rather than a silently empty result) is also
    // an acceptable way for "never receives" to hold — e.g. a
    // `.single()`/`.maybeSingle()` variant, or a table with no SELECT
    // policy at all sometimes surfacing as a permission error
    // depending on grants. Either shape counts as "got nothing."
    record(name, true, `denied with error: ${error.message}`);
    return;
  }
  record(name, (data?.length ?? 0) === 0, `${data?.length ?? 0} row(s) returned`);
}

/** Asserts a select's rows are exactly the expected id set — no more, no less. */
function expectExactIds(name: string, data: { id: string }[] | null, expectedIds: string[]) {
  const gotIds = (data ?? []).map((r) => r.id).sort();
  const wantIds = [...expectedIds].sort();
  const pass = JSON.stringify(gotIds) === JSON.stringify(wantIds);
  record(name, pass, pass ? undefined : `got [${gotIds.join(", ")}], wanted [${wantIds.join(", ")}]`);
}

function expectAtLeastOne(name: string, data: unknown[] | null) {
  record(name, (data?.length ?? 0) >= 1, `${data?.length ?? 0} row(s) returned`);
}

/** Asserts a write (insert/update/delete) was rejected — either an error, or 0 affected rows. */
function expectRejected(name: string, data: unknown[] | null, error: { message: string } | null) {
  if (error) {
    record(name, true, `rejected with error: ${error.message}`);
    return;
  }
  record(name, (data?.length ?? 0) === 0, (data?.length ?? 0) === 0 ? "0 rows affected" : `${data!.length} row(s) affected — should have been 0`);
}

async function signInAs(email: string): Promise<SupabaseClient<Database>> {
  const client = createClient<Database>(SUPABASE_URL!, ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  if (error) throw new Error(`Could not sign in as ${email}: ${error.message}. Did you run "npm run seed:test-accounts" first?`);
  return client;
}

async function verifyVideographer() {
  console.log("\n--- videographer (assigned to Acme Co only) ---");
  const sb = await signInAs(TEST_EMAILS.videographer);

  const { data: allClients } = await sb.from("clients").select("id");
  expectExactIds("clients: sees only assigned client (Acme, not Beta)", allClients, [ACME_CLIENT_ID]);

  const { data: betaDirect } = await sb.from("clients").select("id").eq("id", BETA_CLIENT_ID);
  expectEmpty("clients: cannot fetch unassigned client by id (Beta)", betaDirect, null);

  const { data: invoices, error: invErr } = await sb.from("invoices").select("id");
  expectEmpty("invoices: never receives any invoices", invoices, invErr);

  const { data: payments, error: payErr } = await sb.from("payments").select("id, staff_id");
  expectEmpty("payments: never receives another staff member's payments (has none of their own)", payments, payErr);

  const { data: finance, error: finErr } = await sb.from("client_finance").select("client_id, monthly_value");
  expectEmpty("client_finance: never receives monthly_value on any client row", finance, finErr);

  const { data: betaPlanner } = await sb.from("planners").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("planners: cannot see unassigned client's plan even though it's published", betaPlanner, null);

  const { data: betaDocs } = await sb.from("documents").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("documents: cannot see unassigned client's documents", betaDocs, null);

  const { data: betaThreads } = await sb.from("message_threads").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("message_threads: cannot see unassigned client's thread", betaThreads, null);

  // Positive controls — proves the above are real narrowing, not RLS
  // accidentally blocking everything for this role.
  const { data: acmeDocs } = await sb.from("documents").select("id").eq("client_id", ACME_CLIENT_ID);
  expectAtLeastOne("documents: DOES see assigned client's documents (positive control)", acmeDocs);
  const { data: acmePlanner } = await sb.from("planners").select("id").eq("client_id", ACME_CLIENT_ID);
  expectAtLeastOne("planners: DOES see assigned client's plan, even in draft (positive control)", acmePlanner);
}

async function verifyClient() {
  console.log("\n--- client (linked to Acme Co) ---");
  const sb = await signInAs(TEST_EMAILS.client);

  const { data: allClients } = await sb.from("clients").select("id");
  expectExactIds("clients: sees only their own client row (Acme, not Beta)", allClients, [ACME_CLIENT_ID]);

  const { data: betaDirect } = await sb.from("clients").select("id").eq("id", BETA_CLIENT_ID);
  expectEmpty("clients: cannot fetch another client's row by id (Beta)", betaDirect, null);

  const { data: ownDraft } = await sb.from("planners").select("id").eq("client_id", ACME_CLIENT_ID);
  expectEmpty("planners: never receives a draft planner, even their own", ownDraft, null);

  const { data: betaPlanner } = await sb.from("planners").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("planners: cannot see another client's plan, even published", betaPlanner, null);

  const { data: invoices, error: invErr } = await sb.from("invoices").select("id");
  expectEmpty("invoices: never receives anything staff-only (invoices)", invoices, invErr);

  const { data: finance, error: finErr } = await sb.from("client_finance").select("client_id");
  expectEmpty("client_finance: never receives anything staff-only (client_finance)", finance, finErr);

  const { data: clientStaff, error: csErr } = await sb.from("client_staff").select("client_id");
  expectEmpty("client_staff: never receives anything staff-only (client_staff)", clientStaff, csErr);

  const { data: fathom, error: fathomErr } = await sb.from("fathom_calls").select("id");
  expectEmpty("fathom_calls: never receives anything staff-only (fathom_calls)", fathom, fathomErr);

  const { data: payments, error: payErr } = await sb.from("payments").select("id");
  expectEmpty("payments: never receives anything staff-only (payments)", payments, payErr);

  const { data: betaDocs } = await sb.from("documents").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("documents: cannot see another client's documents", betaDocs, null);

  const { data: betaThreads } = await sb.from("message_threads").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("message_threads: cannot see another client's thread", betaThreads, null);

  // Writes that must be rejected outright.
  const { data: insertClient, error: insertClientErr } = await sb
    .from("clients")
    .insert({ name: "Rogue client row" })
    .select("id");
  expectRejected("clients: cannot insert a new client row", insertClient, insertClientErr);

  const { data: insertInvoice, error: insertInvoiceErr } = await sb
    .from("invoices")
    .insert({ client_id: ACME_CLIENT_ID, amount: 1 })
    .select("id");
  expectRejected("invoices: cannot insert an invoice", insertInvoice, insertInvoiceErr);

  // Beta's messages must stay untouched by an Acme client's update.
  const { data: betaThread } = await sb.from("message_threads").select("id").eq("client_id", BETA_CLIENT_ID).maybeSingle();
  if (betaThread) {
    const { data: markRead, error: markReadErr } = await sb
      .from("messages")
      .update({ read: true })
      .eq("thread_id", betaThread.id)
      .select("id");
    expectRejected("messages: cannot mark another client's thread read (thread invisible to them anyway)", markRead, markReadErr);
  }

  // Column-lock trigger (0007_messaging.sql): even on THEIR OWN
  // thread, only `read` may change.
  const { data: ownThread } = await sb.from("message_threads").select("id").eq("client_id", ACME_CLIENT_ID).maybeSingle();
  if (ownThread) {
    const { data: ownMessages } = await sb.from("messages").select("id").eq("thread_id", ownThread.id).limit(1);
    if (ownMessages?.[0]) {
      const { data: tamper, error: tamperErr } = await sb
        .from("messages")
        .update({ body: "tampered by test-client" })
        .eq("id", ownMessages[0].id)
        .select("id");
      expectRejected("messages: cannot rewrite a message body, even in their own thread (column-lock trigger)", tamper, tamperErr);
    }
  }
}

async function verifyStaff() {
  console.log("\n--- staff ---");
  const sb = await signInAs(TEST_EMAILS.staff);

  const { data: invoices, error: invErr } = await sb.from("invoices").select("id");
  expectEmpty("invoices: staff never receives invoices", invoices, invErr);

  const { data: payments, error: payErr } = await sb.from("payments").select("id, staff_id");
  const { data: me } = await sb.auth.getUser();
  const onlyOwn = (payments ?? []).every((p) => p.staff_id === me.user?.id);
  record(
    "payments: staff never receives other staff's payments",
    onlyOwn,
    `${payments?.length ?? 0} row(s), all own: ${onlyOwn}${payErr ? `, error: ${payErr.message}` : ""}`
  );

  // Positive controls.
  const { data: allClients } = await sb.from("clients").select("id");
  expectExactIds("clients: DOES see every client (positive control)", allClients, [ACME_CLIENT_ID, BETA_CLIENT_ID]);
}

async function verifyCeo() {
  console.log("\n--- ceo (positive controls — should see everything) ---");
  const sb = await signInAs(TEST_EMAILS.ceo);

  const { data: allClients } = await sb.from("clients").select("id");
  expectExactIds("clients: ceo sees every client", allClients, [ACME_CLIENT_ID, BETA_CLIENT_ID]);

  const { data: finance } = await sb.from("client_finance").select("client_id");
  record("client_finance: ceo sees both clients' monthly_value", (finance?.length ?? 0) === 2, `${finance?.length ?? 0} row(s)`);

  const { data: invoices } = await sb.from("invoices").select("id");
  expectAtLeastOne("invoices: ceo sees invoices", invoices);

  const { data: payments } = await sb.from("payments").select("id");
  record("payments: ceo sees every staff member's payments", (payments?.length ?? 0) >= 2, `${payments?.length ?? 0} row(s)`);

  // Regression test for 0009_payments_staff_role_check.sql: a client
  // profile id must be rejected as a payments.staff_id, even for ceo.
  const { data: clientProfile } = await sb.from("profiles").select("id").eq("full_name", "Test Client").maybeSingle();
  if (clientProfile) {
    const { data: badPayment, error: badPaymentErr } = await sb
      .from("payments")
      .insert({ staff_id: clientProfile.id, amount: 1, paid_on: new Date().toISOString().slice(0, 10) })
      .select("id");
    expectRejected(
      "payments: staff_id must be a staff/videographer profile, even for ceo (0009 trigger)",
      badPayment,
      badPaymentErr
    );
  }
}

/** 0088: The System. Clients and videographers must not reach past what's theirs. */
async function verifySystem() {
  console.log("\n--- The System (0088) ---");
  const tables = ["system_settings", "system_stages", "system_steps", "client_systems", "client_stage_runs", "client_steps"];
  // The generated types don't know these tables yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of tables) {
    const { data, error } = await client.from(t).select("*").limit(5);
    expectEmpty(`${t}: a client never receives any`, data, error);
  }
  const all = await client.rpc("system_refresh_all");
  record("system_refresh_all: refused for a client", Boolean(all.error), all.error?.message);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const video = (await signInAs(TEST_EMAILS.videographer)) as any;
  const early = await video.from("client_stage_runs").select("id").lt("stage_id", 5);
  expectEmpty("client_stage_runs: a videographer never sees the sales stages", early.data, early.error);
  const beta = await video.from("client_steps").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("client_steps: a videographer never sees another client's", beta.data, beta.error);
  const words = await video.from("system_steps").update({ must: false }).neq("position", -1).select("id");
  expectRejected("system_steps: a videographer can't change the steps", words.data, words.error);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  const direct = await staff.from("client_steps").update({ done_at: new Date().toISOString() }).neq("stage_id", 0).select("id");
  expectRejected("client_steps: staff can't tick around the rules", direct.data, direct.error);
  const skip = await staff.rpc("system_skip", { p_step: BETA_CLIENT_ID, p_reason: "testing" });
  record("system_skip: refused for staff", /CEO/.test(skip.error?.message ?? ""), skip.error?.message);
}

/** 0089: The message library. */
async function verifyMessages() {
  console.log("\n--- The message library (0089) ---");
  // The generated types don't know these tables yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of ["system_messages", "system_message_versions", "client_messages"]) {
    const { data, error } = await client.from(t).select("*").limit(5);
    expectEmpty(`${t}: a client never receives any`, data, error);
  }
  for (const email of [TEST_EMAILS.videographer, TEST_EMAILS.staff]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    const beta = await sb.from("client_messages").select("id").eq("client_id", BETA_CLIENT_ID);
    if (email === TEST_EMAILS.videographer) expectEmpty("client_messages: a videographer never sees another client's", beta.data, beta.error);
    const money = await sb.from("client_messages").select("id").eq("money", true);
    expectEmpty(`client_messages: payment messages are CEO only (${email})`, money.data, money.error);
    const old = await sb.from("system_message_versions").select("id").limit(5);
    expectEmpty(`system_message_versions: CEO only (${email})`, old.data, old.error);
    const words = await sb.from("system_messages").update({ ticks: true }).neq("position", -1).select("id");
    expectRejected(`system_messages: only the CEO changes them (${email})`, words.data, words.error);
    const fake = await sb.from("client_messages").insert({ client_id: ACME_CLIENT_ID, message_id: ACME_CLIENT_ID, stage_id: 5, channel: "email", body: "x" }).select("id");
    expectRejected(`client_messages: nobody can fake a sent record (${email})`, fake.data, fake.error);
  }
}

async function verifySales() {
  console.log("\n--- Sales: calls, reviews and the CEO's approval (0090) ---");
  for (const email of [TEST_EMAILS.client, TEST_EMAILS.videographer]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    for (const t of ["sales_script", "sales_calls", "proposal_sources", "call_reviews"]) {
      const { data, error } = await sb.from(t).select("*").limit(5);
      expectEmpty(`${t}: never received (${email})`, data, error);
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  const uid = (await staff.auth.getUser()).data.user?.id;
  const reviews = await staff.from("call_reviews").select("call_id").neq("person_id", uid);
  expectEmpty("call_reviews: staff only see their own", reviews.data, reviews.error);
  const calls = await staff.from("sales_calls").select("id").eq("client_id", BETA_CLIENT_ID);
  expectEmpty("sales_calls: staff never see another client's", calls.data, calls.error);
  const words = await staff.from("sales_script").update({ say: "x" }).neq("position", -1).select("id");
  expectRejected("sales_script: only the CEO changes it", words.data, words.error);
  const fake = await staff.from("sales_calls").insert({ client_id: ACME_CLIENT_ID, call: "discovery" }).select("id");
  expectRejected("sales_calls: nobody can fake a call", fake.data, fake.error);
  const sent = await staff.from("proposals").update({ status: "sent" }).eq("status", "draft").is("approved_at", null).select("id");
  expectRejected("proposals: staff can't send one the CEO hasn't approved", sent.data, sent.error);
  const ok = await staff.from("proposals").update({ approved_at: new Date().toISOString() }).is("approved_at", null).select("id");
  expectRejected("proposals: staff can't approve their own", ok.data, ok.error);
}

async function verifyTraining() {
  console.log("\n--- Sales training (0091) ---");
  const tables = ["training_items", "practice_clients", "sales_people", "training_progress", "script_learned", "practice_runs"];
  for (const email of [TEST_EMAILS.client, TEST_EMAILS.videographer]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    for (const t of tables) {
      const { data, error } = await sb.from(t).select("*").limit(5);
      expectEmpty(`${t}: never received (${email})`, data, error);
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  const uid = (await staff.auth.getUser()).data.user?.id;
  for (const t of ["sales_people", "training_progress", "script_learned", "practice_runs"]) {
    const { data, error } = await staff.from(t).select("person_id").neq("person_id", uid).limit(5);
    expectEmpty(`${t}: staff only see their own`, data, error);
  }
  const hidden = await staff.from("practice_clients").select("brief").limit(1);
  expectEmpty("practice_clients: what's hidden about them is CEO only", hidden.data, hidden.error);
  const score = await staff.from("practice_runs").insert({ person_id: uid, client_name: "x", kind: "full", score: 10 }).select("id");
  expectRejected("practice_runs: nobody can give themselves a score", score.data, score.error);
  const pass = await staff.from("sales_people").update({ step: 5 }).eq("person_id", uid).select("person_id");
  expectRejected("sales_people: nobody can move themselves up", pass.data, pass.error);
}

async function verifyGuide() {
  console.log("\n--- Videographer guide (0094) ---");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of ["styles", "style_refs", "style_runs", "recordings", "guide_pages", "guide_private", "guide_video_choices", "quality_passes", "client_health_days", "handovers", "journey_learning"]) {
    const { data, error } = await client.from(t).select("*").limit(1);
    expectEmpty(`${t}: a client never sees it`, data, error);
  }
  for (const email of [TEST_EMAILS.staff, TEST_EMAILS.videographer]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    const uid = (await sb.auth.getUser()).data.user?.id;
    const priv = await sb.from("guide_private").select("*").limit(1);
    expectEmpty(`guide_private: CEO and operations only (${email})`, priv.data, priv.error);
    const waiting = await sb.from("style_refs").select("id").neq("status", "approved").limit(1);
    expectEmpty(`style_refs: only approved ones (${email})`, waiting.data, waiting.error);
    for (const t of ["journey_learning", "week_ticks"]) {
      const { data, error } = await sb.from(t).select("profile_id").neq("profile_id", uid).limit(1);
      expectEmpty(`${t}: only your own (${email})`, data, error);
    }
    const style = await sb.from("styles").insert({ key: "x-test", title: "x" }).select("id");
    expectRejected(`styles: only the CEO and operations change them (${email})`, style.data, style.error);
    const pick = await sb.from("guide_video_choices").insert({ youtube_id: "aaaaaaaaaaa", choice: "keep" }).select("youtube_id");
    expectRejected(`guide_video_choices: only the CEO and operations choose (${email})`, pick.data, pick.error);
    const pass = await sb.from("quality_passes").insert({ client_id: "00000000-0000-0000-0000-000000000000", done_by: uid, items: 11 }).select("id");
    expectRejected(`quality_passes: nobody can write one by hand (${email})`, pass.data, pass.error);
  }
}

async function verifyLocks() {
  console.log("\n--- Locks (0099) ---");
  const none = "00000000-0000-0000-0000-000000000000";
  for (const who of ["staff", "videographer", "client"] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = (await signInAs(TEST_EMAILS[who])) as any;
    const list = await db.from("team_directory").update({ full_name: "x" }).eq("id", none).select("id");
    expectRejected(`${who} can't write through the team list`, list.data?.length ? list.data : null, list.error);
    const alert = await db.rpc("notify_user", { target_user_id: none, notification_kind: "x", notification_title: "x", notification_body: "x", notification_href: null, wants_email: false });
    expectRejected(`${who} can't send an alert to someone`, alert.data, alert.error);
    const { data: me } = await db.auth.getUser();
    const up = await db.from("profiles").update({ role: "ceo" }).eq("id", me.user.id).select("id");
    expectRejected(`${who} can't make themselves the CEO`, up.data?.length ? up.data : null, up.error);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  const gone = await staff.from("client_activity").delete().not("id", "is", null).select("id");
  expectRejected("staff can't remove a client's history (0100)", gone.data?.length ? gone.data : null, gone.error);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  const { data, error } = await client.from("tasks").select("id").not("assigned_to", "is", null).limit(1);
  expectEmpty("a client doesn't see the team's own to-dos", data, error);
}

async function verifyVoice() {
  console.log("\n--- Talk to the CRM (0098) ---");
  const none = "00000000-0000-0000-0000-000000000000";
  for (const who of ["staff", "videographer", "client"] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = (await signInAs(TEST_EMAILS[who])) as any;
    const { data, error } = await db.from("voice_runs").select("id").limit(1);
    expectEmpty(`voice_runs: the CEO's only, not ${who}`, data, error);
    const save = await db.rpc("voice_apply", { p_id: none, p_said: "x", p_lines: [], p: [{ op: "note_add", client_id: none, text: "x" }] });
    expectRejected(`${who} can't change things by voice`, save.data, save.error);
    const undo = await db.rpc("voice_undo", { p_id: none });
    expectRejected(`${who} can't undo what the CEO did`, undo.data, undo.error);
    const set = await db.rpc("voice_set", { p_table: "profiles", p_id: none, p_was: {}, p_now: { role: "ceo" }, p_cols: ["role"] });
    expectRejected(`${who} can't use the inside part of it`, set.data, set.error);
  }
}

async function verifyBusiness() {
  console.log("\n--- The Business (0097) ---");
  const none = "00000000-0000-0000-0000-000000000000";
  const mine = ["business_words", "business_true", "business_costs", "business_spend", "business_plans", "business_plan_checks", "ceo_time", "call_shows", "hires", "hire_people"];
  for (const who of ["staff", "videographer", "client"] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = (await signInAs(TEST_EMAILS[who])) as any;
    for (const t of mine) {
      const { data, error } = await db.from(t).select("*").limit(1);
      expectEmpty(`${t}: the CEO's only, not ${who}`, data, error);
    }
    const { data: me } = await db.auth.getUser();
    const asks = await db.from("decisions").select("id").neq("asked_by", me.user.id).limit(1);
    expectEmpty(`decisions: ${who} sees only their own`, asks.data, asks.error);
    const hours = await db.from("work_hours").select("id").neq("person_id", me.user.id).limit(1);
    expectEmpty(`work_hours: ${who} sees only their own`, hours.data, hours.error);
    const yes = await db.rpc("decision_answer", { p_id: none, p_answer: "yes", p_note: null });
    expectRejected(`decisions: ${who} can't answer`, yes.data, yes.error);
  }
}

async function verifyServices() {
  console.log("\n--- Extra services (0096) ---");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of ["client_sales", "client_sales_terms", "client_offers", "client_scripts", "client_sales_people", "client_sales_recordings", "client_lead_work", "client_lead_tries", "client_lead_owed", "client_sales_updates"]) {
    const { data, error } = await client.from(t).select("*").limit(1);
    expectEmpty(`${t}: a client never reads it straight from the table`, data, error);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vid = (await signInAs(TEST_EMAILS.videographer)) as any;
  for (const t of ["client_sales", "client_sales_terms", "client_lead_work", "client_lead_tries", "client_lead_owed"]) {
    const { data, error } = await vid.from(t).select("*").limit(1);
    expectEmpty(`${t}: not for videographers`, data, error);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  for (const t of ["client_sales_terms", "client_lead_owed"]) {
    const { data, error } = await staff.from(t).select("*").limit(1);
    expectEmpty(`${t}: the CEO's only`, data, error);
  }
  const none = "00000000-0000-0000-0000-000000000000";
  const owed = await staff.rpc("sales_owed_all");
  expectEmpty("what we're owed: the CEO's only", owed.data ? [owed.data] : [], owed.error);
  const yes = await staff.rpc("sales_check_decide", { p_client: none, p_yes: true, p_why: null });
  expectRejected("the sales service: only the CEO says yes", yes.data, yes.error);
  const lead = await staff.rpc("lead_result", { p_lead: none, p_result: "won", p: { value: "1" } });
  expectRejected("a lead: only people who call for that client", lead.data, lead.error);
}

async function verifyHappy() {
  console.log("\n--- Happy clients (0095) ---");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of ["client_scores", "client_rescues", "client_flags", "client_actions", "client_wins", "client_reviews", "client_stories", "month_packs", "app_opens", "message_moods"]) {
    const { data, error } = await client.from(t).select("*").limit(1);
    expectEmpty(`${t}: a client never sees it`, data, error);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vid = (await signInAs(TEST_EMAILS.videographer)) as any;
  for (const t of ["client_rescues", "client_flags", "client_reviews", "client_stories", "month_packs"]) {
    const { data, error } = await vid.from(t).select("*").limit(1);
    expectEmpty(`${t}: not for videographers`, data, error);
  }
  const theirs = await vid.from("client_actions").select("id").neq("owner", "videographer").limit(1);
  expectEmpty("client_actions: a videographer sees only their own jobs", theirs.data, theirs.error);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (await signInAs(TEST_EMAILS.staff)) as any;
  const none = "00000000-0000-0000-0000-000000000000";
  const score = await staff.from("client_scores").insert({ client_id: none, score: 10, kind: "other" }).select("id");
  expectRejected("client_scores: nobody can write one by hand", score.data, score.error);
  const gift = await staff.rpc("referral_gift_set", { p_gift: "x" });
  expectRejected("the referral gift: CEO only", gift.data, gift.error);
  const page = await staff.rpc("case_publish", { p_client: none, p_id: "x" });
  expectRejected("case studies: only the CEO or operations put one on the page", page.data, page.error);
}

async function verifyWelcome() {
  console.log("\n--- Welcome to posting (0093) ---");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = (await signInAs(TEST_EMAILS.client)) as any;
  for (const t of ["system_checks", "check_ticks", "camera_people", "shoot_packs", "video_packs", "second_looks"]) {
    const { data, error } = await client.from(t).select("*").limit(1);
    expectEmpty(`${t}: a client never sees our own lists`, data, error);
  }
  const me = await client.from("profiles").select("client_id").eq("id", (await client.auth.getUser()).data.user?.id).maybeSingle();
  for (const t of ["client_needs", "live_moments"]) {
    const { data, error } = await client.from(t).select("client_id").neq("client_id", me.data?.client_id).limit(1);
    expectEmpty(`${t}: a client sees only their own`, data, error);
  }
  const fake = await client.from("live_moments").insert({ client_id: me.data?.client_id, what: "x", answer: "yes" }).select("id");
  expectRejected("live_moments: a client can't answer their own", fake.data, fake.error);
  for (const email of [TEST_EMAILS.staff, TEST_EMAILS.videographer]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    const words = await sb.from("system_checks").insert({ list: "kit", text: "x" }).select("id");
    expectRejected(`system_checks: only the CEO changes them (${email})`, words.data, words.error);
    const look = await sb.from("second_looks").insert({ submission_id: "00000000-0000-0000-0000-000000000000", version: 1, client_id: "00000000-0000-0000-0000-000000000000" }).select("version");
    expectRejected(`second_looks: nobody can write one by hand (${email})`, look.data, look.error);
  }
}

async function verifyAlerts() {
  console.log("\n--- Phone notifications (0092) ---");
  for (const email of [TEST_EMAILS.client, TEST_EMAILS.videographer, TEST_EMAILS.staff]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = (await signInAs(email)) as any;
    const uid = (await sb.auth.getUser()).data.user?.id;
    const keys = await sb.from("push_keys").select("public_key").limit(1);
    expectEmpty(`push_keys: never readable (${email})`, keys.data, keys.error);
    const ends = await sb.from("push_devices").select("endpoint").limit(1);
    expectEmpty(`push_devices: a phone's address is never readable (${email})`, ends.data, ends.error);
    for (const t of ["push_devices", "alert_settings"]) {
      const { data, error } = await sb.from(t).select("user_id").neq("user_id", uid).limit(5);
      expectEmpty(`${t}: only your own (${email})`, data, error);
    }
    const fake = await sb.from("notifications").insert({ user_id: uid, kind: "x", title: "x" }).select("id");
    expectRejected(`notifications: nobody can write one (${email})`, fake.data, fake.error);
  }
}

async function main() {
  await verifyLocks();
  await verifyVoice();
  await verifyBusiness();
  await verifyServices();
  await verifyHappy();
  await verifyGuide();
  await verifyWelcome();
  await verifyAlerts();
  await verifyTraining();
  await verifySystem();
  await verifyMessages();
  await verifySales();
  await verifyVideographer();
  await verifyClient();
  await verifyStaff();
  await verifyCeo();

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    console.log("\nFailed checks:");
    for (const f of failed) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ""}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
