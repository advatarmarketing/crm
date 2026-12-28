"use server";

import { plain as plainWords } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError, connections } from "@/lib/builder/config";
import { ceoSession } from "@/lib/builder/server";
import { cancelJob, loadView, pollProject, retryJob, startBuild, startEdit, startPublish, startRestore, type SiteView } from "@/lib/builder/jobs";
import { addDomain, domainStatus, type DomainStatus } from "@/lib/builder/vercel";
import { anthropicWhoAmI, ensureAgent } from "@/lib/builder/agent";
import { githubWhoAmI } from "@/lib/builder/github";
import { connectSite } from "@/lib/builder/ingest";
import { vercelWhoAmI } from "@/lib/builder/vercel";
import { supabaseWhoAmI } from "@/lib/builder/supabase-mgmt";

/**
 * Building, publishing and the Setup tab. CEO only; the runner itself
 * uses the service key, so every action checks the role first.
 */

const CEO_ONLY = "Only the CEO can use the builder.";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

function plain(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return plainWords(e instanceof Error ? e.message.slice(0, 200) : null);
}

async function ownsJob(jobId: string, projectId?: string): Promise<boolean> {
  const db = createAdminClient() as Db;
  const { data } = await db.from("build_jobs").select("project_id").eq("id", jobId).maybeSingle();
  return !!data && (!projectId || data.project_id === projectId);
}

export async function startBuildAction(projectId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await startBuild(projectId, s.userId);
    if (!res.ok) return res;
    revalidatePath("/app/builder");
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function pollBuildAction(projectId: string): Promise<{ ok: true; sites: SiteView[]; status: string } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const sites = await pollProject(projectId);
    const { data } = await (createAdminClient() as Db).from("build_projects").select("status").eq("id", projectId).maybeSingle();
    return { ok: true, sites, status: data?.status ?? "draft" };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function publishAction(projectId: string, siteId?: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await startPublish(projectId, s.userId, siteId);
    if (!res.ok) return res;
    revalidatePath("/app/builder");
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function retryAction(projectId: string, jobId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!(await ownsJob(jobId, projectId))) return { ok: false, error: "That wasn't found." };
  try {
    const res = await retryJob(jobId);
    if (!res.ok) return res;
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function stopAction(projectId: string, jobId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!(await ownsJob(jobId, projectId))) return { ok: false, error: "That wasn't found." };
  await cancelJob(jobId);
  return { ok: true, sites: await loadView(projectId) };
}

export async function requestEditAction(projectId: string, siteId: string, request: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const text = request.trim();
  if (text.length < 3) return { ok: false, error: "Say what you'd like changed." };
  if (text.length > 4000) return { ok: false, error: "That's a lot for one change. Split it into smaller requests." };
  try {
    const res = await startEdit(projectId, siteId, text, s.userId);
    if (!res.ok) return res;
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

/**
 * Makes an earlier version the current preview again (undo). Nothing is
 * rebuilt: every version keeps its own preview on Vercel. Publishing then
 * puts that version live.
 */
export async function goBackToVersionAction(projectId: string, siteId: string, jobId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const db = createAdminClient() as Db;
  const { data: job } = await db.from("build_jobs").select("id, site_id, project_id, kind, status, branch, detail").eq("id", jobId).maybeSingle();
  if (!job || job.project_id !== projectId || job.site_id !== siteId || job.status !== "done" || !job.branch) return { ok: false, error: "That version wasn't found." };
  const preview = (job.detail?.previewUrl as string) ?? null;
  if (!preview) return { ok: false, error: "That version has no preview to go back to." };
  const { data: running } = await db.from("build_jobs").select("id").eq("site_id", siteId).eq("status", "running").limit(1);
  if (running?.length) return { ok: false, error: "Wait for the current change to finish first." };
  await db.from("build_sites").update({ branch: job.branch, preview_url: preview }).eq("id", siteId);
  return { ok: true, sites: await loadView(projectId) };
}

export async function restoreAction(projectId: string, siteId: string, publishJobId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await startRestore(projectId, siteId, publishJobId, s.userId);
    if (!res.ok) return res;
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

async function siteInProject(projectId: string, siteId: string): Promise<boolean> {
  const { data } = await (createAdminClient() as Db).from("build_sites").select("project_id").eq("id", siteId).maybeSingle();
  return data?.project_id === projectId;
}

/** Connects a site's leads (or replaces its key). */
export async function connectLeadsAction(projectId: string, siteId: string): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!(await siteInProject(projectId, siteId))) return { ok: false, error: "That site wasn't found." };
  try {
    const res = await connectSite(siteId);
    if (!res.ok) return res;
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function notifyLeadsAction(projectId: string, siteId: string, on: boolean): Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!(await siteInProject(projectId, siteId))) return { ok: false, error: "That site wasn't found." };
  const { error } = await (createAdminClient() as Db).from("build_sites").update({ notify_leads: on }).eq("id", siteId);
  if (error) return { ok: false, error: "Run migration 0077 in Supabase first." };
  return { ok: true, sites: await loadView(projectId) };
}

function cleanDomain(input: string): string | null {
  const d = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
  return /^(?!-)[a-z0-9-]{1,63}(\.(?!-)[a-z0-9-]{1,63})+$/.test(d) && d.length <= 253 ? d : null;
}

export async function addDomainAction(projectId: string, siteId: string, input: string): Promise<{ ok: true; domain: string; status: DomainStatus } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const domain = cleanDomain(input);
  if (!domain) return { ok: false, error: "That doesn't look like a web address. Type it like example.co.uk" };
  const db = createAdminClient() as Db;
  const { data: site } = await db.from("build_sites").select("id, project_id, vercel_project_id").eq("id", siteId).maybeSingle();
  if (!site || site.project_id !== projectId || !site.vercel_project_id) return { ok: false, error: "Build the site first." };
  try {
    await addDomain(site.vercel_project_id, domain);
    const status = await domainStatus(site.vercel_project_id, domain);
    await db.from("build_sites").update({ custom_domain: domain, domain_verified: status.verified && status.configured }).eq("id", siteId);
    if (status.verified && status.configured) await db.from("build_sites").update({ live_url: `https://${domain}` }).eq("id", siteId).not("live_url", "is", null);
    return { ok: true, domain, status };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

export async function checkDomainAction(projectId: string, siteId: string): Promise<{ ok: true; status: DomainStatus } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const db = createAdminClient() as Db;
  const { data: site } = await db.from("build_sites").select("id, project_id, vercel_project_id, custom_domain").eq("id", siteId).maybeSingle();
  if (!site || site.project_id !== projectId || !site.vercel_project_id || !site.custom_domain) return { ok: false, error: "Add a domain first." };
  try {
    const status = await domainStatus(site.vercel_project_id, site.custom_domain);
    const ok = status.verified && status.configured;
    await db.from("build_sites").update({ domain_verified: ok }).eq("id", siteId);
    if (ok) await db.from("build_sites").update({ live_url: `https://${site.custom_domain}` }).eq("id", siteId).not("live_url", "is", null);
    return { ok: true, status };
  } catch (e) {
    return { ok: false, error: plain(e) };
  }
}

// -----------------------------------------------------------------
// Setup tab
// -----------------------------------------------------------------

export async function setupBuilderAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!connections().find((c) => c.key === "anthropic")?.ready) return { ok: false, error: "Add the ANTHROPIC_API_KEY in Vercel first." };
  try {
    await ensureAgent();
    revalidatePath("/app/builder");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Couldn't set up the AI builder: ${e.message.slice(0, 200)}` : "Couldn't set up the AI builder." };
  }
}

export async function testConnectionsAction(): Promise<{ ok: true; results: { key: string; ok: boolean; text: string }[] } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const ready = new Map<string, boolean>(connections().map((c) => [c.key, c.ready]));
  const run = async (key: string, fn: () => Promise<string>) => {
    if (!ready.get(key)) return { key, ok: false, text: "Not connected yet" };
    try {
      return { key, ok: true, text: `Works (${await fn()})` };
    } catch (e) {
      return { key, ok: false, text: e instanceof Error ? e.message.slice(0, 200) : "Failed" };
    }
  };
  const results = await Promise.all([
    run("github", githubWhoAmI),
    run("vercel", vercelWhoAmI),
    run("anthropic", anthropicWhoAmI),
    run("supabase", supabaseWhoAmI),
  ]);
  return { ok: true, results };
}

