import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError, builderEnv, missingFor } from "@/lib/builder/config";
import { createRepo, branchSha, mergeToMain, migrationFiles, fileText, restoreTree } from "@/lib/builder/github";
import { createProject, setEnv, openPreviews, deployments, buildLog, deploymentAliases } from "@/lib/builder/vercel";
import { createDatabase, databaseStatus, databaseEnv, runSql } from "@/lib/builder/supabase-mgmt";
import { seal, open, randomPassword } from "@/lib/builder/crypto";
import { AGENT_MODEL, loadSettings, readSession, startSession, stopSession } from "@/lib/builder/agent";
import { buildRubric, buildTask, editRubric, editTask, repoName } from "@/lib/builder/tasks";
import { buildInstruction } from "@/lib/builder/instruction";
import { connectSite } from "@/lib/builder/ingest";
import { slugify } from "@/lib/builder/brief";
import { toProject, toTemplate, PROJECT_COLUMNS, TEMPLATE_COLUMNS, type BuildProject } from "@/lib/builder/server";
import type { BuildTemplate } from "@/lib/builder/instruction";
import { loadExtras, NO_EXTRAS, type ManualExtras } from "@/lib/builder/manual-view";
import { siteUrl } from "@/lib/site-url";

/**
 * The build runner. A build, publish or edit is a job made of steps; each
 * call to advanceJob does whatever can be done now and stops at the first
 * thing that has to wait (Supabase preparing a database, the AI working,
 * Vercel building). The builder page calls it every few seconds while you
 * watch; nothing is lost if you close the page, it carries on from where
 * it was next time.
 *
 * Runs with the service key: every caller has already checked that the
 * person asking is the CEO.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type JobKind = "build" | "publish" | "edit";
export type Step = "repo" | "database" | "hosting" | "agent" | "migrations" | "preview" | "merge" | "production";

export const STEP_LABEL: Record<Step, string> = {
  repo: "Creating the code store on GitHub",
  database: "Setting up its database",
  hosting: "Setting up hosting on Vercel",
  agent: "The AI is building",
  migrations: "Updating the database",
  preview: "Making the preview",
  merge: "Saving it as the live version",
  production: "Putting it live",
};

export function stepsFor(kind: JobKind, needsDatabase: boolean): Step[] {
  const all: Record<JobKind, Step[]> = {
    build: ["repo", "database", "hosting", "agent", "migrations", "preview"],
    edit: ["agent", "migrations", "preview"],
    publish: ["merge", "migrations", "production"],
  };
  return all[kind].filter((s) => needsDatabase || (s !== "database" && s !== "migrations"));
}

export interface SiteRow {
  id: string;
  project_id: string;
  role: "site" | "crm";
  template_id: string | null;
  needs_database: boolean;
  repo_full_name: string | null;
  vercel_project_id: string | null;
  vercel_project_name: string | null;
  supabase_ref: string | null;
  db_secret: string | null;
  env_ready: boolean;
  applied_migrations: string[];
  branch: string | null;
  preview_url: string | null;
  live_url: string | null;
  custom_domain: string | null;
  domain_verified: boolean;
}

export interface JobRow {
  id: string;
  project_id: string;
  site_id: string;
  kind: JobKind;
  status: "running" | "done" | "failed";
  step: Step;
  step_started: string;
  session_id: string | null;
  branch: string | null;
  attempt: number;
  request: string | null;
  message: string | null;
  error: string | null;
  retry_note: string | null;
  detail: Record<string, unknown>;
  cost_usd: number;
  started_at: string;
  finished_at: string | null;
}

type Result = { next: true; note?: string } | { wait: string } | { fail: string; retryNote?: string };

const SITE_COLUMNS =
  "id, project_id, role, template_id, needs_database, repo_full_name, vercel_project_id, vercel_project_name, supabase_ref, db_secret, env_ready, applied_migrations, branch, preview_url, live_url, custom_domain, domain_verified";
const JOB_COLUMNS =
  "id, project_id, site_id, kind, status, step, step_started, session_id, branch, attempt, request, message, error, retry_note, detail, cost_usd, started_at, finished_at";

const minutes = (since: string) => (Date.now() - new Date(since).getTime()) / 60000;

async function log(db: Db, jobId: string, kind: "step" | "agent" | "warn" | "error" | "done", message: string) {
  await db.from("build_events").insert({ job_id: jobId, kind, message: message.trim().slice(0, 1990) || "…" });
}

interface Ctx {
  db: Db;
  job: JobRow;
  site: SiteRow;
  project: BuildProject;
  template: BuildTemplate | null;
  clientName: string | null;
}

async function updateSite(ctx: Ctx, patch: Partial<SiteRow>) {
  await ctx.db.from("build_sites").update(patch).eq("id", ctx.site.id);
  Object.assign(ctx.site, patch);
}

async function updateJob(ctx: Ctx, patch: Partial<JobRow>) {
  await ctx.db.from("build_jobs").update(patch).eq("id", ctx.job.id);
  Object.assign(ctx.job, patch);
}

function slugOf(ctx: Ctx) {
  return slugify(ctx.clientName || ctx.project.name.replace(/\b(website|web site|site|crm)\b/gi, " ").replace(/\+/g, " "));
}

// -----------------------------------------------------------------
// The steps
// -----------------------------------------------------------------

async function stepRepo(ctx: Ctx): Promise<Result> {
  if (ctx.site.repo_full_name) return { next: true };
  const repo = await createRepo(repoName(slugOf(ctx), ctx.site.role), `${ctx.project.name} — built with the Advatar CRM`);
  await updateSite(ctx, { repo_full_name: repo });
  return { next: true, note: `Code store created: github.com/${repo}` };
}

async function stepDatabase(ctx: Ctx): Promise<Result> {
  if (!ctx.site.needs_database) return { next: true };
  if (!ctx.site.supabase_ref) {
    const password = randomPassword();
    const ref = await createDatabase(repoName(slugOf(ctx), ctx.site.role), password);
    await updateSite(ctx, { supabase_ref: ref, db_secret: seal(password) });
    await log(ctx.db, ctx.job.id, "step", "Database created on Supabase. It takes a minute or two to be ready.");
    return { wait: "Supabase is preparing the database" };
  }
  const status = await databaseStatus(ctx.site.supabase_ref);
  if (status === "ACTIVE_HEALTHY") return { next: true, note: "Database ready" };
  if (minutes(ctx.job.step_started) > 25) return { fail: `Supabase hasn't finished preparing the database (it says “${status}”). Try again in a few minutes.` };
  return { wait: "Supabase is preparing the database" };
}

async function stepHosting(ctx: Ctx): Promise<Result> {
  const repo = ctx.site.repo_full_name as string;
  if (!ctx.site.vercel_project_id) {
    const p = await createProject(repo.split("/")[1], repo);
    await updateSite(ctx, { vercel_project_id: p.id, vercel_project_name: p.name });
  }
  if (!ctx.site.env_ready) {
    let vars: Record<string, string> = {};
    if (ctx.site.needs_database) {
      if (!ctx.site.supabase_ref || !ctx.site.db_secret) return { fail: "The database's settings were lost. Delete this build's database in Supabase and press Try again." };
      vars = await databaseEnv(ctx.site.supabase_ref, open(ctx.site.db_secret));
    }
    await setEnv(ctx.site.vercel_project_id as string, vars);
    await openPreviews(ctx.site.vercel_project_id as string);
    await updateSite(ctx, { env_ready: true, db_secret: null });
    // Its own key for sending leads to the Advatar CRM (0077).
    const c = await connectSite(ctx.site.id).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "failed" }));
    if (!c.ok) await log(ctx.db, ctx.job.id, "warn", `Leads aren't connected yet: ${c.error} You can connect them later from this page.`);
  }
  return { next: true, note: `Vercel site ready: ${ctx.site.vercel_project_name}` };
}

async function history(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.db
    .from("build_jobs")
    .select("request, finished_at")
    .eq("site_id", ctx.site.id)
    .eq("kind", "edit")
    .eq("status", "done")
    .order("finished_at", { ascending: true })
    .limit(20);
  return ((data ?? []) as { request: string | null }[]).map((r) => r.request ?? "").filter(Boolean);
}

async function stepAgent(ctx: Ctx): Promise<Result> {
  const env = builderEnv();
  const repo = ctx.site.repo_full_name as string;
  const detail = { ...(ctx.job.detail ?? {}) } as Record<string, unknown>;

  if (!ctx.job.session_id) {
    const branch = ctx.job.branch as string;
    const continuing = !!(await branchSha(repo, branch));
    const instruction = buildInstruction({
      name: ctx.project.name,
      kind: ctx.site.role === "crm" ? "crm" : ctx.project.kind === "both" && !ctx.project.crm_template_id ? "both" : "website",
      clientName: ctx.clientName,
      template: ctx.template,
      crmTemplate: null,
      brief: ctx.project.brief,
      notes: ctx.project.notes,
      questions: ctx.project.questions,
      planSummary: ctx.project.plan_summary,
    });
    const s = await loadSettings(ctx.db);
    // The site's tracker ID (0078); without it the leads-only connector text is used.
    const { data: pub } = await ctx.db.from("build_sites").select("public_id").eq("id", ctx.site.id).maybeSingle();
    const connector = pub?.public_id ? { origin: siteUrl(), publicId: pub.public_id as string, role: ctx.site.role as "site" | "crm" } : null;
    let description: string;
    let rubric: string;
    let checkout: string;
    if (ctx.job.kind === "edit") {
      const base = (detail.baseBranch as string) || ctx.site.branch || "main";
      checkout = continuing ? branch : base;
      description = editTask({
        role: ctx.site.role,
        baseBranch: base,
        branch,
        continuing,
        needsDatabase: ctx.site.needs_database,
        request: ctx.job.request ?? "",
        history: await history(ctx),
        brief: instruction,
        retryNote: ctx.job.retry_note,
        connector,
      });
      rubric = editRubric({ branch, request: ctx.job.request ?? "" });
    } else {
      checkout = continuing ? branch : "main";
      description = buildTask({
        role: ctx.site.role,
        templateName: ctx.template?.name ?? "chosen",
        templateRepo: ctx.template?.source_repo ?? "",
        branch,
        continuing,
        needsDatabase: ctx.site.needs_database,
        instruction,
        retryNote: ctx.job.retry_note,
        otherPart: ctx.project.crm_template_id ? (ctx.site.role === "site" ? "crm" : "site") : null,
        connector,
      });
      rubric = buildRubric({ role: ctx.site.role, branch, needsDatabase: ctx.site.needs_database });
    }
    const sessionId = await startSession({
      title: `${ctx.project.name}: ${ctx.job.kind === "edit" ? "change" : "build"} (${ctx.site.role})`,
      repo,
      githubToken: env.githubToken as string,
      checkoutBranch: checkout,
      description,
      rubric,
      budgetUsd: s.budget_usd,
      metadata: { project: ctx.project.id, site: ctx.site.id, job: ctx.job.id },
    });
    await updateJob(ctx, { session_id: sessionId, detail: { ...detail, cursor: null, stopReason: null, budget: s.budget_usd } });
    await log(ctx.db, ctx.job.id, "step", "The AI builder has started. This usually takes 10–30 minutes; you can leave this page.");
    return { wait: "Starting the AI builder's computer" };
  }

  const r = await readSession(ctx.job.session_id, (detail.cursor as string) ?? null);
  for (const note of r.notes.slice(-6)) await log(ctx.db, ctx.job.id, "agent", note);
  for (const w of r.warns.slice(-3)) await log(ctx.db, ctx.job.id, "warn", w);
  const stop = r.stopReason ?? (detail.stopReason as string | null) ?? null;
  const lastNote = r.notes.length ? r.notes[r.notes.length - 1] : (detail.lastNote as string | undefined) ?? null;
  await updateJob(ctx, {
    cost_usd: r.costUsd,
    detail: { ...detail, cursor: r.cursor, stopReason: stop, outcome: r.outcome ?? detail.outcome ?? null, lastNote },
  });

  const finished = r.status === "terminated" || (r.status === "idle" && !!stop && stop !== "requires_action");
  if (finished) {
    if (stop === "budget_reached") {
      return {
        fail: `It reached this build's spending cap ($${detail.budget ?? "?"}). Raise the cap in Builder → Setup, then press Try again to let it finish.`,
        retryNote: "Last time you ran out of budget before finishing. Carry on from the branch and finish the remaining work efficiently.",
      };
    }
    if (stop === "refusal") return { fail: "The AI declined this request. Reword the brief or the change and try again." };
    const sha = await branchSha(repo, ctx.job.branch as string);
    if (!sha) {
      return {
        fail: `The AI finished without saving any code.${lastNote ? ` It said: “${lastNote.slice(0, 300)}”` : ""}`,
        retryNote: "Last time no code was pushed to the branch. Make sure you commit and push to the branch at the end.",
      };
    }
    await updateJob(ctx, { detail: { ...ctx.job.detail, headSha: sha } });
    return { next: true, note: lastNote ? `Built. The AI says: ${lastNote}` : "Built and saved." };
  }
  if (minutes(ctx.job.step_started) > 150) {
    await stopSession(ctx.job.session_id);
    return { fail: "The AI took more than 2½ hours, so it was stopped. Press Try again to carry on from where it got to.", retryNote: "Last time you ran out of time. Carry on from the branch and finish." };
  }
  return { wait: lastNote ? lastNote.slice(0, 200) : "The AI is working" };
}

async function stepMigrations(ctx: Ctx): Promise<Result> {
  if (!ctx.site.needs_database || !ctx.site.supabase_ref) return { next: true };
  const repo = ctx.site.repo_full_name as string;
  const ref = ctx.job.kind === "publish" ? ((ctx.job.detail.mergeSha as string) ?? "main") : (ctx.job.branch as string);
  const files = await migrationFiles(repo, ref);
  const todo = files.filter((f) => !ctx.site.applied_migrations.includes(f.name));
  for (const f of todo) {
    const sql = await fileText(repo, f.path, ref);
    try {
      if (sql.trim()) await runSql(ctx.site.supabase_ref, sql);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        fail: `A database change (${f.name}) didn't work: ${msg.slice(0, 300)}`,
        retryNote: `The database change ${f.name} failed when Advatar ran it: ${msg.slice(0, 1500)}\nAdd a new migration that fixes it (don't edit ${f.name}, it may be partly applied) and make the SQL safe to run once.`,
      };
    }
    await updateSite(ctx, { applied_migrations: [...ctx.site.applied_migrations, f.name] });
  }
  return { next: true, note: todo.length ? `Database updated (${todo.length} change${todo.length === 1 ? "" : "s"})` : undefined };
}

async function stepPreview(ctx: Ctx): Promise<Result> {
  const head = ctx.job.detail.headSha as string | undefined;
  const list = await deployments(ctx.site.vercel_project_id as string);
  const d = list.filter((x) => x.ref === ctx.job.branch && (!head || !x.sha || x.sha === head)).sort((a, b) => b.created - a.created)[0];
  if (!d) {
    if (minutes(ctx.job.step_started) > 15) {
      return { fail: "Vercel didn't start a preview. In Vercel, check GitHub is connected (Settings → Git) and can see your organisation, then press Try again." };
    }
    return { wait: "Waiting for Vercel to start the preview" };
  }
  if (d.state === "READY") {
    const url = `https://${d.url}`;
    await updateSite(ctx, { preview_url: url, branch: ctx.job.branch });
    await updateJob(ctx, { detail: { ...ctx.job.detail, previewUrl: url, deploymentId: d.uid } });
    return { next: true, note: "Preview ready" };
  }
  if (d.state === "ERROR" || d.state === "CANCELED") {
    const logText = await buildLog(d.uid);
    return {
      fail: "The preview didn't build on Vercel. Press Try again and the AI will fix it.",
      retryNote: `Vercel's build of \`${ctx.job.branch}\` failed. The end of its build log:\n${logText || "(no log available)"}`,
    };
  }
  if (minutes(ctx.job.step_started) > 30) return { fail: "Vercel has been building the preview for over 30 minutes. Press Try again." };
  return { wait: "Vercel is building the preview" };
}

async function stepMerge(ctx: Ctx): Promise<Result> {
  if (ctx.job.detail.mergeSha) return { next: true };
  const restoreFrom = ctx.job.detail.restoreFrom as string | undefined;
  if (restoreFrom) {
    const sha = await restoreTree(ctx.site.repo_full_name as string, restoreFrom, `Restore an earlier version from the Advatar CRM`);
    await updateJob(ctx, { detail: { ...ctx.job.detail, mergeSha: sha } });
    await updateSite(ctx, { branch: "main", preview_url: (ctx.job.detail.previewUrl as string) ?? ctx.site.preview_url });
    return { next: true, note: "Earlier version put back as the live code." };
  }
  try {
    const sha = await mergeToMain(ctx.site.repo_full_name as string, ctx.job.branch as string, `Publish ${ctx.job.branch} from the Advatar CRM`);
    await updateJob(ctx, { detail: { ...ctx.job.detail, mergeSha: sha } });
    return { next: true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return { fail: "This version clashes with the live code (someone changed the code store directly). Ask for the change again from the CRM." };
    throw e;
  }
}

async function stepProduction(ctx: Ctx): Promise<Result> {
  const sha = ctx.job.detail.mergeSha as string;
  const startedMs = new Date(ctx.job.started_at).getTime() - 60_000;
  const list = await deployments(ctx.site.vercel_project_id as string);
  const d = list
    .filter((x) => x.target === "production" && ((sha && x.sha === sha) || (!x.sha && x.created >= startedMs)))
    .sort((a, b) => b.created - a.created)[0];
  if (!d) {
    if (minutes(ctx.job.step_started) > 15) return { fail: "Vercel didn't start putting it live. Check the Vercel site's Git settings, then press Try again." };
    return { wait: "Waiting for Vercel" };
  }
  if (d.state === "READY") {
    const aliases = await deploymentAliases(d.uid);
    const custom = ctx.site.domain_verified && ctx.site.custom_domain ? ctx.site.custom_domain : null;
    const vercelApp = aliases.filter((a) => a.endsWith(".vercel.app")).sort((a, b) => a.length - b.length)[0];
    const live = `https://${custom ?? vercelApp ?? d.url}`;
    await updateSite(ctx, { live_url: live });
    await updateJob(ctx, { detail: { ...ctx.job.detail, liveUrl: live, deploymentId: d.uid } });
    return { next: true, note: `Live at ${live.replace(/^https:\/\//, "")}` };
  }
  if (d.state === "ERROR" || d.state === "CANCELED") {
    const logText = await buildLog(d.uid);
    return { fail: "Vercel couldn't put this version live (the build failed). The old version is still live.", retryNote: logText ? `Production build failed:\n${logText}` : undefined };
  }
  return { wait: "Vercel is putting it live" };
}

const HANDLERS: Record<Step, (ctx: Ctx) => Promise<Result>> = {
  repo: stepRepo,
  database: stepDatabase,
  hosting: stepHosting,
  agent: stepAgent,
  migrations: stepMigrations,
  preview: stepPreview,
  merge: stepMerge,
  production: stepProduction,
};

// -----------------------------------------------------------------
// Running a job
// -----------------------------------------------------------------

async function loadCtx(db: Db, job: JobRow): Promise<Ctx | null> {
  const [{ data: site }, { data: projectRow }] = await Promise.all([
    db.from("build_sites").select(SITE_COLUMNS).eq("id", job.site_id).maybeSingle(),
    db.from("build_projects").select(PROJECT_COLUMNS).eq("id", job.project_id).maybeSingle(),
  ]);
  if (!site || !projectRow) return null;
  const project = toProject(projectRow);
  const [{ data: t }, { data: client }] = await Promise.all([
    site.template_id ? db.from("build_templates").select(TEMPLATE_COLUMNS).eq("id", site.template_id).maybeSingle() : Promise.resolve({ data: null }),
    project.client_id ? db.from("clients").select("name").eq("id", project.client_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    db,
    job,
    site: { ...site, applied_migrations: site.applied_migrations ?? [] },
    project,
    template: t ? toTemplate(t) : null,
    clientName: client?.name ?? null,
  };
}

async function logCost(ctx: Ctx, ok: boolean) {
  if (!ctx.job.cost_usd || ctx.job.detail.costLogged) return;
  try {
    await ctx.db.from("ai_usage").insert({
      feature: "builder",
      client_id: ctx.project.client_id,
      platform: null,
      read_kind: null,
      model: AGENT_MODEL,
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: ctx.job.cost_usd,
      ok,
      error: ok ? null : (ctx.job.error ?? "").slice(0, 300),
    });
    await updateJob(ctx, { detail: { ...ctx.job.detail, costLogged: true } });
  } catch {
    // The build still counts as done.
  }
}

/** Moves a job on as far as it can go right now. Safe to call often. */
export async function advanceJob(jobId: string): Promise<void> {
  const db = createAdminClient() as Db;
  const now = new Date();
  const { data: locked } = await db
    .from("build_jobs")
    .update({ lock_until: new Date(now.getTime() + 90_000).toISOString() })
    .eq("id", jobId)
    .eq("status", "running")
    .lt("lock_until", now.toISOString())
    .select(JOB_COLUMNS)
    .maybeSingle();
  if (!locked) return;
  const job = { ...locked, detail: locked.detail ?? {}, cost_usd: Number(locked.cost_usd ?? 0) } as JobRow;
  const ctx = await loadCtx(db, job);
  try {
    if (!ctx) {
      await db.from("build_jobs").update({ status: "failed", error: "This build's details are missing.", finished_at: now.toISOString() }).eq("id", jobId);
      return;
    }
    const steps = stepsFor(job.kind, ctx.site.needs_database);
    for (let i = 0; i < 10; i++) {
      const step = ctx.job.step;
      let result: Result;
      try {
        result = await HANDLERS[step](ctx);
      } catch (e) {
        result = { fail: e instanceof ApiError ? e.message : `Something went wrong (${e instanceof Error ? e.message.slice(0, 200) : "unknown"}). Press Try again.` };
      }
      if ("wait" in result) {
        if (result.wait !== ctx.job.message) await updateJob(ctx, { message: result.wait });
        break;
      }
      if ("fail" in result) {
        await updateJob(ctx, { status: "failed", error: result.fail, retry_note: result.retryNote ?? ctx.job.retry_note, message: null, finished_at: new Date().toISOString() });
        await log(db, job.id, "error", result.fail);
        await logCost(ctx, false);
        break;
      }
      if (result.note) await log(db, job.id, "step", result.note);
      const idx = steps.indexOf(step);
      const next = steps[idx + 1];
      if (!next) {
        await updateJob(ctx, { status: "done", message: null, error: null, finished_at: new Date().toISOString() });
        await log(db, job.id, "done", job.kind === "publish" ? "Live." : job.kind === "edit" ? "Change ready to check." : "Preview ready to check.");
        await logCost(ctx, true);
        break;
      }
      await updateJob(ctx, { step: next, step_started: new Date().toISOString(), message: STEP_LABEL[next] });
    }
  } finally {
    await db.from("build_jobs").update({ lock_until: "1970-01-01T00:00:00Z" }).eq("id", jobId);
    await recomputeProject(db, job.project_id);
  }
}

