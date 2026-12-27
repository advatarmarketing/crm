"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_PLANNER_CONTENT, type PlannerContent } from "@/lib/planner/content";
import { answersByField, type Answers } from "@/lib/sales/types";
import { fillPlan } from "@/lib/welcome/plan";
import type { NeedAnswers } from "@/lib/welcome/needs";

/**
 * After the kick-off (0093): what was agreed goes into the empty places of
 * the content plan and brand kit. Runs as the person pressing it, so the
 * database decides whether they may.
 */
export async function fillPlanFromKickoffAction(callId: string): Promise<{ added: string[]; error: string | null }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { added: [], error: "You've been signed out. Sign in and try again." };
  const { data: call } = await supabase.from("sales_calls").select("client_id, call, answers").eq("id", callId).maybeSingle();
  if (!call || call.call !== "kickoff") return { added: [], error: "That call isn't there any more." };
  const clientId = call.client_id as string;
  const said = answersByField([{ answers: call.answers as Answers }]);
  const [needs, plan, kit] = await Promise.all([
    supabase.from("client_needs").select("answers").eq("client_id", clientId).maybeSingle(),
    supabase.from("planners").select("id, content, updated_at").eq("client_id", clientId).maybeSingle(),
    supabase.from("client_brand_kits").select("donts").eq("client_id", clientId).maybeSingle(),
  ]);
  if (plan.error) return { added: [], error: "The plan couldn't be opened. What you typed is saved on the call." };

  const { content, added } = fillPlan((plan.data?.content as PlannerContent | undefined) ?? DEFAULT_PLANNER_CONTENT, said, (needs.data?.answers ?? {}) as NeedAnswers);
  if (added.length) {
    const saved = plan.data
      ? await supabase.from("planners").update({ content }).eq("id", plan.data.id).select("id")
      : await supabase.from("planners").insert({ client_id: clientId, content, status: "draft" }).select("id");
    if (saved.error || !saved.data?.length) return { added: [], error: "The plan couldn't be changed. What you typed is saved on the call." };
  }
  if (said.limits && !kit.data?.donts?.trim()) {
    const r = await supabase.from("client_brand_kits").upsert({ client_id: clientId, donts: said.limits.slice(0, 2000) }, { onConflict: "client_id" });
    if (!r.error) added.push("What we must never show or say");
  }
  revalidatePath(`/app/clients/${clientId}`);
  return { added, error: null };
}
