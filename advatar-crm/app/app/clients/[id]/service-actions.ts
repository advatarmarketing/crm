"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import type { Choice, ProposalContent } from "@/lib/proposals/content";
import { cleanDeliverables, fromProposal, isPackageId, type Deliverables } from "@/lib/service-view";

/**
 * Setting up "Your service" for a client (0080).
 *
 * Every write goes through the caller's own session, so 0080's row
 * level security decides: the CEO, or an operations manager on that
 * client. Proposals and templates are read the same way, so only
 * what the caller may see can be used.
 */

export interface ServiceResult {
  error: string | null;
  deliverables?: Deliverables;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

function friendly(message: string, code?: string): string {
  if (code === "42P01" || code === "PGRST205" || /client_service/.test(message)) {
    return "This needs database update 0080 first (see WHICH_MIGRATIONS.sql).";
  }
  if (/row-level security|violates row-level/i.test(message)) {
    return "Only the CEO, or an operations manager on this client, can set this up.";
  }
  return plain({ message, code });
}

async function signedIn() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase: supabase as Db, user };
}

function refresh(clientId: string) {
  revalidatePath(`/app/clients/${clientId}`);
  revalidatePath("/app/clients");
  revalidatePath("/app/portal", "layout");
}

async function save(
  supabase: Db,
  clientId: string,
  row: { source: "proposal" | "template" | "manual"; proposal_id?: string | null; template_id?: string | null; package_id?: string | null; content: Deliverables; shown?: boolean }
): Promise<string | null> {
  const { data, error } = await supabase
    .from("client_service")
    .upsert({ client_id: clientId, proposal_id: null, template_id: null, package_id: null, ...row }, { onConflict: "client_id" })
    .select("client_id");
  if (error) return friendly(error.message, error.code);
  if (!data?.length) return "Only the CEO, or an operations manager on this client, can set this up.";
  return null;
}

/** Use one of the packages from any proposal, whatever name it was made under. */
export async function applyProposalAction(clientId: string, proposalId: string, packageId: string): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!isPackageId(packageId)) return { error: "Choose which package they're on." };

  const { data: p, error } = await supabase
    .from("proposals")
    .select("id, deal_id, content, choice, paid_at, client_id, proposal_deals(business_name, client_id)")
    .eq("id", proposalId)
    .maybeSingle();
  if (error) return { error: friendly(error.message, error.code) };
  if (!p?.content) return { error: "That proposal couldn't be found." };

  const content = p.content as ProposalContent;
  if (!content.packages?.some((x) => x.id === packageId)) return { error: "That package isn't in this proposal." };
  const chosen = (p.choice as Choice | null) ?? null;
  // Their extras come along only with the package they chose.
  const choice: Partial<Choice> = chosen?.package === packageId ? chosen : { package: packageId, plan: "monthly", extras: {} };
  const deliverables = fromProposal(content, choice, p.paid_at ? String(p.paid_at).slice(0, 10) : "");
  if (!deliverables.sections.length) return { error: "That package has nothing in it to show. Choose another, or start blank." };

  const problem = await save(supabase, clientId, { source: "proposal", proposal_id: p.id, package_id: packageId, content: deliverables });
  if (problem) return { error: problem };

  // Connect the proposal to this client, so the deal, commission and
  // the Replier all know who it's for. Only where nothing is set yet.
  const deal = p.proposal_deals as { client_id?: string | null } | null;
  if (!deal?.client_id) await supabase.from("proposal_deals").update({ client_id: clientId }).eq("id", p.deal_id);
  if (p.paid_at && !p.client_id) await supabase.from("proposals").update({ client_id: clientId }).eq("id", p.id);

  await logActivity(supabase, { clientId, kind: "service_set", summary: `"Your service" set from a proposal: ${deliverables.name}`, actorId: user.id });
  refresh(clientId);
  return { error: null, deliverables };
}

/** Start from one of the saved proposal templates. */
export async function applyTemplateAction(clientId: string, templateId: string, packageId: string): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!isPackageId(packageId)) return { error: "Choose which package they're on." };
  const { data: t, error } = await supabase.from("proposal_templates").select("id, content").eq("id", templateId).maybeSingle();
  if (error) return { error: friendly(error.message, error.code) };
  if (!t?.content) return { error: "That template couldn't be found." };
  const deliverables = fromProposal(t.content as ProposalContent, { package: packageId, plan: "monthly", extras: {} });
  if (!deliverables.sections.length) return { error: "That package has nothing in it to show. Choose another, or start blank." };
  const problem = await save(supabase, clientId, { source: "template", template_id: t.id, package_id: packageId, content: deliverables });
  if (problem) return { error: problem };
  await logActivity(supabase, { clientId, kind: "service_set", summary: `"Your service" set from a template: ${deliverables.name}`, actorId: user.id });
  refresh(clientId);
  return { error: null, deliverables };
}