export async function saveBudgetAction(usd: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const v = Math.round(Number(usd) * 100) / 100;
  if (!Number.isFinite(v) || v < 1 || v > 500) return { ok: false, error: "Pick an amount between $1 and $500." };
  const { error } = await s.db.from("builder_settings").update({ budget_usd: v, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) return { ok: false, error: "Couldn’t save. Is migration 0076 run?" };
  revalidatePath("/app/builder");
  return { ok: true };
}

/** Builder → Setup → Google: does the Search Console key work, and the PageSpeed key? (0082) */
export async function testGoogleAction(): Promise<{ ok: true; sc: { ok: boolean; text: string }; psi: { ok: boolean; text: string } } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  const { serviceKey, listProperties } = await import("@/lib/seo/google");
  const { pageSpeed, psiReady } = await import("@/lib/seo/psi");
  const { siteUrl } = await import("@/lib/site-url");
  const [sc, psi] = await Promise.all([
    (async () => {
      const k = serviceKey();
      if (!k.key) return { ok: false, text: k.problem ?? "GOOGLE_SC_KEY isn't set yet." };
      try {
        const props = await listProperties();
        return { ok: true, text: `Works. It can see ${props.length} site${props.length === 1 ? "" : "s"} in Search Console.` };
      } catch (e) {
        return { ok: false, text: e instanceof Error ? e.message.slice(0, 200) : "Failed" };
      }
    })(),
    (async () => {
      if (!psiReady()) return { ok: false, text: "PAGESPEED_API_KEY isn't set yet." };
      const r = await pageSpeed(siteUrl() ?? "https://www.google.com").catch(() => null);
      const run = r?.desktop.ok ? r.desktop : r?.mobile;
      return run?.ok ? { ok: true, text: "Works." } : { ok: false, text: run?.error ?? "PageSpeed didn't answer." };
    })(),
  ]);
  return { ok: true, sc, psi };
}
