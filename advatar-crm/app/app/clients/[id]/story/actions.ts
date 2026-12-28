"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { draftCase } from "@/lib/happy/case";
import { putCase, takeCaseOff } from "@/lib/happy/enquiry-page";
import { loadStoryFacts } from "@/lib/happy/story";
import { plainError } from "@/lib/system-format";
import { newId } from "@/lib/vsl";
import type { StoryContent } from "@/lib/happy/types";

/** The case study's two server jobs (0095): drafting it, and putting it on the enquiry page once they've said yes. */

async function team() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (data as { role?: string } | null)?.role ?? "";
  // The generated types don't know 0095 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ["ceo", "operations_manager", "staff"].includes(role) ? { supabase: supabase as any, id: user.id } : null;
}

export async function draftCaseAction(clientId: string): Promise<{ error: string | null; content?: StoryContent }> {
  const me = await team();
  if (!me) return { error: "Not signed in." };
  const f = await loadStoryFacts(me.supabase, clientId);
  if (!f) return { error: "You can’t open this client." };
  return draftCase(clientId, f);
}

export async function publishCaseAction(clientId: string, on: boolean): Promise<{ error: string | null }> {
  const me = await team();
  if (!me) return { error: "Not signed in." };
  const id = on ? newId("case") : null;
  // The database checks who's asking, and that these are the exact words they said yes to.
  const { data, error } = await me.supabase.rpc("case_publish", { p_client: clientId, p_id: id });
  if (error) return { error: plainError(error.message) };
  const c = data as StoryContent & { was?: string | null };
  let problem: string | null = null;
  if (c.was) problem = await takeCaseOff(c.was, me.id);
  if (!problem && id) problem = await putCase(id, c, me.id);
  // It never says it's on the page when it isn't.
  if (problem) await me.supabase.rpc("case_publish", { p_client: clientId, p_id: on ? null : c.was });
  revalidatePath(`/app/clients/${clientId}/story/case`);
  return { error: problem };
}
