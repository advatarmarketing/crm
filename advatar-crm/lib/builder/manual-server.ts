import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureSites } from "@/lib/builder/jobs";
import { APP_STEPS } from "@/lib/builder/app-pack";
import { missingRequired } from "@/lib/builder/brief";
import { newKey } from "@/lib/builder/ingest";
import { cleanLeadLink, cleanRepoUrl, cleanSiteUrl } from "@/lib/builder/manual";
import { toProject, PROJECT_COLUMNS } from "@/lib/builder/server";
import { toChange, type ChangeRow, type CheckResult } from "@/lib/builder/manual-view";

export type { ChangeRow, CheckResult };

/**
 * Manual mode (0078): building with Claude Code, linking existing sites,
 * checking the connection, and change prompts. Every function here is
 * called from a CEO-checked server action.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NEED_0078 = "Run migration 0078 in Supabase first (the SQL editor), then try again.";

/** Web addresses on this machine are only allowed while developing. */
export const allowLocal = () => process.env.NODE_ENV !== "production";

/** The tick-off steps. A website + CRM app (0085) has the nine-step pack (app0–app8) instead of one prompt. */
export const PACK_STEPS = ["repo", "claude", "prompt", "merge", "database", "vercel", "connect", ...APP_STEPS] as const;
export type PackStep = (typeof PACK_STEPS)[number];

async function siteOf(db: Db, projectId: string, siteId: string) {
  const { data, error } = await db
    .from("build_sites")
    .select("id, project_id, role, public_id, live_url, repo_url, has_code, needs_database")
    .eq("id", siteId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) return { error: NEED_0078 };
  if (!data) return { error: "That site wasn't found." };
  return { site: data as { id: string; project_id: string; role: "site" | "crm"; public_id: string; live_url: string | null; repo_url: string | null; has_code: boolean; needs_database: boolean } };
}

/** "Build it with Claude Code": makes the parts and switches the build to manual. */
export async function startManual(projectId: string): Promise<R> {
  const db = createAdminClient() as Db;
  const { data: row } = await db.from("build_projects").select(PROJECT_COLUMNS).eq("id", projectId).maybeSingle();
  if (!row) return { ok: false, error: "That build wasn't found." };
  const project = toProject(row);
  if (["building", "preview", "live", "archived"].includes(project.status)) return { ok: false, error: "It's already being built." };
  const gaps = missingRequired(project.kind, project.brief);
  if (gaps.length) return { ok: false, error: `Fill in the needed boxes first: ${gaps.slice(0, 3).join(", ")}${gaps.length > 3 ? "…" : ""}.` };
  const { error: modeError } = await db.from("build_projects").update({ mode: "manual", status: "building" }).eq("id", projectId);
  if (modeError) return { ok: false, error: NEED_0078 };
  await ensureSites(db, project);
  return { ok: true };
}

/** All parts have a live address → the build is live. */
async function recompute(db: Db, projectId: string) {
  const { data } = await db.from("build_sites").select("live_url").eq("project_id", projectId);
  const sites = (data ?? []) as { live_url: string | null }[];
  if (sites.length && sites.every((s) => s.live_url)) {
    const first = sites[0].live_url;
    await db.from("build_projects").update({ status: "live", live_url: first }).eq("id", projectId).neq("status", "archived");
  }
}