export async function recomputeProject(db: Db, projectId: string): Promise<void> {
  const [{ data: sites }, { data: jobs }, { data: project }] = await Promise.all([
    db.from("build_sites").select("id, preview_url, live_url").eq("project_id", projectId),
    db.from("build_jobs").select("site_id, status, started_at").eq("project_id", projectId).order("started_at", { ascending: false }),
    db.from("build_projects").select("status").eq("id", projectId).maybeSingle(),
  ]);
  if (!project || !sites?.length) return;
  const list = sites as { id: string; preview_url: string | null; live_url: string | null }[];
  const latest = new Map<string, string>();
  for (const j of (jobs ?? []) as { site_id: string; status: string }[]) if (!latest.has(j.site_id)) latest.set(j.site_id, j.status);
  let status: string = project.status;
  if ([...latest.values()].includes("running")) status = "building";
  else if (list.every((s) => s.live_url)) status = "live";
  else if (list.every((s) => s.preview_url)) status = "preview";
  else if ([...latest.values()].includes("failed")) status = "failed";
  if (status !== project.status && project.status !== "archived") await db.from("build_projects").update({ status }).eq("id", projectId);
}

// -----------------------------------------------------------------
// Starting things
// -----------------------------------------------------------------

/** The parts a project is made of: one site, or a website and a CRM. */
export async function ensureSites(db: Db, project: BuildProject): Promise<SiteRow[]> {
  const want: { role: "site" | "crm"; template: string | null }[] = [];
  if (project.kind === "crm") want.push({ role: "crm", template: project.template_id });
  else {
    want.push({ role: "site", template: project.template_id });
    if (project.kind === "both" && project.crm_template_id) want.push({ role: "crm", template: project.crm_template_id });
  }
  const ids = want.map((w) => w.template).filter(Boolean);
  const { data: tRows } = await db.from("build_templates").select("id, needs_database").in("id", ids.length ? ids : ["-"]);
  const needs = new Map(((tRows ?? []) as { id: string; needs_database: boolean }[]).map((t) => [t.id, !!t.needs_database]));
  for (const w of want) {
    // A website + CRM app (0085) is one site that has its own database and CRM.
    const app = project.kind === "app";
    const row: Record<string, unknown> = { project_id: project.id, role: w.role, template_id: w.template, needs_database: app || (w.template && needs.get(w.template)) || w.role === "crm" };
    if (app) row.has_crm = true;
    await db.from("build_sites").upsert(row, { onConflict: "project_id,role", ignoreDuplicates: true });
  }
  const { data } = await db.from("build_sites").select(SITE_COLUMNS).eq("project_id", project.id).order("role", { ascending: false });
  return (data ?? []) as SiteRow[];
}

