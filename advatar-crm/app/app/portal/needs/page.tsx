import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NeedsForm } from "@/components/welcome/NeedsForm";
import { loadNeeds } from "@/lib/welcome/load";

export const dynamic = "force-dynamic";
export const metadata = { title: "What we need" };

/** The client's "what we need" list (0093). */
export default async function PortalNeedsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("client_id").eq("id", user.id).maybeSingle();
  const clientId = (me as { client_id?: string | null } | null)?.client_id;
  if (!clientId) return null; // see PortalLayout
  const needs = await loadNeeds(supabase, clientId);
  if (!needs) redirect("/app/portal");
  return (
    <main className="page page-sm">
      <NeedsForm clientId={clientId} services={needs.services} initial={needs.answers} finished={Boolean(needs.finishedAt)} team={false} leadName={needs.leadName} back="/app/portal" />
    </main>
  );
}
