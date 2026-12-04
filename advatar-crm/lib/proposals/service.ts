import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Choice, ProposalContent } from "./content";
import { contractText, money, planText, totals, type Totals } from "./pricing";

/**
 * What a client signed up for, from the proposal they paid: the
 * package, everything in it with its price, extras, the plan and the
 * agreement they accepted. Shown to the client as "Your service" in
 * their portal, and to the team on the client's Package tab.
 *
 * Read with the service key, because proposals are the sales team's
 * (0057) and a client login can't read them. Callers must already know
 * the person may see this client: the portal passes the client's own
 * id, and the client page has loaded the client under its own rules.
 */

export interface ClientService {
  proposalId: string;
  dealId: string;
  packageName: string;
  tagline: string | null;
  startedOn: string;
  plan: Choice["plan"];
  planText: string;
  monthly: string;
  totals: Totals;
  /** The agreement as they accepted it. */
  agreement: string;
  agreedOn: string | null;
  paymentMethod: string | null;
}

export async function loadClientService(clientId: string): Promise<ClientService | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("proposals")
      .select("id, deal_id, content, choice, paid_at, accepted_at, accepted_email, payment_method, proposal_deals(business_name, contact_name, email)")
      .eq("client_id", clientId)
      .not("paid_at", "is", null)
      .order("paid_at", { ascending: false })
      .limit(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = ((data ?? []) as any[])[0];
    if (!row?.choice || !row.content) return null;
    const content = row.content as ProposalContent;
    const choice = row.choice as Choice;
    const t = totals(content, choice);
    const pkg = content.packages.find((p) => p.id === choice.package);

    const { data: acc } = await admin
      .from("proposal_acceptances")
      .select("contract_text, accepted_at")
      .eq("proposal_id", row.id)
      .order("accepted_at", { ascending: false })
      .limit(1);
    const accepted = ((acc ?? []) as { contract_text: string; accepted_at: string }[])[0];
    const deal = row.proposal_deals ?? {};

    return {
      proposalId: row.id,
      dealId: row.deal_id,
      packageName: pkg?.name ?? choice.package,
      tagline: pkg?.tagline?.trim() || null,
      startedOn: row.paid_at,
      plan: choice.plan,
      planText: planText(content, t, choice.plan),
      monthly: money(t.monthly),
      totals: t,
      agreement:
        accepted?.contract_text ??
        contractText(content, choice, { business: deal.business_name ?? "", contact: deal.contact_name ?? null, email: row.accepted_email ?? deal.email ?? null }, new Date(row.accepted_at ?? row.paid_at)),
      agreedOn: accepted?.accepted_at ?? row.accepted_at ?? null,
      paymentMethod: row.payment_method ?? null,
    };
  } catch {
    return null;
  }
}