export async function startBuild(projectId: string, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  const { data: row } = await db.from("build_projects").select(PROJECT_COLUMNS).eq("id", projectId).maybeSingle();
  if (!row) return { ok: false, error: "That build wasn't found." };
  const project = toProject(row);
  if (!["ready", "failed"].includes(project.status)) return { ok: false, error: "Finish the brief first: it needs to say Ready to build." };
  const sites = await ensureSites(db, project);
  const missing = missingFor(sites.some((s) => s.needs_database));
  if (missing.length) return { ok: false, error: `Connect ${missing.join(", ")} first (Builder → Setup).` };
  const { data: running } = await db.from("build_jobs").select("site_id").eq("project_id", projectId).eq("status", "running");
  const busy = new Set(((running ?? []) as { site_id: string }[]).map((r) => r.site_id));
  const ids: string[] = [];
  for (const site of sites) {
    if (busy.has(site.id) || site.preview_url) continue;
    const { count } = await db.from("build_jobs").select("id", { count: "exact", head: true }).eq("site_id", site.id).eq("kind", "build");
    const attempt = (count ?? 0) + 1;
    const { data: job } = await db
      .from("build_jobs")
      .insert({ project_id: projectId, site_id: site.id, kind: "build", step: "repo", branch: "advatar/build", attempt, message: STEP_LABEL.repo, created_by: userId })
      .select("id")
      .single();
    if (job) {
      ids.push(job.id);
      await log(db, job.id, "step", `Build started (${site.role === "crm" ? "CRM" : "website"}).`);
    }
  }
  if (!ids.length) return { ok: false, error: "It's already building or built." };
  await db.from("build_projects").update({ status: "building" }).eq("id", projectId);
  await Promise.all(ids.map((id) => advanceJob(id)));
  return { ok: true };
}