/** Saves the live address and code store (from the hand-back block or typed in). */
export async function saveLinks(projectId: string, siteId: string, siteUrl: string, repoUrl: string, leadUrl?: string): Promise<R<{ liveUrl: string; repoUrl: string | null }>> {
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  const live = cleanSiteUrl(siteUrl, allowLocal());
  if (!live) return { ok: false, error: "That live address doesn't look right. It should look like https://their-site.vercel.app or https://theirsite.co.uk." };
  let repo: string | null = null;
  if (repoUrl.trim()) {
    repo = cleanRepoUrl(repoUrl);
    if (!repo) return { ok: false, error: "That code store doesn't look right. It should look like https://github.com/owner/name." };
  }
  const { data: before } = await db.from("build_projects").select("kind, client_id").eq("id", projectId).maybeSingle();
  const firstLink = !found.site!.live_url;
  const { error } = await db.from("build_sites").update({ live_url: live, repo_url: repo }).eq("id", siteId);
  if (error) return { ok: false, error: "Couldn’t save it. Try again." };
  // A website + CRM app (0085): the first hand-back also turns on the client's portal button.
  if (firstLink && before?.kind === "app" && before?.client_id) await db.from("build_sites").update({ portal_button: true, has_crm: true }).eq("id", siteId);
  if (leadUrl !== undefined) {
    const link = leadUrl.trim() ? cleanLeadLink(leadUrl, allowLocal()) : null;
    if (leadUrl.trim() && !link) return { ok: false, error: "The lead link doesn't look right. It should look like https://their-crm.vercel.app/leads/{external_id}." };
    const saved = await db.from("build_sites").update({ lead_link: link }).eq("id", siteId);
    if (saved.error && link) return { ok: false, error: "Saving the lead link needs the 0079 database update. The rest is saved." };
  }
  await recompute(db, projectId);
  return { ok: true, liveUrl: live, repoUrl: repo };
}

/** A new private key for the site. Shown once; only its fingerprint is kept. */
export async function makeKey(projectId: string, siteId: string): Promise<R<{ key: string; hint: string }>> {
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  const k = newKey();
  const { error } = await db.from("build_sites").update({ ingest_key_hash: k.hash, ingest_key_hint: k.hint, ingest_key_at: new Date().toISOString() }).eq("id", siteId);
  if (error) return { ok: false, error: "Couldn’t make the key. Try again." };
  return { ok: true, key: k.key, hint: k.hint };
}

export async function setPackStep(projectId: string, siteId: string, step: string, done: boolean): Promise<R<{ packDone: string[] }>> {
  if (!(PACK_STEPS as readonly string[]).includes(step)) return { ok: false, error: "Unknown step." };
  const db = createAdminClient() as Db;
  const { data, error } = await db.from("build_sites").select("pack_done").eq("id", siteId).eq("project_id", projectId).maybeSingle();
  if (error) return { ok: false, error: NEED_0078 };
  if (!data) return { ok: false, error: "That site wasn't found." };
  const set = new Set<string>(data.pack_done ?? []);
  if (done) set.add(step);
  else set.delete(step);
  const packDone = PACK_STEPS.filter((s) => set.has(s));
  await db.from("build_sites").update({ pack_done: packDone }).eq("id", siteId);
  return { ok: true, packDone };
}

/** 0079: show this month's visitors and leads on the client's portal card. */
export async function setPortalStats(projectId: string, siteId: string, on: boolean): Promise<R> {
  const db = createAdminClient() as Db;
  const { error } = await db.from("build_sites").update({ portal_stats: on }).eq("id", siteId).eq("project_id", projectId);
  return error ? { ok: false, error: NEED_0078 } : { ok: true };
}

export async function setPortalButton(projectId: string, siteId: string, on: boolean): Promise<R> {
  const db = createAdminClient() as Db;
  const { error } = await db.from("build_sites").update({ portal_button: on }).eq("id", siteId).eq("project_id", projectId);
  return error ? { ok: false, error: NEED_0078 } : { ok: true };
}

/** Only public web addresses (anything goes while developing). */
function fetchable(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (allowLocal()) return u.protocol === "https:" || u.protocol === "http:";
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return !(h === "localhost" || /^[\d.]+$/.test(h) || h.includes(":") || /\.(local|internal|localhost)$/.test(h));
}

async function readSome(res: Response, max = 600_000): Promise<string> {
  const text = await res.text();
  return text.slice(0, max);
}

/**
 * "Check connection": is the site up, is the tracker tag on it, and does
 * the site's own /api/advatar/ping reach us with its key (which also
 * records a heartbeat). Saved, so the page shows the last result.
 */
