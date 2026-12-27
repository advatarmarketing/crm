import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ShootPackView } from "@/components/packs/ShootPackView";
import { loadShootPack } from "@/lib/packs";

export const dynamic = "force-dynamic";

/** The shoot pack (0093). Team only: middleware.ts keeps clients out, and RLS decides which clients. */
export default async function ShootPackPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role ?? "";
  if (!["ceo", "operations_manager", "staff", "videographer"].includes(role) || !/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const pack = await loadShootPack(supabase, params.id);
  if (!pack) notFound();
  // A shoot that isn't for a client has nothing to pack.
  if (pack === "calendar") redirect("/app/calendar");
  if (pack === "off")
    return (
      <main className="page page-md">
        <h1 className="page-title page-title-accent">Shoot pack</h1>
        <p className="access-note">Run database update 0093 in Supabase first.</p>
      </main>
    );
  return (
    <main className="page page-md">
      <ShootPackView pack={pack} back={role === "videographer" ? `/app/my-clients/${pack.clientId}` : `/app/clients/${pack.clientId}?tab=steps`} />
    </main>
  );
}
