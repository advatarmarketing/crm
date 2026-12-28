import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Handover } from "@/components/guide/Handover";
import { loadHandover } from "@/lib/guide/ai";

export const dynamic = "force-dynamic";

/** One client's handover card (0094). Team only, and only their own clients. */
export default async function HandoverPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role ?? "";
  if (!["ceo", "operations_manager", "staff", "videographer"].includes(role) || !/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const card = await loadHandover(supabase, params.id);
  if (!card) notFound();
  return (
    <main className="page page-md">
      {card === "off" ? (
        <>
          <h1 className="page-title page-title-accent">Handover card</h1>
          <p className="access-note">Run database update 0094 in Supabase first.</p>
        </>
      ) : (
        <Handover key={card.updated ?? "new"} card={card} back={`${role === "videographer" ? "/app/my-clients" : "/app/clients"}/${card.clientId}`} />
      )}
    </main>
  );
}