export async function startPublish(projectId: string, userId: string, siteId?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  let q = db.from("build_sites").select(SITE_COLUMNS).eq("project_id", projectId);
  if (siteId) q = q.eq("id", siteId);
  const { data: sites } = await q;
  const ids: string[] = [];
  for (const site of (sites ?? []) as SiteRow[]) {
    if (!site.preview_url || !site.branch) continue;
    const { data: running } = await db.from("build_jobs").select("id").eq("site_id", site.id).eq("status", "running").limit(1);
    if (running?.length) continue;
    const { data: lastPublish } = await db
      .from("build_jobs")
      .select("branch, status")
      .eq("site_id", site.id)
      .eq("kind", "publish")
      .eq("status", "done")
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastPublish?.branch === site.branch && site.live_url) continue; // already live
    const { data: job } = await db
      .from("build_jobs")
      .insert({ project_id: projectId, site_id: site.id, kind: "publish", step: "merge", branch: site.branch, message: STEP_LABEL.merge, created_by: userId, detail: { previewUrl: site.preview_url } })
      .select("id")
      .single();
    if (job) {
      ids.push(job.id);
      await log(db, job.id, "step", "Publishing.");
    }
  }
  if (!ids.length) return { ok: false, error: "There's nothing new to publish." };
  await Promise.all(ids.map((id) => advanceJob(id)));
  return { ok: true };
}

