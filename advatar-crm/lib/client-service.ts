import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Choice, ProposalContent } from "@/lib/proposals/content";
import { fromProposal, packagesOf, readDeliverables, type Deliverables } from "@/lib/service-view";

/**
 * "Your service" (0080): the deliverables a client sees, with no
 * prices, worked out in one place for the portal, the client page and
 * the Clients list.
 *
 * In order:
 * 1. what the team set up for the client (client_service), or
 * 2. the proposal they paid, worked out from it every time (as before).
 *
 * Read with the service key, because proposals belong to the sales
 * team and a client login can't read them. Callers must already know
 * the person may see this client: the portal passes the client's own
 * id, and the client page has loaded the client under its own rules.
 */

export type ServiceOrigin = "saved" | "paid";

export interface ServiceState {
  /** false before 0080: only the paid-proposal fallback works. */
  available: boolean;
  deliverables: Deliverables | null;
  origin: ServiceOrigin | null;
  /** Whether the client sees it. A saved row can be switched off. */
  shown: boolean;
  saved: {
    source: "proposal" | "template" | "manual";
    proposalId: string | null;
    templateId: string | null;
    packageId: string | null;
    updatedAt: string | null;
  } | null;
  /** The paid proposal, when there is one (for the team's label). */
  paid: { proposalId: string; dealId: string; business: string } | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const day = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10) : "");

function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /client_service/.test(error.message ?? "");
}

async function paidProposal(admin: Db, clientId: string) {
  const { data } = await admin
    .from("proposals")
    .select("id, deal_id, content, choice, paid_at, proposal_deals(business_name)")
    .eq("client_id", clientId)
    .not("paid_at", "is", null)
    .order("paid_at", { ascending: false })
    .limit(1);
  const row = ((data ?? []) as Db[])[0];
  if (!row?.content || !row.choice) return null;
  return row as { id: string; deal_id: string; content: ProposalContent; choice: Choice; paid_at: string; proposal_deals?: { business_name?: string } | null };
}

export async function loadService(clientId: string, opts: { forClient?: boolean } = {}): Promise<ServiceState> {
  const empty: ServiceState = { available: true, deliverables: null, origin: null, shown: false, saved: null, paid: null };
  let admin: Db;
  try {
    admin = createAdminClient();
  } catch {
    return { ...empty, available: false };
  }
  const state: ServiceState = { ...empty };

  const { data: row, error } = await admin.from("client_service").select("*").eq("client_id", clientId).maybeSingle();
  if (missingTable(error)) state.available = false;

  const paid = await paidProposal(admin, clientId).catch(() => null);
  if (paid) state.paid = { proposalId: paid.id, dealId: paid.deal_id, business: paid.proposal_deals?.business_name ?? "" };

  if (row) {
    state.saved = {
      source: row.source,
      proposalId: row.proposal_id ?? null,
      templateId: row.template_id ?? null,
      packageId: row.package_id ?? null,
      updatedAt: row.updated_at ?? null,
    };
    const d = readDeliverables(row.content);
    if (d) {
      state.deliverables = d;
      state.origin = "saved";
      state.shown = row.shown !== false;
    }
  } else if (paid) {
    state.deliverables = fromProposal(paid.content, paid.choice, day(paid.paid_at));
    state.origin = "paid";
    state.shown = true;
  }

  // The client only ever gets what's switched on.
  if (opts.forClient && !state.shown) return { ...state, deliverables: null };
  return state;
}

/** Proposals the team can pick from, whatever name they were made under. */
export interface ProposalOption {
  id: string;
  business: string;
  version: number;
  status: string;
  date: string;
  dealClientId: string | null;
  clientId: string | null;
  packages: { id: string; name: string }[];
  chosen: string | null;
  hasExtras: boolean;
}

export interface TemplateOption {
  id: string;
  name: string;
  packages: { id: string; name: string }[];
}

/**
 * Every proposal and template, for the picker on the client's page.
 * Read through the caller's own session, so it only lists what they
 * may see (the CEO and operations managers see them all).
 */
export async function serviceOptions(supabase: Db): Promise<{ proposals: ProposalOption[]; templates: TemplateOption[] }> {
  const pk = (packages: unknown) => {
    try {
      return packagesOf({ packages: Array.isArray(packages) ? packages : [] } as ProposalContent);
    } catch {
      return [];
    }
  };
  const [{ data: props }, { data: temps }] = await Promise.all([
    supabase
      .from("proposals")
      .select("id, version, status, created_at, sent_at, paid_at, client_id, choice, packages:content->packages, proposal_deals(business_name, client_id)")
      .neq("status", "superseded")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("proposal_templates").select("id, name, packages:content->packages").order("name").limit(200),
  ]);
  const proposals: ProposalOption[] = ((props ?? []) as Db[]).map((p) => ({
    id: p.id,
    business: p.proposal_deals?.business_name ?? "(no name)",
    version: p.version ?? 1,
    status: p.status,
    date: day(p.paid_at ?? p.sent_at ?? p.created_at),
    dealClientId: p.proposal_deals?.client_id ?? null,
    clientId: p.client_id ?? null,
    packages: pk(p.packages),
    chosen: (p.choice as Choice | null)?.package ?? null,
    hasExtras: Object.keys((p.choice as Choice | null)?.extras ?? {}).length > 0,
  }));
  const templates: TemplateOption[] = ((temps ?? []) as Db[]).map((t) => ({ id: t.id, name: t.name, packages: pk(t.packages) }));
  return { proposals, templates };
}

/** Lower-case letters and digits only, for matching names loosely. */
export function looseName(s: string): string {
  return (s || "").toLowerCase().replace(/\b(ltd|limited|llp|plc|the|co|uk)\b/g, "").replace(/[^a-z0-9]/g, "");
}

/** Proposals that probably belong to this client: linked to them, or a similar name. */
export function suggestFor(client: { id: string; name: string }, proposals: ProposalOption[]): ProposalOption[] {
  const me = looseName(client.name);
  return proposals
    .filter((p) => {
      if (p.clientId === client.id || p.dealClientId === client.id) return true;
      const them = looseName(p.business);
      return me.length >= 3 && them.length >= 3 && (me.includes(them) || them.includes(me));
    })
    .slice(0, 5);
}

/**
 * Active clients whose "Your service" isn't set up: no saved list and
 * no paid proposal. For the reminder on the Clients page.
 */
export async function clientsWithoutService(clientIds: string[]): Promise<{ ids: Set<string>; available: boolean }> {
  if (!clientIds.length) return { ids: new Set(), available: true };
  let admin: Db;
  try {
    admin = createAdminClient();
  } catch {
    return { ids: new Set(), available: false };
  }
  const [{ data: saved, error }, { data: paid }] = await Promise.all([
    admin.from("client_service").select("client_id, content").in("client_id", clientIds),
    admin.from("proposals").select("client_id").in("client_id", clientIds).not("paid_at", "is", null),
  ]);
  if (error) return { ids: new Set(), available: false };
  const done = new Set<string>();
  for (const r of (saved ?? []) as Db[]) if (readDeliverables(r.content)) done.add(r.client_id);
  for (const r of (paid ?? []) as Db[]) if (r.client_id) done.add(r.client_id);
  return { ids: new Set(clientIds.filter((id) => !done.has(id))), available: true };
}
