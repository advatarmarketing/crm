import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NeedsForm } from "@/components/welcome/NeedsForm";
import { loadNeeds } from "@/lib/welcome/load";

export const dynamic = "force-dynamic";

/** The same list, filled in with the client on a call (0093). */
export default async function ClientNeedsPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: me }, { data: c }, needs] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("clients").select("id, name").eq("id", params.id).maybeSingle(),
    loadNeeds(supabase, params.id),
  ]);
  if (!c || !["ceo", "operations_manager", "staff"].includes((me as { role?: string } | null)?.role ?? "")) notFound();
  const back = `/app/clients/${params.id}?tab=steps`;
  if (!needs) redirect(back);
  return (
    <main className="page page-sm">
      <Link href={back} className="back-link">
        ← {(c as { name: string }).name}
      </Link>
      <NeedsForm clientId={params.id} services={needs.services} initial={needs.answers} finished={Boolean(needs.finishedAt)} team leadName={needs.leadName} back={back} />
    </main>
  );
}
