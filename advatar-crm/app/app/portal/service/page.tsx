import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadClientService } from "@/lib/proposals/service";
import { ServiceBreakdown } from "@/components/proposals/ServiceBreakdown";
import { PrintButton } from "@/components/proposals/PrintButton";

export const dynamic = "force-dynamic";

/**
 * "Your service": the breakdown of what we provide, from the proposal
 * the client went ahead with. Their own only: the client id comes from
 * their own profile, never from the address.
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

  const service = await loadClientService(profile.client_id);

  return (
    <main className="page page-md">
      <div className="svc-top">
        <h1 className="page-title page-title-accent">Your service</h1>
        {service && <PrintButton />}
      </div>
      <p style={{ fontSize: 14, color: "var(--text-2)", margin: "0 0 24px", maxWidth: "62ch", lineHeight: 1.6 }}>
        Everything we provide for you each month, what it costs, and the agreement you accepted.
      </p>
      {service ? (
        <ServiceBreakdown service={service} audience="client" />
      ) : (
        <div className="card card-pad" style={{ color: "var(--text-2)" }}>
          Your service details will appear here. If you think something is missing, message your team.
        </div>
      )}
    </main>
  );
}
