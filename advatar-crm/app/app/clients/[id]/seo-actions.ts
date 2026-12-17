"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { connectSearch, latestAudit, recheck, runAudit, seoSites, setSeoAi } from "@/lib/seo/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The Search & SEO tab's buttons (0082). Each one checks the caller may
 * manage this client (the CEO, or an operations manager on it) and that
 * the website belongs to this client, then does the work with the
 * service key on the server.
 */

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function allowed(clientId: string, siteId: string): Promise<R<{ userId: string; isCeo: boolean }>> {
  const supabase = createClient() as Db;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const { data: can } = await supabase.rpc("can_manage_client", { target_client_id: clientId });
  if (can !== true) return { ok: false, error: "Only the CEO, or an operations manager on this client, can do this." };
  const { sites, error } = await seoSites(createAdminClient(), { clientId, siteId });
  if (error) return { ok: false, error };
  if (!sites.length) return { ok: false, error: "That website isn't this client's." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return { ok: true, userId: user.id, isCeo: me?.role === "ceo" };
}

const refresh = (clientId: string) => revalidatePath(`/app/clients/${clientId}`);

export async function runAuditAction(clientId: string, siteId: string): Promise<R<{ score: number | null }>> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  const res = await runAudit(siteId, "manual");
  if (!res.ok) return res;
  refresh(clientId);
  return { ok: true, score: res.audit.score };
}

export async function recheckAction(clientId: string, siteId: string, checkId: string): Promise<R<{ fixed: boolean; score: number | null }>> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  const res = await recheck(siteId, checkId.slice(0, 40));
  if (!res.ok) return res;
  refresh(clientId);
  return { ok: true, fixed: res.fixed, score: res.audit.score };
}

export async function connectSearchAction(clientId: string, siteId: string): Promise<R<{ status: string; message: string }>> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  const res = await connectSearch(siteId);
  if (!res.ok) return res;
  refresh(clientId);
  return { ok: true, status: res.status, message: res.message };
}

export async function setSeoAiAction(clientId: string, siteId: string, on: boolean): Promise<R> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  const res = await setSeoAi(siteId, on);
  if (res.ok) refresh(clientId);
  return res;
}

/** Makes the AI summary now (only when it's switched on for the site). */
export async function summaryNowAction(clientId: string, siteId: string): Promise<R> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  const { sites } = await seoSites(createAdminClient(), { siteId });
  const site = sites[0];
  if (!site?.seoAi) return { ok: false, error: "Switch the monthly AI summary on first." };
  const audit = await latestAudit(createAdminClient(), siteId);
  if (!audit || audit.score === null) return { ok: false, error: "Run an audit first." };
  const { summarise } = await import("@/lib/seo/ai");
  const res = await summarise(site, audit);
  if (!res.ok) return res;
  refresh(clientId);
  return { ok: true };
}

/**
 * "Fix with Claude Code": adds the fix to the site's changes in the
 * Builder, where its ready-made prompt is (CEO only, like the Builder).
 */
export async function fixWithClaudeAction(clientId: string, siteId: string, checkId: string): Promise<R<{ href: string }>> {
  const a = await allowed(clientId, siteId);
  if (!a.ok) return a;
  if (!a.isCeo) return { ok: false, error: "Only the CEO can send changes to the Builder. Use Copy instructions instead." };
  const { sites } = await seoSites(createAdminClient(), { siteId });
  const site = sites[0];
  if (!site || (site.mode !== "manual" && site.mode !== "linked")) return { ok: false, error: "This site is built automatically: use Copy instructions and ask for the change in the Builder." };
  if (site.mode === "linked" && !site.hasCode) return { ok: false, error: "This linked site has no code we can change. Copy the instructions to whoever looks after it." };
  const audit = await latestAudit(createAdminClient(), siteId);
  const check = audit?.checks.find((c) => c.id === checkId);
  if (!check) return { ok: false, error: "That check wasn't found. Run a new audit." };
  const { addChange } = await import("@/lib/builder/manual-server");
  const request = `SEO fix: ${check.title}.\n\nWhy: ${check.why}\n\n${check.fix}\n\nOnly change what this fix needs. Don't change wording visitors see unless the fix is about that wording.`.slice(0, 3990);
  const res = await addChange(site.projectId, siteId, request, a.userId);
  if (!res.ok) return res;
  return { ok: true, href: `/app/builder/${site.projectId}` };
}
