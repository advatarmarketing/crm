import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { OfferView } from "@/components/extra/OfferView";
import { PractiseFor, Recordings } from "@/components/extra/Practise";
import { ScriptPanel } from "@/components/extra/ScriptPanel";
import { loadSalesService, mySalesClients } from "@/lib/extra/load";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** What a sales person needs to know about one client (0096): the offer, the script, practice. Nothing about the client's own deal with us. */
export default async function AboutPage({ params }: { params: { id: string } }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const client = (await mySalesClients(supabase)).find((c) => c.id === params.id);
  if (!client) notFound();
  const s = await loadSalesService(supabase, client.id, "caller", user.id, {});
  if (!s) notFound();
  return (
    <main className="page page-md xs xs-page">
      <Link href={`/app/calls?client=${client.id}`} className="back-link">
        ← Calls to make
      </Link>
      <h1 className="page-title">{client.name}</h1>
      <section className="card card-pad-sm xs-card" aria-label="The offer">
        <h2 className="xs-h">The offer</h2>
        {s.offer ? (
          <>
            {!s.offer.ok_at && <p className="cw-alert">The client hasn&rsquo;t approved this yet. Practise with it, but don&rsquo;t use it on a real call.</p>}
            <OfferView offer={s.offer} />
          </>
        ) : (
          <p className="cw-empty">Not written yet.</p>
        )}
      </section>
      {s.script.length > 0 && (
        <section className="card card-pad-sm xs-card" aria-label="The script">
          <h2 className="xs-h">What we say</h2>
          <ScriptPanel clientId={client.id} script={s.script} canStart={false} offer={s.offer} client={client.name} canEdit={false} />
        </section>
      )}
      <section className="card card-pad-sm xs-card" aria-label="Practise">
        <h2 className="xs-h">Practice calls</h2>
        <PractiseFor clientId={client.id} runs={s.practice} practised={s.practised} ready={Boolean(s.offer?.name && s.offer.line && s.offer.price)} />
      </section>
      <section className="card card-pad-sm xs-card" aria-label="Recordings">
        <h2 className="xs-h">For the client to listen to</h2>
        <Recordings clientId={client.id} list={s.recordings} lead={false} />
      </section>
    </main>
  );
}
