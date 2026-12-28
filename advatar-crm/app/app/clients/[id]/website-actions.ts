"use server";

import { plain as plainWords } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { ceoSession } from "@/lib/builder/server";
import { checkConnection, createLinked } from "@/lib/builder/manual-server";
import { logActivity } from "@/lib/activity";

/**
 * Connecting a client's website and/or CRM from their Website tab
 * (Phase 3). The same as Builder → Link an existing site, with the
 * client already chosen. CEO only: builds, keys and connections are the
 * CEO's (0075, 0078).
 */

export interface ConnectInput {
  kind: "website" | "crm" | "both";
  /** The website's address, or the CRM's when kind is "crm". */
  url: string;
  hasCode: boolean;
  crmUrl?: string;
  crmHasCode?: boolean;
  leadUrl?: string;
}

const WHAT = { website: "website", crm: "CRM", both: "website and CRM" } as const;

export async function connectSiteAction(clientId: string, input: ConnectInput): Promise<{ ok: true; projectId: string } | { ok: false; error: string }> {
  const s = await ceoSession();
  if (!s) return { ok: false, error: "Only the CEO can connect a website or CRM." };
  if (!input || !["website", "crm", "both"].includes(input.kind)) return { ok: false, error: "Choose website, CRM or both." };
  const { data: client } = await s.db.from("clients").select("id, name").eq("id", clientId).maybeSingle();
  if (!client) return { ok: false, error: "That client wasn't found." };
  try {
    const res = await createLinked(
      {
        name: `${client.name} ${WHAT[input.kind]}`.slice(0, 120),
        clientId,
        kind: input.kind,
        url: String(input.url ?? ""),
        hasCode: input.hasCode !== false,
        repo: "",
        crmUrl: input.crmUrl ? String(input.crmUrl) : undefined,
        crmHasCode: input.crmHasCode,
        leadUrl: input.leadUrl ? String(input.leadUrl) : undefined,
      },
      s.userId
    );
    if (!res.ok) return res;
    // Check each part straight away; the result shows on the tab.
    const { data: sites } = await s.db.from("build_sites").select("id").eq("project_id", res.id);
    await Promise.all(((sites ?? []) as { id: string }[]).map((x) => checkConnection(res.id, x.id).catch(() => null)));
    await logActivity(s.db, { clientId, kind: "website_connected", summary: `Their ${WHAT[input.kind]} was added on the Website tab`, actorId: s.userId });
    revalidatePath(`/app/clients/${clientId}`);
    revalidatePath("/app/builder");
    return { ok: true, projectId: res.id };
  } catch (e) {
    return { ok: false, error: plainWords(e instanceof Error ? e.message.slice(0, 200) : null) };
  }
}
