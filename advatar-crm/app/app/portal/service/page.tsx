import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadService } from "@/lib/client-service";
import { ServiceStory } from "@/components/service/ServiceStory";
import { PrintButton } from "@/components/proposals/PrintButton";

export const dynamic = "force-dynamic";

/**
 * "Your service": everything we deliver for the client, in the
 * proposal's look (0080, 0084). The price shows at the end only when
 * the team has switched it on. Their own only: the client id comes from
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

  const { deliverables, story, price, showPrice, who } = await loadService(profile.client_id, { forClient: true, story: true });

  return (
    <main className="page">
      <div className="svc-top">
        <h1 className="page-title page-title-accent">Your service</h1>
        {deliverables && <PrintButton />}
      </div>
      <p style={{ fontSize: 14, color: "var(--text-2)", margin: "0 0 20px", maxWidth: "62ch", lineHeight: 1.6 }}>
        Everything we do for you, in one place.
      </p>
      {deliverables ? (
        <>
          <ServiceStory d={deliverables} story={story} price={price} audience="client" showPrice={showPrice} who={who} />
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
