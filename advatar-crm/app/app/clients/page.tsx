import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClientsBrowser, type BrowsableClient } from "@/components/ClientsBrowser";
import { YouButton } from "@/components/you/YouButton";
import { internalClientIds } from "@/lib/internal-clients";
import { clientsWithoutService } from "@/lib/client-service";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: callerProfile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).single()
    : { data: null };

  const canAddClient = callerProfile?.role === "ceo" || callerProfile?.role === "operations_manager";

  // Two separate queries rather than one join: clients.* is readable
  // by management/assigned-staff/assigned-videographer/own-client
  // (0002 + 0010 RLS), but client_finance is ceo-only. A postgrest
  // embed (clients(*, ...)) works fine for embedding a restricted
  // child table — Supabase simply omits rows the caller's RLS can't
  // see — but keeping them as two plain queries here makes it obvious
  // in this file that the £ figure is a distinct, more-restricted
  // fetch, not a field that happens to be blank. This list also shows
  // leads (stage='lead') alongside everything else — /app/leads is a
  // filtered, more detailed view of the same rows, not a separate
  // table.
  const [{ data: allClients }, { data: finance }, internal] = await Promise.all([
    supabase
      .from("clients")
      .select("id, name, contact_name, contact_email, service, stage, next_action, avatar_url, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("client_finance").select("client_id, monthly_value"),
    internalClientIds(supabase),
  ]);
  // 0053: your own brands live behind the YOU button, not in this list.
  const clients = (allClients ?? []).filter((c) => !internal.has(c.id));
  const showYou = callerProfile?.role === "ceo" || internal.size > 0;

  const financeByClient = new Map((finance ?? []).map((f) => [f.client_id, f.monthly_value]));

  const rows: BrowsableClient[] = (clients ?? []).map((c) => ({
    ...c,
    // undefined (not null/0) when this client has no row in
    // client_finance visible to the caller — ClientCard only renders
    // the £ figure when this is actually a number.
    monthlyValue: financeByClient.has(c.id) ? financeByClient.get(c.id) : undefined,
  }));

  // Only offer services that actually exist, so the dropdown reflects
  // this agency rather than a guessed list.
  const services = Array.from(
    new Set((clients ?? []).map((c) => c.service).filter((s): s is string => !!s))
  ).sort();

  // 0080: every active client should have "Your service" set up.
  const active = (clients as unknown as { id: string; name: string; stage: string | null }[]).filter((c) => c.stage === "active");
  const missing = canAddClient ? await clientsWithoutService(active.map((c) => c.id)).catch(() => null) : null;
  const notSetUp = missing?.available ? active.filter((c) => missing.ids.has(c.id)) : [];

  return (
    <main className="page">
      <div className="page-head">
        <div className="clients-title">
          <h1 className="page-title page-title-accent">Clients</h1>
          {showYou && <YouButton href="/app/clients/you" />}
        </div>
        {canAddClient && (
          <Link href="/app/clients/new" className="btn btn-accent">
            + Add client
          </Link>
        )}
      </div>

      {notSetUp.length > 0 && (
        <details className="card card-pad ss-warn clients-svc-missing" data-testid="clients-service-missing" style={{ marginBottom: 18 }}>
          <summary style={{ cursor: "pointer" }}>
            <strong>
              {notSetUp.length} {notSetUp.length === 1 ? "client hasn't" : "clients haven't"} got &ldquo;Your service&rdquo; set up
            </strong>{" "}
            <span className="vm-hint">(what we deliver, shown in their portal without prices)</span>
          </summary>
          <ul style={{ margin: "12px 0 0", paddingLeft: 18, display: "grid", gap: 6 }}>
            {notSetUp.map((c) => (
              <li key={c.id}>
                <Link className="vm-link" href={`/app/clients/${c.id}?tab=package`}>
                  {c.name} → set it up
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ClientsBrowser clients={rows} services={services} />
    </main>
  );
}
