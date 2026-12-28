"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { defaultContent, DEFAULT_MESSAGE, PACKAGE_IDS, type PackageId, type ProposalContent } from "@/lib/proposals/content";
import { parseContent } from "@/lib/proposals/schema";
import { draftProposal } from "@/lib/sales/draft";
import { CALL_COLUMNS, loadScript, saidIn } from "@/lib/sales/load";
import { recordingMatched } from "@/lib/sales/recordings";
import { reviewCall } from "@/lib/sales/review";
import type { SaidLine } from "@/lib/sales/ground";
import type { Line } from "@/lib/sales/fathom";
import type { Review, SalesCall } from "@/lib/sales/types";
import { plainError } from "@/lib/system-format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function whoAmI() {
  const supabase = createClient() as Db;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (data?.role ?? "") as string;
  return ["ceo", "operations_manager", "staff"].includes(role) ? { supabase, id: user.id as string, role } : null;
}
const NO = "You can't do that from this login.";

/**
 * "Draft proposal": reads the calls, typed answers and notes this person
 * can see, and makes a draft in the normal builder. It's a draft: the CEO
 * still approves it, and nothing goes to the client.
 */
export async function draftProposalAction(clientId: string, templateId: string | null): Promise<{ error: string | null; proposalId?: string }> {
  const me = await whoAmI();
  if (!me) return { error: NO };
  const { supabase } = me;
  const [client, calls, recs, activity, tpl, script] = await Promise.all([
    supabase.from("clients").select("id, name, contact_name, contact_email, notes").eq("id", clientId).maybeSingle(),
    supabase.from("sales_calls").select(CALL_COLUMNS).eq("client_id", clientId).order("started_at", { ascending: false }).limit(6),
    supabase.from("fathom_calls").select("summary, transcript").eq("client_id", clientId).order("received_at", { ascending: false }).limit(4),
    supabase.from("client_activity").select("summary, meta").eq("client_id", clientId).in("kind", ["contact_logged", "note"]).order("created_at", { ascending: false }).limit(15),
    templateId ? supabase.from("proposal_templates").select("id, content, message").eq("id", templateId).maybeSingle() : { data: null },
    loadScript(supabase),
  ]);
  const c = client.data;
  if (!c) return { error: "You can't open this client." };
  if (calls.error) return { error: "Run database update 0090 in Supabase first." };

  const runs = (calls.data ?? []) as SalesCall[];
  const answers = runs.flatMap((r) => Object.values(r.answers ?? {}).map((a) => ({ field: a.field, question: a.q, answer: a.a })));
  const said: SaidLine[] = [
    ...answers.map((a) => ({ text: a.answer, who: "answers" as const })),
    ...((recs.data ?? []) as { summary: string | null; transcript: Line[] | null }[]).flatMap(saidIn),
    ...[c.notes, ...runs.map((r) => r.notes), ...((activity.data ?? []) as Db[]).map((a) => [a.summary, a.meta?.note, a.meta?.outcome].filter((x) => typeof x === "string").join(". "))]
      .filter((x): x is string => Boolean(x?.trim()))
      .map((text) => ({ text, who: "notes" as const })),
  ];
  if (!answers.length && !(recs.data ?? []).some((r: Db) => r.summary?.trim() || r.transcript?.length))
    return { error: "There's nothing to draft it from yet. Fill in the answers in call mode, or paste the call's summary below." };

  let template: ProposalContent = defaultContent();
  let message = DEFAULT_MESSAGE;
  if (templateId) {
    const parsed = tpl.data ? parseContent(tpl.data.content) : null;
    if (!parsed?.ok) return { error: `That template has a problem${parsed && !parsed.ok ? ` (${parsed.error})` : ""}. Fix it on Prospects, or pick another.` };
    template = parsed.content;
    message = tpl.data.message || DEFAULT_MESSAGE;
  }

  const questions: Record<string, string> = {};
  for (const s of script.rows) if (s.field && !questions[s.field]) questions[s.field] = s.title;
  const r = await draftProposal({ business: c.name?.trim() || "their business", contact: c.contact_name, template, said, answers, approvals: await approvalsFor(template), questions, clientId });
  if (!r.ok) return { error: r.error };
  const checked = parseContent(r.content);
  if (!checked.ok) return { error: `The draft didn't come out right (${checked.error}). Try again.` };
  if (!c.contact_email?.trim()) r.ask.push({ what: "Their email address", question: null });

  // Their open deal, or a new one.
  const { data: open } = await supabase.from("proposal_deals").select("id").eq("client_id", clientId).eq("status", "open").order("updated_at", { ascending: false }).limit(1);
  let dealId = open?.[0]?.id as string | undefined;
  if (!dealId) {
    const { data, error } = await supabase
      .from("proposal_deals")
      .insert({ business_name: c.name, contact_name: c.contact_name || null, email: c.contact_email?.trim().toLowerCase() || null, client_id: clientId, owner_id: me.id })
      .select("id")
      .single();
    if (error || !data) return { error: plainError(error?.message ?? "Couldn't start the deal.") };
    dealId = data.id as string;
  }
  const { data: top } = await supabase.from("proposals").select("version").eq("deal_id", dealId).order("version", { ascending: false }).limit(1);
  const { data: made, error } = await supabase
    .from("proposals")
    .insert({ deal_id: dealId, version: (top?.[0]?.version ?? 0) + 1, content: checked.content, message, created_by: me.id })
    .select("id")
    .single();
  if (error || !made) return { error: plainError(error?.message ?? "Couldn't save the draft.") };
  const src = await supabase.from("proposal_sources").insert({ proposal_id: made.id, facts: r.facts, ask: r.ask, decide: r.decide });
  if (src.error) console.error("draft sources weren't saved", src.error.message);
  // Remember the CEO's choice of template for next time.
  if (me.role === "ceo" && templateId) await supabase.from("system_settings").update({ sales_template_id: templateId }).eq("id", true);
  revalidatePath("/app/prospects");
  revalidatePath(`/app/clients/${clientId}`);
  return { error: null, proposalId: made.id };
}

