import Link from "next/link";
import { redirect } from "next/navigation";
import { CallsList } from "@/components/extra/CallsList";
import { mySalesClients } from "@/lib/extra/load";
import type { CallRow } from "@/lib/extra/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Calls to make (0096): the leads of the clients this person calls for, and nobody else's. The database decides. */
export default async function CallsPage({ searchParams }: { searchParams: { client?: string } }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/calls");
  const clients = await mySalesClients(supabase);
  const one = clients.find((c) => c.id === searchParams.client);
  const { data } = await supabase.rpc("calls_to_make", { p_client: one?.id ?? null });
  const rows = (data ?? []) as CallRow[];
  const shown = one ? [one] : clients;
  return (
    <main className="page page-md xs-page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">Calls to make</h1>
      </div>
      {!clients.length ? (
        <p className="access-note">You&rsquo;re not calling for anyone yet. When you&rsquo;re picked for a client, their leads show up here.</p>
      ) : (
        <>
          {clients.length > 1 && (
            <nav className="xs-pick" aria-label="Which client">
              <Link href="/app/calls" className="sy-chip" data-on={!one || undefined}>
                Everyone
              </Link>
              {clients.map((c) => (
                <Link key={c.id} href={`/app/calls?client=${c.id}`} className="sy-chip" data-on={one?.id === c.id || undefined}>
                  {c.name}
                </Link>
              ))}
            </nav>
          )}
          <ul className="xs-who">
            {shown.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{c.name}</strong>
                  {c.offer && <span className="sl-hint">{c.offer}</span>}
                  {!c.started ? <span className="pill pill-warn">Not started yet</span> : c.paused && <span className="pill">Paused</span>}
                </span>
                <Link href={`/app/calls/about/${c.id}`}>Offer, script and practice</Link>
              </li>
            ))}
          </ul>
          <CallsList rows={rows} now={Date.now()} many={!one && clients.length > 1} />
        </>
      )}
    </main>
  );
}