/** Puts an earlier published version live again (as a new version on top). */
export async function startRestore(projectId: string, siteId: string, publishJobId: string, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  const { data: from } = await db.from("build_jobs").select("id, site_id, project_id, kind, status, detail").eq("id", publishJobId).maybeSingle();
  if (!from || from.project_id !== projectId || from.site_id !== siteId || from.kind !== "publish" || from.status !== "done" || !from.detail?.mergeSha) {
    return { ok: false, error: "That version wasn't found." };
  }
  const { data: running } = await db.from("build_jobs").select("id").eq("site_id", siteId).eq("status", "running").limit(1);
  if (running?.length) return { ok: false, error: "Wait for the current change to finish first." };
  const { data: job } = await db
    .from("build_jobs")
    .insert({
      project_id: projectId,
      site_id: siteId,
      kind: "publish",
      step: "merge",
      branch: "main",
      request: "Restore an earlier version",
      message: STEP_LABEL.merge,
      created_by: userId,
      detail: { restoreFrom: from.detail.mergeSha, previewUrl: from.detail.previewUrl ?? null, restoredJob: from.id },
    })
    .select("id")
    .single();
  if (!job) return { ok: false, error: "Couldn’t start it." };
  await log(db, job.id, "step", "Putting an earlier version back live.");
  await advanceJob(job.id);
  return { ok: true };
}

