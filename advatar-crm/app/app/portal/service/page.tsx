import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadService } from "@/lib/client-service";
import { DeliverablesView } from "@/components/service/DeliverablesView";
import { PrintButton } from "@/components/proposals/PrintButton";

export const dynamic = "force-dynamic";

/**
 * "Your service": everything we deliver for the client, by area, with
 * no prices (0080). Their own only: the client id comes from their own
 * profile, never from the address.
 */
export default async function PortalServicePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role, client_id").eq("id", user.id).maybeSingle();
  const profile = me as { role?: string; client_id?: string | null } | null;
  if (profile?.role !== "client" || !profile.client_id) redirect("/app/portal");

  const { deliverables } = await loadService(profile.client_id, { forClient: true });

  return (
    <main className="page page-md">
      <div className="svc-top">
        <h1 className="page-title page-title-accent">Your service</h1>
        {deliverables && <PrintButton />}
      </div>
      <p style={{ fontSize: 14, color: "var(--text-2)", margin: "0 0 24px", maxWidth: "62ch", lineHeight: 1.6 }}>
        Everything we do for you, in one place.
      </p>
      {deliverables ? (
        <>
          <DeliverablesView d={deliverables} />
          <p className="vm-hint" style={{ marginTop: 20 }}>
            Questions about any of this?{" "}
            <Link className="vm-link" href="/app/portal/messages">
              Message your team →
            </Link>
          </p>
        </>
      ) : (
        <div className="card card-pad" style={{ color: "var(--text-2)" }}>
          Your service details will appear here. If you think something is missing, message your team.
        </div>
      )}
    </main>
  );
}
