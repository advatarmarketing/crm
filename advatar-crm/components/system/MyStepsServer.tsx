import { loadMySteps } from "@/lib/system";
import { MySteps } from "./MySteps";

/** Loads and shows "My steps today". Nothing at all until 0088 and the starting words are in. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function MyStepsServer({ supabase, me }: { supabase: any; me: { id: string; role?: string } }) {
  const role = me.role ?? ((await supabase.from("profiles").select("role").eq("id", me.id).single()).data?.role as string | undefined) ?? "";
  const now = Date.now();
  const { available, steps } = await loadMySteps(supabase, { id: me.id, role }, 2, now);
  if (!available) return null;
  // Keyed, so a refresh after ticking starts from the fresh list.
  return <MySteps key={steps.map((s) => s.id).join()} steps={steps} role={role} now={now} />;
}