export async function startEdit(projectId: string, siteId: string, request: string, userId: string): Promise<{ ok: true; jobId: string } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  const { data: site } = await db.from("build_sites").select(SITE_COLUMNS).eq("id", siteId).eq("project_id", projectId).maybeSingle();
  if (!site) return { ok: false, error: "That site wasn't found." };
  if (!site.repo_full_name || !site.vercel_project_id || !(site.preview_url || site.live_url)) return { ok: false, error: "Build it first; then you can ask for changes." };
  const missing = missingFor(site.needs_database);
  if (missing.length) return { ok: false, error: `Connect ${missing.join(", ")} first (Builder → Setup).` };
  const { data: running } = await db.from("build_jobs").select("id").eq("site_id", siteId).eq("status", "running").limit(1);
  if (running?.length) return { ok: false, error: "Wait for the current change to finish first." };
  const branch = `advatar/edit-${Date.now().toString(36)}`;
  const { data: job, error } = await db
    .from("build_jobs")
    .insert({
      project_id: projectId,
      site_id: siteId,
      kind: "edit",
      step: "agent",
      branch,
      request: request.slice(0, 4000),
      message: STEP_LABEL.agent,
      created_by: userId,
      detail: { baseBranch: site.branch || "main" },
    })
    .select("id")
    .single();
  if (error || !job) return { ok: false, error: "Couldn’t start the change." };
  await log(db, job.id, "step", "Change requested.");
  await db.from("build_projects").update({ status: "building" }).eq("id", projectId);
  await advanceJob(job.id);
  return { ok: true, jobId: job.id };
}

