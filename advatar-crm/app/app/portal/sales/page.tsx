import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ClientAnswer } from "@/components/extra/ClientAnswer";
import { Numbers } from "@/components/extra/Numbers";
import { OfferView } from "@/components/extra/OfferView";
import { dayMonth, type Offer, type Recording, type SalesUpdate } from "@/lib/extra/types";
import { createClient } from "@/lib/supabase/server";
import { VIEW_AS_HEADER } from "@/lib/view-as";

export const dynamic = "force-dynamic";

/** Your sales (0096): what we've agreed to say, and the weekly numbers. Only for clients with the sales service. */
export default async function PortalSalesPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/portal/sales");
  const { data } = await supabase.rpc("my_sales");
  const s = data as { started: boolean | null; offer: Offer | null; recordings: Recording[]; updates: SalesUpdate[] } | null;
  if (!s) notFound();
  const preview = headers().get(VIEW_AS_HEADER) !== null;
  const [last, ...older] = s.updates;
  const offer = s.offer ? { ...s.offer, questions: s.offer.questions ?? [] } : null;
  return (
    <main className="page page-md xs xs-page">
      <h1 className="page-title page-title-accent">Your sales</h1>
      {last ? (
        <section className="card card-pad-sm xs-card" aria-label="Your weekly update">
          <h2 className="xs-h">
            {dayMonth(last.from_at)} to {dayMonth(last.to_at)}
          </h2>
          <Numbers n={last.numbers} />
          <p className="xs-say">{last.words}</p>
        </section>
      ) : (
        <p className="access-note">{s.started ? "We're calling your leads. Your first weekly update will be here." : "We're getting ready to call your leads. We don't start until you're happy with everything here."}</p>
      )}
      {offer && (
        <section className="card card-pad-sm xs-card" aria-label="What we tell people">
          <h2 className="xs-h">What we tell people</h2>
          {offer.ok_at ? <p className="xs-ok">✓ You approved this, {dayMonth(offer.ok_at)}.</p> : <p className="cw-sub">We only say what&rsquo;s written here. Check every line, the price most of all.</p>}
          <OfferView offer={offer} open={!offer.ok_at} />
          {!offer.ok_at && <ClientAnswer what="offer" yes="It's all right" preview={preview} note={offer.change_note ?? null} />}
        </section>
      )}
      {s.recordings.length > 0 && (
        <section className="card card-pad-sm xs-card" aria-label="How we sound">
          <h2 className="xs-h">How we sound</h2>
          <p className="cw-sub">These are practice calls, not real customers. Tell us if you&rsquo;re happy with how we speak for you.</p>
          <ul className="xs-lines">
            {s.recordings.map((r) => (
              <li key={r.id}>
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  {r.title}
                </a>
                {r.ok_at ? <span className="xs-ok">✓ You&rsquo;re happy with this one</span> : <ClientAnswer what={r.id} yes="I'm happy with it" preview={preview} note={r.change_note} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {older.length > 0 && (
        <details className="card card-pad-sm xs-card">
          <summary>Earlier updates ({older.length})</summary>
          {older.map((u) => (
            <div key={u.id} className="xs-old">
              <strong>
                {dayMonth(u.from_at)} to {dayMonth(u.to_at)}
              </strong>
              <Numbers n={u.numbers} />
              <p className="xs-say">{u.words}</p>
            </div>
          ))}
        </details>
      )}
    </main>
  );
}
