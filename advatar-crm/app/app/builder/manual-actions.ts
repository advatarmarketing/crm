"use server";

import { plain as plainWords } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { ceoSession } from "@/lib/builder/server";
import { loadView, type SiteView } from "@/lib/builder/jobs";
import {
  addChange,
  checkConnection,
  createLinked,
  finishChange,
  makeKey,
  saveLinks,
  setPackStep,
  setPortalButton,
  setPortalStats,
  startManual,
  updateLinked,
  type ChangeRow,
  type CheckResult,
  type LinkInput,
} from "@/lib/builder/manual-server";

/**
 * Manual mode (0078): building with Claude Code, linking sites, checking
 * the connection and change prompts. CEO only.
 */

const CEO_ONLY = "Only the CEO can use the builder.";
type Fail = { ok: false; error: string };

function plain(e: unknown): Fail {
  return { ok: false, error: plainWords(e instanceof Error ? e.message.slice(0, 200) : null) };
}

export async function startManualAction(projectId: string): Promise<{ ok: true; sites: SiteView[] } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await startManual(projectId);
    if (!res.ok) return res;
    revalidatePath("/app/builder");
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return plain(e);
  }
}

export async function saveLinksAction(projectId: string, siteId: string, siteUrl: string, repoUrl: string, leadUrl?: string): Promise<{ ok: true; sites: SiteView[]; status: string } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await saveLinks(projectId, siteId, siteUrl, repoUrl, leadUrl);
    if (!res.ok) return res;
    // Check straight away; the result shows on the site.
    await checkConnection(projectId, siteId).catch(() => null);
    const { data } = await s.db.from("build_projects").select("status").eq("id", projectId).maybeSingle();
    revalidatePath("/app/builder");
    return { ok: true, sites: await loadView(projectId), status: data?.status ?? "building" };
  } catch (e) {
    return plain(e);
  }
}

export async function makeKeyAction(projectId: string, siteId: string): Promise<{ ok: true; key: string; hint: string } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    return await makeKey(projectId, siteId);
  } catch (e) {
    return plain(e);
  }
}

export async function packStepAction(projectId: string, siteId: string, step: string, done: boolean): Promise<{ ok: true; packDone: string[] } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    return await setPackStep(projectId, siteId, step, done);
  } catch (e) {
    return plain(e);
  }
}

export async function portalButtonAction(projectId: string, siteId: string, on: boolean): Promise<{ ok: true } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    return await setPortalButton(projectId, siteId, on);
  } catch (e) {
    return plain(e);
  }
}

export async function portalStatsAction(projectId: string, siteId: string, on: boolean): Promise<{ ok: true } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await setPortalStats(projectId, siteId, on);
    if (res.ok) revalidatePath("/app/portal");
    return res.ok ? res : { ok: false, error: "Run the 0079 database update in Supabase first." };
  } catch (e) {
    return plain(e);
  }
}

export async function checkConnectionAction(
  projectId: string,
  siteId: string
): Promise<{ ok: true; result: CheckResult; lastSeenAt: string | null; trackerSeenAt: string | null; trackerHost: string | null } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    return await checkConnection(projectId, siteId);
  } catch (e) {
    return plain(e);
  }
}

export async function addChangeAction(projectId: string, siteId: string, request: string): Promise<{ ok: true; change: ChangeRow } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    return await addChange(projectId, siteId, request, s.userId);
  } catch (e) {
    return plain(e);
  }
}

export async function finishChangeAction(projectId: string, siteId: string, changeId: string, status: "done" | "dropped" | "open", note: string): Promise<{ ok: true; change: ChangeRow } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  if (!["done", "dropped", "open"].includes(status)) return { ok: false, error: "Unknown status." };
  try {
    return await finishChange(projectId, siteId, changeId, status, note);
  } catch (e) {
    return plain(e);
  }
}

export async function createLinkedAction(input: LinkInput): Promise<{ ok: true; id: string } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await createLinked(input, s.userId);
    if (res.ok) revalidatePath("/app/builder");
    return res;
  } catch (e) {
    return plain(e);
  }
}

export async function updateLinkedAction(projectId: string, siteId: string, input: { name: string; clientId: string | null; hasCode: boolean }): Promise<{ ok: true; sites: SiteView[] } | Fail> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: CEO_ONLY };
  try {
    const res = await updateLinked(projectId, siteId, input);
    if (!res.ok) return res;
    revalidatePath("/app/builder");
    return { ok: true, sites: await loadView(projectId) };
  } catch (e) {
    return plain(e);
  }
}
