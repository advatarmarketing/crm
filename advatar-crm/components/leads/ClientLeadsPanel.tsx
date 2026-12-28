import { StatTile } from "@/components/StatTile";
import { STATUS_LABEL, leadStats, leadUrl, sourceLabel, type LeadRow } from "@/lib/leads";

const TONE: Record<string, string> = { new: "pill pill-info", contacted: "pill", booked: "pill pill-violet", won: "pill pill-ok", lost: "pill pill-danger" };

function money(n: number, currency = "GBP") {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
}

/**
 * The client page's Leads tab: leads their website or CRM sent in (0077),
 * this month against last, where they came from, sales, and the
 * commission owed on sales from Advatar's own leads when they have a
 * commission deal.
 */
export function ClientLeadsPanel({ leads, salePct, connected, leadLinks = {} }: { leads: LeadRow[]; salePct: number | null; connected: boolean; leadLinks?: Record<string, string> }) {
  const s = leadStats(leads, salePct);
  const top = Math.max(1, s.funnel[0]?.count ?? 0);
  const max = Math.max(1, ...s.bySource.map((x) => x.count));
  const delta = s.lastMonth ? Math.round(((s.thisMonth - s.lastMonth) / s.lastMonth) * 100) : null;
  return (
    <section className="cl" data-testid="client-leads">
      <p className="cl-intro">
        Leads their website or CRM sends to the Advatar CRM, as they come in. Status changes and sales update here too when their CRM sends them.
      </p>
      {leads.length === 0 ? (
        <div className="card card-pad bd-empty">
          <h2>No leads yet</h2>
          <p>{connected ? "Their site is connected; leads will appear here as they come in." : "Connect their site in the Builder to start receiving leads."}</p>
        </div>
      ) : (
        <>
          <div className="dashboard-widgets">
            <StatTile label="Leads this month" value={String(s.thisMonth)} hint={delta === null ? `${s.lastMonth} last month` : `${delta >= 0 ? "+" : ""}${delta}% on last month (${s.lastMonth})`} tone={delta !== null && delta < 0 ? "warn" : "neutral"} />
            <StatTile label="Won this month" value={String(s.wonThisMonth)} hint={s.salesThisMonth ? `${money(s.salesThisMonth)} in sales` : "No sales recorded yet"} tone={s.wonThisMonth ? "ok" : "neutral"} />
            <StatTile label="Conversion" value={s.conversion === null ? "—" : `${s.conversion}%`} hint={`of ${s.allTime} leads so far`} />
            {s.commissionThisMonth !== null && (
              <StatTile label="Commission this month" value={money(s.commissionThisMonth)} hint={`${salePct}% of ${money(s.advatarSalesThisMonth)} from Advatar's leads`} tone={s.commissionThisMonth ? "ok" : "neutral"} />
            )}
          </div>

          <div className="cl-two">
            <div className="cl-funnel" data-testid="cl-funnel">
              <h3>Pipeline</h3>
              <p className="cl-sub">All {s.allTime} leads so far: how many got at least this far.</p>
              <ol>
                {s.funnel.map((f, i) => (
                  <li key={f.status}>
                    <span className="cl-src">{f.label}</span>
                    <span className="cl-bar" aria-hidden="true">
                      <i style={{ width: `${(f.count / top) * 100}%` }} />
                    </span>
                    <b>{f.count}</b>
                    <span className="cl-step">{i === 0 ? "" : s.funnel[i - 1].count ? `${Math.round((f.count / s.funnel[i - 1].count) * 100)}%` : "—"}</span>
                  </li>
                ))}
              </ol>
              {s.lost > 0 && <p className="cl-sub">{s.lost} lost along the way.</p>}
            </div>
            <div className="cl-split" data-testid="cl-split">
              <h3>Advatar’s leads and the rest, this month</h3>
              <dl>
                <div>
                  <dt>From Advatar</dt>
                  <dd>
                    <b>{s.advatarThisMonth}</b> leads · {money(s.advatarSalesThisMonth)} sales
                  </dd>
                </div>
                <div>
                  <dt>Everything else</dt>
                  <dd>
                    <b>{s.otherThisMonth}</b> leads · {money(s.otherSalesThisMonth)} sales
                  </dd>
                </div>
                <div>
                  <dt>All sales so far</dt>
                  <dd>
                    <b>{money(s.salesAllTime)}</b>
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {s.bySource.length > 0 && (
            <div className="cl-sources">
              <h3>Where this month's leads came from</h3>
              <ul>
                {s.bySource.map((x) => (
                  <li key={x.label}>
                    <span className="cl-src">{x.label}</span>
                    <span className="cl-bar" aria-hidden="true">
                      <i style={{ width: `${(x.count / max) * 100}%` }} />
                    </span>
                    <b>{x.count}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>From</th>
                  <th>Status</th>
                  <th>Value</th>
                  <th>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {leads.slice(0, 200).map((l) => (
                  <tr key={l.id}>
                    <td>{new Date(l.lead_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>
                      {l.name ?? "—"}
                      {l.message && <span className="cl-msg">{l.message.slice(0, 120)}</span>}
                    </td>
                    <td className="cl-contact">
                      {l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}
                      {l.phone && <a href={`tel:${l.phone}`}>{l.phone}</a>}
                    </td>
                    <td>
                      {sourceLabel(l)}
                      {l.from_advatar && <span className="pill pill-accent cl-adv">Advatar</span>}
                      {l.is_test && <span className="pill cl-adv">Test</span>}
                      {l.existing_customer && <span className="pill cl-adv">Already a customer</span>}
                    </td>
                    <td>
                      <span className={TONE[l.status] ?? "pill"}>{STATUS_LABEL[l.status]}</span>
                      {l.stage && l.stage.toLowerCase() !== STATUS_LABEL[l.status].toLowerCase() && <span className="cl-stage">{l.stage}</span>}
                    </td>
                    <td>{l.value !== null ? money(Number(l.value), l.currency) : ""}</td>
                    <td>
                      {(() => {
                        const url = l.site_id ? leadUrl(leadLinks[l.site_id], l.external_id) : null;
                        return url ? (
                          <a className="cl-open" href={url} target="_blank" rel="noopener noreferrer" data-testid="cl-open">
                            View in their CRM ↗
                          </a>
                        ) : (
                          <span className="cl-ext" title="The lead's number in their system">#{l.external_id.slice(0, 24)}</span>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {salePct !== null && (
            <p className="bd-hint">
              Commission counts sales from leads marked Advatar: ones that came from paid ads, or links tagged with “advatar” in utm_source or utm_campaign.
            </p>
          )}
        </>
      )}
    </section>
  );
}