/** Whether each package includes their OK before we post: from the CRM package with the same name. */
async function approvalsFor(c: ProposalContent): Promise<Partial<Record<PackageId, boolean>>> {
  const { data } = await (createAdminClient() as Db).from("package_presets").select("name, revisions");
  const out: Partial<Record<PackageId, boolean>> = {};
  for (const id of PACKAGE_IDS) {
    const name = c.packages.find((p) => p.id === id)?.name.trim().toLowerCase();
    const p = ((data ?? []) as { name: string; revisions: string }[]).find((x) => x.name.trim().toLowerCase() === name);
    if (p) out[id] = p.revisions !== "none";
  }
  return out;
}

/** "See how it went". Made once, the first time it's opened, then kept. */
export async function reviewCallAction(callId: string): Promise<{ error: string | null; review?: Review }> {
  const me = await whoAmI();
  if (!me) return { error: NO };
  const { data: c } = await me.supabase.from("fathom_calls").select("id, client_id, title, summary, transcript, person_id, created_by, sales_call_id, received_at, started_at, sales_calls(call)").eq("id", callId).maybeSingle();
  const person = c?.person_id ?? c?.created_by ?? null;
  if (!c || (me.role !== "ceo" && person !== me.id)) return { error: "Only the person on the call and the CEO can see this." };
  const { data: had } = await me.supabase.from("call_reviews").select("*").eq("call_id", callId).maybeSingle();
  if (had) return { error: null, review: had };

  let call = c.sales_calls?.call as string | undefined;
  if (!call) {
    // Not run in call mode: the first call with someone is the discovery call, unless its name says otherwise.
    const { count } = await me.supabase.from("fathom_calls").select("id", { count: "exact", head: true }).eq("client_id", c.client_id).lt("received_at", c.received_at);
    call = /discovery/i.test(c.title ?? "") ? "discovery" : /formal|proposal/i.test(c.title ?? "") || (count ?? 0) > 0 ? "meeting" : "discovery";
  }
  const lines = (c.transcript ?? []) as Line[];
  const said = saidIn({ summary: lines.length ? null : c.summary, transcript: lines });
  if (!said.length) return { error: "There are no words from this call yet. Paste its summary first." };
  const [{ rows }, points, booked] = await Promise.all([
    loadScript(me.supabase),
    // Empty until 0091 is run: the review works without a score.
    me.supabase.from("training_items").select("key, title, learn").eq("kind", "point").eq("active", true).order("position").limit(10),
    c.started_at
      ? me.supabase.from("schedule_events").select("starts_at").eq("client_id", c.client_id).gte("starts_at", new Date(Date.parse(c.started_at) - 3600000).toISOString()).lte("starts_at", new Date(Date.parse(c.started_at) + 3600000).toISOString()).limit(1)
      : { data: null },
  ]);
  const late = booked.data?.[0] ? Math.round((Date.parse(c.started_at) - Date.parse(booked.data[0].starts_at)) / 60000) : null;
  const r = await reviewCall({
    said,
    lines,
    script: rows,
    call,
    clientId: c.client_id,
    points: points.data?.length === 10 ? points.data : undefined,
    timing: late === null ? null : late > 2 ? `The call started ${late} minutes after its booked time.` : "The call started on time.",
  });
  if (!r.ok) return { error: r.error };
  // Written by the server: nobody can write their own review.
  const { error } = await (createAdminClient() as Db).from("call_reviews").upsert({ call_id: callId, client_id: c.client_id, person_id: person, ...r.review }, { onConflict: "call_id", ignoreDuplicates: true });
  if (error) return { error: plainError(error.message) };
  revalidatePath(`/app/clients/${c.client_id}`);
  return { error: null, review: { call_id: callId, ...r.review } };
}

