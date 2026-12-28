"use server";

import { plain } from "@/lib/plain-error";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";

/**
 * Marks a fathom_calls row reviewed and sends the staff member
 * straight to the client it created, on the Content Plan tab, so they
 * can confirm/edit before it's ever published. Runs as the signed-in
 * user (not the admin client) — fathom_calls RLS is ceo/staff full
 * access (Phase 3), so this update simply fails under RLS for anyone
 * else, same as every other write in this app.
 */
export async function reviewAndOpen(formData: FormData) {
  const callId = String(formData.get("callId"));
  const clientId = String(formData.get("clientId"));

  const supabase = createClient();
  await supabase.from("fathom_calls").update({ reviewed_at: new Date().toISOString() }).eq("id", callId);

  redirect(`/app/clients/${clientId}?tab=plan`);
}

/**
 * An enquiry on Prospects → Enquiries: they've been called, messaged or
 * emailed. Stamps the lead as contacted (the same field the Leads board
 * uses) so it stops counting as new, and notes it on the lead.
 */
export async function markEnquiryContactedAction(clientId: string, contacted: boolean): Promise<{ error: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase
    .from("clients")
    .update({ last_contacted_at: contacted ? new Date().toISOString() : null } as never)
    .eq("id", clientId)
    .select("id");
  if (error) return { error: plain(error) };
  if (!data || data.length === 0) return { error: "You can’t change this enquiry." };
  if (contacted) await logActivity(supabase, { clientId, kind: "contact_logged", summary: "Contacted about their website enquiry", actorId: user.id });
  revalidatePath("/app/prospects");
  revalidatePath("/app/leads");
  return { error: null };
}