export async function retryJob(jobId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  const { data: job } = await db.from("build_jobs").select(JOB_COLUMNS).eq("id", jobId).maybeSingle();
  if (!job || job.status !== "failed") return { ok: false, error: "There's nothing to try again." };
  // A failure after the AI's work (its code didn't build, a database change failed)
  // goes back to the AI with what went wrong, on the same branch.
  const backToAgent = job.kind !== "publish" && ["agent", "migrations", "preview"].includes(job.step);
  const patch: Record<string, unknown> = {
    status: "running",
    error: null,
    finished_at: null,
    step_started: new Date().toISOString(),
    attempt: job.attempt + 1,
    message: STEP_LABEL[(backToAgent ? "agent" : job.step) as Step],
  };
  if (backToAgent) Object.assign(patch, { step: "agent", session_id: null, detail: { ...(job.detail ?? {}), cursor: null, stopReason: null, headSha: null, costLogged: false } });
  await db.from("build_jobs").update(patch).eq("id", jobId);
  await log(db, jobId, "step", "Trying again.");
  await advanceJob(jobId);
  return { ok: true };
}

export async function cancelJob(jobId: string): Promise<void> {
  const db = createAdminClient() as Db;
  const { data: job } = await db.from("build_jobs").select("id, session_id, project_id, status").eq("id", jobId).maybeSingle();
  if (!job || job.status !== "running") return;
  if (job.session_id) await stopSession(job.session_id);
  await db.from("build_jobs").update({ status: "failed", error: "Stopped.", finished_at: new Date().toISOString() }).eq("id", jobId);
  await log(db, jobId, "error", "Stopped.");
  await recomputeProject(db, job.project_id);
}

// -----------------------------------------------------------------
// What the page shows
// -----------------------------------------------------------------