/** A recording we couldn't place: the CEO says whose it was, adds a new lead, or says it wasn't a client call. */
export async function placeCallAction(callId: string, to: { clientId: string } | { newLead: string } | { none: true }): Promise<{ error: string | null; clientId?: string }> {
  const me = await whoAmI();
  if (me?.role !== "ceo") return { error: "Only the CEO can do this." };
  const { data: c } = await me.supabase.from("fathom_calls").select("id, client_id, invitees").eq("id", callId).maybeSingle();
  if (!c) return { error: "That recording isn't there any more." };
  if (c.client_id) return { error: "This one already belongs to a client." };
  if ("none" in to) {
    const { error } = await me.supabase.from("fathom_calls").update({ dismissed_at: new Date().toISOString() }).eq("id", callId);
    revalidatePath("/app/prospects");
    return { error: error ? plainError(error.message) : null };
  }
  let clientId = "clientId" in to ? to.clientId : null;
  if ("newLead" in to) {
    const name = to.newLead.trim().slice(0, 160);
    if (!name) return { error: "Enter their business name." };
    const { data, error } = await me.supabase.from("clients").insert({ name, stage: "lead" }).select("id").single();
    if (error || !data) return { error: plainError(error?.message ?? "Couldn't add the lead.") };
    clientId = data.id;
  }
  const { data, error } = await me.supabase.from("fathom_calls").update({ client_id: clientId, applied: true, reviewed_at: new Date().toISOString(), matched_by: "a person" }).eq("id", callId).is("client_id", null).select("id");
  if (error || !data?.length) return { error: plainError(error?.message ?? "Someone has already placed this one.") };
  await recordingMatched(callId);
  revalidatePath("/app/prospects");
  return { error: null, clientId: clientId ?? undefined };
}