export async function checkConnection(projectId: string, siteId: string): Promise<R<{ result: CheckResult; lastSeenAt: string | null; trackerSeenAt: string | null; trackerHost: string | null }>> {
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  const site = found.site;
  if (!site.live_url) return { ok: false, error: "Add the live address first." };
  if (!fetchable(site.live_url)) return { ok: false, error: "That address can't be checked from here." };

  const result: CheckResult = { live: { ok: false, status: null, error: null }, tag: null, ping: null, at: new Date().toISOString() };
  try {
    const res = await fetch(site.live_url, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "AdvatarCheck/1.0" } });
    result.live = { ok: res.status < 400, status: res.status, error: res.status < 400 ? null : `It answered with error ${res.status}.` };
    if (res.status < 400) result.tag = (await readSome(res)).includes(site.public_id);
  } catch (e) {
    const timeout = e instanceof Error && /timeout|abort/i.test(e.name + e.message);
    result.live = { ok: false, status: null, error: timeout ? "It didn't answer within 10 seconds." : "It couldn't be reached. Check the address." };
  }

  if (site.has_code && result.live.ok) {
    try {
      const pingUrl = `${new URL(site.live_url).origin}/api/advatar/ping`;
      const res = await fetch(pingUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "AdvatarCheck/1.0", accept: "application/json" } });
      let body: { ok?: unknown } | null = null;
      try {
        body = JSON.parse(await readSome(res, 10_000));
      } catch {
        body = null;
      }
      result.ping = { reached: res.ok && !!body && typeof body === "object", ok: res.ok && body?.ok === true };
    } catch {
      result.ping = { reached: false, ok: false };
    }
  }

  await db.from("build_sites").update({ check_result: result, checked_at: result.at }).eq("id", siteId);
  const { data } = await db.from("build_sites").select("last_seen_at, tracker_seen_at, tracker_host").eq("id", siteId).maybeSingle();
  return { ok: true, result, lastSeenAt: data?.last_seen_at ?? null, trackerSeenAt: data?.tracker_seen_at ?? null, trackerHost: data?.tracker_host ?? null };
}

export async function addChange(projectId: string, siteId: string, request: string, userId: string): Promise<R<{ change: ChangeRow }>> {
  const text = request.trim();
  if (text.length < 3) return { ok: false, error: "Say what you'd like changed." };
  if (text.length > 4000) return { ok: false, error: "That's too long: keep it under 4,000 characters, or split it into a few changes." };
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  const { data, error } = await db.from("build_changes").insert({ site_id: siteId, request: text, created_by: userId }).select("id, request, status, note, created_at, done_at").single();
  if (error || !data) return { ok: false, error: NEED_0078 };
  return { ok: true, change: toChange(data) };
}

export async function finishChange(projectId: string, siteId: string, changeId: string, status: "done" | "dropped" | "open", note: string): Promise<R<{ change: ChangeRow }>> {
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  const clean = note.trim().replace(/^WHAT CHANGED:\s*/i, "").slice(0, 2000) || null;
  const { data, error } = await db
    .from("build_changes")
    .update({ status, note: clean, done_at: status === "open" ? null : new Date().toISOString() })
    .eq("id", changeId)
    .eq("site_id", siteId)
    .select("id, request, status, note, created_at, done_at")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn’t save that. Try again." };
  return { ok: true, change: toChange(data) };
}

export interface LinkInput {
  name: string;
  clientId: string | null;
  /** "both": a website and a CRM, linked together as one (Website tab, Phase 3). */
  kind: "website" | "crm" | "both";
  /** The website's address, or the CRM's when kind is "crm". */
  url: string;
  hasCode: boolean;
  repo: string;
  /** kind "both": the CRM's address and whether we have its code. */
  crmUrl?: string;
  crmHasCode?: boolean;
  /** How to open one lead in their CRM, e.g. https://crm.example.com/leads/{external_id}. Optional. */
  leadUrl?: string;
}