/** Save the list as typed or edited on the client's page. */
export async function saveServiceAction(clientId: string, input: unknown): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const parsed = cleanDeliverables(input);
  if (!parsed.ok) return { error: parsed.error };

  // Keep where it came from; a brand-new list is typed in.
  const { data: existing } = await supabase.from("client_service").select("source, proposal_id, template_id, package_id, shown").eq("client_id", clientId).maybeSingle();
  const problem = await save(supabase, clientId, {
    source: existing?.source ?? "manual",
    proposal_id: existing?.proposal_id ?? null,
    template_id: existing?.template_id ?? null,
    package_id: existing?.package_id ?? null,
    shown: existing?.shown ?? true,
    content: parsed.value,
  });
  if (problem) return { error: problem };
  await logActivity(supabase, { clientId, kind: "service_set", summary: `"Your service" updated: ${parsed.value.name}`, actorId: user.id });
  refresh(clientId);
  return { error: null, deliverables: parsed.value };
}

/** Show or hide the page for the client. */
export async function setServiceShownAction(clientId: string, shown: boolean): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase.from("client_service").update({ shown: Boolean(shown) }).eq("client_id", clientId).select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!data?.length) return { error: "Save it first, then you can hide or show it." };
  refresh(clientId);
  return { error: null };
}

/**
 * "Show the price to the client" (0084), off by default. The number is
 * never saved here: the page works it out from the proposal they paid
 * or their Payment agreement. A client whose page is still made from
 * the paid proposal gets it saved first, exactly as it is, so the
 * switch has somewhere to live.
 */
export async function setServicePriceAction(clientId: string, on: boolean): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const show = on === true;
  const { data, error } = await supabase.from("client_service").update({ show_price: show }).eq("client_id", clientId).select("client_id");
  if (error) return { error: priceProblem(error) };
  if (!data?.length) {
    // Nothing saved yet: save what the paid proposal gives, with the switch.
    const { data: rows } = await supabase
      .from("proposals")
      .select("id, content, choice, paid_at")
      .eq("client_id", clientId)
      .not("paid_at", "is", null)
      .order("paid_at", { ascending: false })
      .limit(1);
    const p = ((rows ?? []) as Db[])[0];
    if (!p?.content || !p.choice) return { error: "Set up their \"Your service\" first, then you can show the price." };
    const deliverables = fromProposal(p.content as ProposalContent, p.choice as Choice, p.paid_at ? String(p.paid_at).slice(0, 10) : "");
    const { data: added, error: addError } = await supabase
      .from("client_service")
      .upsert(
        { client_id: clientId, source: "proposal", proposal_id: p.id, template_id: null, package_id: (p.choice as Choice).package, content: deliverables, show_price: show },
        { onConflict: "client_id" }
      )
      .select("client_id");
    if (addError) return { error: priceProblem(addError) };
    if (!added?.length) return { error: "Only the CEO, or an operations manager on this client, can change this." };
  }
  await logActivity(supabase, { clientId, kind: "service_set", summary: show ? `"Your service" now shows the client their price` : `"Your service" no longer shows the client their price`, actorId: user.id });
  refresh(clientId);
  return { error: null };
}

function priceProblem(error: { message: string; code?: string }): string {
  if (error.code === "42703" || error.code === "PGRST204" || /show_price/.test(error.message)) return "This needs database update 0084 first (see WHICH_MIGRATIONS.sql).";
  return friendly(error.message, error.code);
}

/** Remove what was set up: back to the paid proposal (if any). */
export async function clearServiceAction(clientId: string): Promise<ServiceResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { error } = await supabase.from("client_service").delete().eq("client_id", clientId);
  if (error) return { error: friendly(error.message, error.code) };
  await logActivity(supabase, { clientId, kind: "service_set", summary: `"Your service" cleared`, actorId: user.id });
  refresh(clientId);
  return { error: null };
}
