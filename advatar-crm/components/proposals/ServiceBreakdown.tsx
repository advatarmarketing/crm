import Link from "next/link";
import { lineSumText, money, slideTotalText } from "@/lib/proposals/pricing";
import type { ClientService } from "@/lib/proposals/service";

/**
 * The breakdown of what we provide a client, from the proposal they
 * paid. The same view in their portal ("Your service") and on the
 * client's Package tab for the team, so both read the same thing.
 * It never calls itself a proposal to the client.
 */

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function ServiceBreakdown({ service, audience }: { service: ClientService; audience: "client" | "team" }) {
  const t = service.totals;
  const groups = t.groups.filter((g) => g.slides.length > 0);

  return (
    <div className="svc">
      <section className="card card-pad svc-head">
        <div>
          <p className="svc-kicker">{audience === "client" ? "Your package" : "Signed up for"}</p>
          <h2 className="svc-name">{service.packageName}</h2>
          {service.tagline && <p className="svc-tagline">{service.tagline}</p>}
          <p className="svc-since">Since {day(service.startedOn)}</p>
        </div>
        <div className="svc-price">
          <strong>{service.monthly}</strong>
          <span>a month</span>
        </div>
      </section>

      {groups.map((g) => (
        <section key={g.id} className="card card-pad svc-group">
          <div className="svc-group-head">
            <h3>{g.label}</h3>
            <span>{slideTotalText(g)}</span>
          </div>
          {g.slides.map((s) => (
            <div key={s.slide.id} className="svc-slide">
              <div className="svc-slide-head">
                <h4>{s.slide.title}</h4>
                <span>{slideTotalText(s)}</span>
              </div>
              <ul className="svc-lines">
                {s.lines.map((l, i) => (
                  <li key={i}>
                    <span className="svc-line-label">
                      {l.label}
                      {l.extra && <span className="pill pill-accent svc-extra">Extra</span>}
                      {l.oneOff && <span className="pill svc-extra">One-off</span>}
                    </span>
                    <span className="svc-line-sum">{lineSumText(l)}</span>
                    <span className="svc-line-price">{money(l.price)}</span>
                  </li>
                ))}
              </ul>
              {s.budget ? (
                <p className="vm-hint svc-note">
                  Suggested ad spend: {money(s.budget)} a month, paid to the platforms directly and not part of the price above.
                </p>
              ) : null}
              {s.slide.note?.trim() ? <p className="vm-hint svc-note">{s.slide.note}</p> : null}
            </div>
          ))}
        </section>
      ))}

      <section className="card card-pad svc-pay">
        <h3>Payment</h3>
        <p>{service.planText}</p>
        <p className="vm-hint">
          {service.paymentMethod === "cash" ? "Paid in cash." : service.paymentMethod === "card" ? "Paid by card." : ""}
          {audience === "client" ? " Your invoices are on the Account page." : ""}
        </p>
      </section>

      <details className="card card-pad svc-agreement">
        <summary>
          {audience === "client" ? "Your agreement" : "The agreement they accepted"}
          {service.agreedOn ? <span className="vm-hint"> · accepted {day(service.agreedOn)}</span> : null}
        </summary>
        <pre className="svc-contract">{service.agreement}</pre>
      </details>

      {audience === "team" && (
        <p className="vm-hint">
          From their proposal.{" "}
          <Link className="vm-link" href={`/app/prospects/deals/${service.dealId}`}>
            Open the deal →
          </Link>
        </p>
      )}
    </div>
  );
}
