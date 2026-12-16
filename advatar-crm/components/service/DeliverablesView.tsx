import { PIcon } from "@/components/proposals/PIcon";
import { grouped, itemCount, prettyDate, type Deliverables } from "@/lib/service-view";

/**
 * "Your service": everything we deliver for a client, laid out by
 * area, with no prices. The client sees it in their portal; the team
 * sees the same thing as a preview on the client's Package tab.
 */
export function DeliverablesView({ d, audience = "client" }: { d: Deliverables; audience?: "client" | "team" }) {
  const groups = grouped(d);
  const count = itemCount(d);
  const since = prettyDate(d.startedOn);
  return (
    <div className="ys" data-testid="deliverables">
      <section className="card card-pad ys-hero">
        <p className="ys-kicker">{audience === "client" ? "Your package" : "Their package"}</p>
        <h2 className="ys-name">{d.name}</h2>
        {d.tagline && <p className="ys-tagline">{d.tagline}</p>}
        <ul className="ys-facts">
          <li>
            <strong>{d.sections.length}</strong> {d.sections.length === 1 ? "area" : "areas"}
          </li>
          <li>
            <strong>{count}</strong> {count === 1 ? "thing" : "things"} we deliver
          </li>
          {since && <li>Since {since}</li>}
        </ul>
      </section>

      {groups.map((g) => (
        <section key={g.group} className="ys-group" aria-label={g.group}>
          <h3 className="ys-group-title">{g.group}</h3>
          <div className="ys-grid">
            {g.sections.map((s) => (
              <article key={s.id} className="card card-pad ys-card">
                <header className="ys-card-head">
                  <span className="ys-icon">
                    <PIcon name={s.icon} size={20} />
                  </span>
                  <h4>{s.title}</h4>
                </header>
                <ul className="ys-items">
                  {s.items.map((i) => (
                    <li key={i.id}>
                      <span className="ys-tick" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                      </span>
                      <span className="ys-item-text">
                        <span className="ys-item-label">
                          {i.label}
                          {i.tag === "extra" && <span className="pill pill-accent ys-tag">Added</span>}
                          {i.tag === "one-off" && <span className="pill ys-tag">One-off</span>}
                        </span>
                        {i.detail && <span className="ys-item-detail">{i.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                {s.note && <p className="vm-hint ys-note">{s.note}</p>}
              </article>
            ))}
          </div>
        </section>
      ))}

      {d.note && <p className="card card-pad ys-foot">{d.note}</p>}
    </div>
  );
}