export interface SiteView {
  id: string;
  role: "site" | "crm";
  repo: string | null;
  vercelName: string | null;
  database: boolean;
  branch: string | null;
  previewUrl: string | null;
  liveUrl: string | null;
  customDomain: string | null;
  domainVerified: boolean;
  /** The preview isn't live yet. */
  unpublished: boolean;
  /** The branch that's live now (null before the first publish). */
  liveBranch: string | null;
  /** Leads sent to the Advatar CRM (0077). */
  leads: { available: boolean; connected: boolean; hint: string | null; notify: boolean; count: number };
  /** Manual and linked sites (0078). */
  manual: ManualExtras;
  job: {
    id: string;
    kind: JobKind;
    status: "running" | "done" | "failed";
    step: Step;
    steps: Step[];
    message: string | null;
    error: string | null;
    costUsd: number;
    startedAt: string;
    finishedAt: string | null;
    events: { id: number; at: string; kind: string; message: string }[];
  } | null;
  history: {
    id: string;
    kind: JobKind;
    status: string;
    request: string | null;
    branch: string | null;
    previewUrl: string | null;
    finishedAt: string | null;
    startedAt: string;
    costUsd: number;
    summary: string | null;
    /** A publish that can be put back live. */
    restorable: boolean;
  }[];
}

export async function loadView(projectId: string): Promise<SiteView[]> {
  const db = createAdminClient() as Db;
  const [{ data: sites }, { data: jobs }] = await Promise.all([
    db.from("build_sites").select(SITE_COLUMNS).eq("project_id", projectId).order("role", { ascending: false }),
    db.from("build_jobs").select(JOB_COLUMNS).eq("project_id", projectId).order("started_at", { ascending: false }).limit(200),
  ]);
  const jobList = ((jobs ?? []) as JobRow[]).map((j) => ({ ...j, cost_usd: Number(j.cost_usd ?? 0), detail: j.detail ?? {} }));
  // Before 0077 these columns don't exist; the rest of the view still works.
  const { data: keys, error: keysError } = await db.from("build_sites").select("id, ingest_key_hint, notify_leads").eq("project_id", projectId);
  const keyOf = new Map(((keys ?? []) as { id: string; ingest_key_hint: string | null; notify_leads: boolean }[]).map((k) => [k.id, k]));
  const leadCount = new Map<string, number>();
  if (!keysError) {
    for (const s of (sites ?? []) as SiteRow[]) {
      const { count } = await db.from("client_leads").select("id", { count: "exact", head: true }).eq("site_id", s.id);
      leadCount.set(s.id, count ?? 0);
    }
  }
  const extras = await loadExtras(db, projectId);
  const out: SiteView[] = [];
  for (const s of (sites ?? []) as SiteRow[]) {
    const mine = jobList.filter((j) => j.site_id === s.id);
    const latest = mine[0] ?? null;
    let events: { id: number; at: string; kind: string; message: string }[] = [];
    if (latest) {
      const { data } = await db.from("build_events").select("id, at, kind, message").eq("job_id", latest.id).order("id", { ascending: false }).limit(40);
      events = ((data ?? []) as typeof events).reverse();
    }
    const lastPublish = mine.find((j) => j.kind === "publish" && j.status === "done");
    out.push({
      id: s.id,
      role: s.role,
      repo: s.repo_full_name,
      vercelName: s.vercel_project_name,
      database: s.needs_database,
      branch: s.branch,
      previewUrl: s.preview_url,
      liveUrl: s.live_url,
      customDomain: s.custom_domain,
      domainVerified: s.domain_verified,
      unpublished: !!s.preview_url && (!lastPublish || lastPublish.branch !== s.branch),
      liveBranch: lastPublish?.branch ?? null,
      leads: {
        available: !keysError,
        connected: !!keyOf.get(s.id)?.ingest_key_hint,
        hint: keyOf.get(s.id)?.ingest_key_hint ?? null,
        notify: keyOf.get(s.id)?.notify_leads !== false,
        count: leadCount.get(s.id) ?? 0,
      },
      manual: extras.get(s.id) ?? NO_EXTRAS,
      job: latest
        ? {
            id: latest.id,
            kind: latest.kind,
            status: latest.status,
            step: latest.step,
            steps: stepsFor(latest.kind, s.needs_database),
            message: latest.message,
            error: latest.error,
            costUsd: latest.cost_usd,
            startedAt: latest.started_at,
            finishedAt: latest.finished_at,
            events,
          }
        : null,
      history: mine
        .filter((j) => j.status === "done")
        .slice(0, 30)
        .map((j) => ({
          id: j.id,
          kind: j.kind,
          status: j.status,
          request: j.request,
          branch: j.branch,
          previewUrl: (j.detail.previewUrl as string) ?? null,
          finishedAt: j.finished_at,
          startedAt: j.started_at,
          costUsd: j.cost_usd,
          summary: (j.detail.lastNote as string) ?? null,
          restorable: j.kind === "publish" && !!j.detail.mergeSha && j.id !== lastPublish?.id,
        })),
    });
  }
  return out;
}

/** Advances every running job of a project, then returns the view. */
export async function pollProject(projectId: string): Promise<SiteView[]> {
  const db = createAdminClient() as Db;
  const { data } = await db.from("build_jobs").select("id").eq("project_id", projectId).eq("status", "running");
  await Promise.all(((data ?? []) as { id: string }[]).map((j) => advanceJob(j.id)));
  return loadView(projectId);
}