/** "Link an existing site": a build record that's live from the start. */
export async function createLinked(input: LinkInput, userId: string): Promise<R<{ id: string }>> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give it a name, e.g. “Hope Trust website”." };
  if (name.length > 120) return { ok: false, error: "Keep the name under 120 characters." };
  if (input.kind !== "website" && input.kind !== "crm" && input.kind !== "both") return { ok: false, error: "Choose website, CRM or both." };
  const live = cleanSiteUrl(input.url, allowLocal());
  if (!live) {
    return { ok: false, error: input.kind === "crm" ? "The CRM's address doesn't look right. It should look like https://their-crm.co.uk." : "That address doesn't look right. It should look like https://theirsite.co.uk." };
  }
  let crmLive: string | null = null;
  if (input.kind === "both") {
    crmLive = cleanSiteUrl(input.crmUrl ?? "", allowLocal());
    if (!crmLive) return { ok: false, error: "The CRM's address doesn't look right. It should look like https://their-crm.co.uk." };
    if (crmLive === live) return { ok: false, error: "The website and the CRM have the same address. If they're one app, connect it as a CRM." };
  }
  let lead: string | null = null;
  if (input.kind !== "website" && input.leadUrl?.trim()) {
    lead = cleanLeadLink(input.leadUrl, allowLocal());
    if (!lead) return { ok: false, error: "The lead link doesn't look right. It should look like https://their-crm.co.uk/leads/{external_id}." };
  }
  let repo: string | null = null;
  if (input.hasCode && input.repo.trim()) {
    repo = cleanRepoUrl(input.repo);
    if (!repo) return { ok: false, error: "That code store doesn't look right. It should look like https://github.com/owner/name." };
  }
  const db = createAdminClient() as Db;
  if (input.clientId) {
    const { data: c } = await db.from("clients").select("id").eq("id", input.clientId).maybeSingle();
    if (!c) return { ok: false, error: "That client wasn't found." };
  }
  const { data: project, error } = await db
    .from("build_projects")
    .insert({ name, kind: input.kind, client_id: input.clientId, status: "live", mode: "linked", live_url: live, created_by: userId })
    .select("id")
    .single();
  if (error || !project) return { ok: false, error: /mode/.test(error?.message ?? "") ? NEED_0078 : "Couldn’t save it. Try again." };
  const rows =
    input.kind === "both"
      ? [
          { project_id: project.id, role: "site", live_url: live, repo_url: repo, has_code: input.hasCode, needs_database: false },
          { project_id: project.id, role: "crm", live_url: crmLive, repo_url: null, has_code: input.crmHasCode ?? input.hasCode, needs_database: false },
        ]
      : [{ project_id: project.id, role: input.kind === "crm" ? "crm" : "site", live_url: live, repo_url: repo, has_code: input.hasCode, needs_database: false }];
  const { error: siteError } = await db.from("build_sites").insert(rows);
  if (siteError) {
    await db.from("build_projects").delete().eq("id", project.id);
    return { ok: false, error: NEED_0078 };
  }
  // The lead link arrives with 0079; without it the rest is still linked.
  if (lead) await db.from("build_sites").update({ lead_link: lead }).eq("project_id", project.id).eq("role", "crm");
  return { ok: true, id: project.id };
}

/** Change the details of a linked site. */
export async function updateLinked(projectId: string, siteId: string, input: { name: string; clientId: string | null; hasCode: boolean }): Promise<R> {
  const name = input.name.trim();
  if (!name || name.length > 120) return { ok: false, error: "Give it a name (under 120 characters)." };
  const db = createAdminClient() as Db;
  const found = await siteOf(db, projectId, siteId);
  if ("error" in found) return { ok: false, error: found.error! };
  if (input.clientId) {
    const { data: c } = await db.from("clients").select("id").eq("id", input.clientId).maybeSingle();
    if (!c) return { ok: false, error: "That client wasn't found." };
  }
  await db.from("build_projects").update({ name, client_id: input.clientId }).eq("id", projectId);
  await db.from("build_sites").update({ has_code: input.hasCode }).eq("id", siteId);
  return { ok: true };
}

/** Project mode, or 'auto' before 0078. */
export async function projectMode(db: Db, projectId: string): Promise<"auto" | "manual" | "linked"> {
  const { data, error } = await db.from("build_projects").select("mode").eq("id", projectId).maybeSingle();
  if (error || !data?.mode) return "auto";
  return data.mode;
}
