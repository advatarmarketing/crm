"use server";

import { plain } from "@/lib/plain-error";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { takeCaseOff } from "@/lib/happy/enquiry-page";
import { createClient } from "@/lib/supabase/server";
import { plainError } from "@/lib/system-format";
import { VIEW_AS_HEADER } from "@/lib/view-as";

/** The client's own yes or no to their case study (0095). A no takes it straight off our page. */
export async function answerCaseAction(yes: boolean, name: string): Promise<{ error: string | null }> {
  if (headers().get(VIEW_AS_HEADER) !== null) return { error: "Only the client can answer this." };
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("case_answer", { p_yes: yes, p_name: name });
  if (error) return { error: plainError(error.message) };
  if (typeof data === "string" && data && (await takeCaseOff(data, null))) return { error: "We've saved your no, but the page needs a person to change it. Message us and we'll take it off today." };
  revalidatePath("/app/portal/story/case");
  return { error: null };
}
