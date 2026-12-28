import Link from "next/link";
import { loadSalesAsks } from "@/lib/extra/load";
import { loadNeedsYou } from "@/lib/happy/load";

/** Clients with something wrong right now, for the top of the dashboard (0095). Nothing at all when everyone's fine. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function NeedsYou({ supabase }: { supabase: any }) {
  const [rows, asks] = await Promise.all([loadNeedsYou(supabase).catch(() => []), loadSalesAsks(supabase).catch(() => [])]);
  if (!rows.length && !asks.length) return null;
  return (
    <section className="section hp" aria-label="Clients who need you" data-testid="needs-you">
      <div className="section-head">
        <h2 className="section-title">Clients who need you</h2>
        <Link href="/app/system?tab=happy" className="section-sub">
          See everyone →
        </Link>
      </div>
      <ul className="sy-rows" style={{ marginTop: 0 }}>
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/app/clients/${r.id}?tab=steps`} className="sy-row" data-late>
              <span className="sy-row-top">
                <strong>{r.name}</strong>
                {r.call && <span className="pill pill-danger">Needs the CEO&rsquo;s call</span>}
              </span>
              {r.reasons.map((x) => (
                <span key={x} className="hp-reason">
                  {x}
                </span>
              ))}
            </Link>
          </li>
        ))}
        {asks.map((a) => (
          <li key={`sales-${a.id}`}>
            <Link href={`/app/clients/${a.id}?tab=sales`} className="sy-row">
              <span className="sy-row-top">
                <strong>{a.name}</strong>
              </span>
              <span className="hp-reason">Can they have the sales service? You decide.</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
