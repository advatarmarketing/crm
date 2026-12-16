import Link from "next/link";
import { StatTile } from "@/components/StatTile";
import { VisitorsChart } from "@/components/website/VisitorsChart";
import type { WebsiteData } from "@/lib/site-analytics";
import { RANGES, RANGE_LABEL, change, countryName, duration, type DimRow, type Vital } from "@/lib/site-stats";

const pct = (n: number | null, digits = 0) => (n === null ? "—" : `${(n * 100).toFixed(digits)}%`);
const int = (n: number) => new Intl.NumberFormat("en-GB").format(n);

type Col = { label: string; value: (r: DimRow) => string; num?: boolean };

/** A short ranked list: name, a bar for the main number, and a few more numbers. */
function Ranked({ title, rows, main, cols, name, empty, testid, note }: { title: string; rows: DimRow[]; main: (r: DimRow) => number; cols: Col[]; name?: (r: DimRow) => string; empty: string; testid: string; note?: string }) {
  const top = rows.slice(0, 10);
  const max = Math.max(1, ...top.map(main));
  return (
    <section className="ws-card card" data-testid={testid}>
      <h3>{title}</h3>
      {note && <p className="ws-note">{note}</p>}
      {top.length === 0 ? (
        <p className="ws-empty">{empty}</p>
      ) : (
        <table className="ws-table">
          <thead>
            <tr>
              <th scope="col">{" "}</th>
              {cols.map((c) => (
                <th key={c.label} scope="col" className="num">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  <span className="ws-name" title={name ? name(r) : r.key}>{name ? name(r) : r.key}</span>
                  <span className="ws-bar" aria-hidden="true"><i style={{ width: `${(main(r) / max) * 100}%` }} /></span>
                </th>
                {cols.map((c) => (
                  <td key={c.label} className="num">{c.value(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > 10 && <p className="ws-note">Top 10 of {rows.length}.</p>}
    </section>
  );
}

const VITAL_INFO: Record<string, { name: string; what: string; fmt: (v: number) => string; limits: string }> = {
  LCP: { name: "Main content shows", what: "How long until the biggest thing on the page appears.", fmt: (v) => `${(v / 1000).toFixed(1)}s`, limits: "Good under 2.5s" },
  INP: { name: "Reacts to taps", what: "How quickly the page responds when someone taps or clicks.", fmt: (v) => `${Math.round(v)}ms`, limits: "Good under 200ms" },
  CLS: { name: "Stays still", what: "How much the page jumps around while loading.", fmt: (v) => v.toFixed(2), limits: "Good under 0.10" },
};
const RATING: Record<Vital["rating"], { label: string; cls: string }> = { good: { label: "Good", cls: "pill pill-ok" }, ok: { label: "Needs work", cls: "pill pill-warn" }, poor: { label: "Poor", cls: "pill pill-danger" } };

/**
 * The client page's Website tab (0079): visitors to the client's site
 * from the Advatar tracker, for the CEO and operations managers.
 */
export function WebsitePanel({ data, basePath, trackerTag }: { data: WebsiteData; basePath: string; trackerTag: string }) {
  const { sites, site, range, days, stats, leads, problem } = data;
  const href = (r: string, s = site.id) => `${basePath}&wr=${r}&ws=${s}`;
  const t = stats?.totals;
  const p = stats?.prev;
  const vs = `vs ${days.prevLabel}`;

  return (
    <section className="ws" data-testid="client-website">
      <div className="ws-head">
        <div className="ws-sites">
          {sites.length > 1 ? (
            <nav className="sh-range" aria-label="Site">
              {sites.map((s) => (
                <Link key={s.id} href={href(range, s.id)} aria-current={s.id === site.id ? "page" : undefined} scroll={false}>
                  {s.name}
                </Link>
              ))}
            </nav>
          ) : (
            <b className="ws-site-name">{site.name}</b>
          )}
          {site.url && (
            <a className="ws-open" href={site.url} target="_blank" rel="noopener noreferrer">
              {site.url.replace(/^https?:\/\//, "")} ↗
            </a>
          )}
        </div>
        <nav className="sh-range" aria-label="Period" data-testid="ws-range">
          {RANGES.map((r) => (
            <Link key={r} href={href(r)} aria-current={r === range ? "page" : undefined} scroll={false}>
              {RANGE_LABEL[r]}
            </Link>
          ))}
        </nav>
      </div>

      {problem ? (
        <p className="sh-banner sh-banner-bad">{problem}</p>
      ) : !site.trackerSeenAt ? (
        <div className="card card-pad ws-setup" data-testid="ws-no-tracker">
          <h2>No visitors recorded yet</h2>
          <p>The Advatar tracker hasn’t been seen on this site. Once this tag is in every page’s &lt;head&gt; (the build pack does this), visitor numbers start the same day:</p>
          <code className="ws-tag">{trackerTag}</code>
          <p className="ws-note">It sets no cookies, so no cookie banner is needed for it. Use Check connection in the Builder to confirm.</p>
        </div>
      ) : !stats || !t || !p ? null : (
        <>
          <div className="dashboard-widgets ws-tiles" data-testid="ws-tiles">
            <StatTile label="Visitors" value={int(t.visitors)} delta={change(t.visitors, p.visitors)} hint={`${int(p.visitors)} ${vs}`} spark={stats.series.map((x) => x.visitors)} />
            <StatTile label="Visits" value={int(t.sessions)} delta={change(t.sessions, p.sessions)} hint={`${t.pagesPerVisit === null ? "—" : t.pagesPerVisit.toFixed(1)} pages a visit`} />
            <StatTile label="Page views" value={int(t.pageviews)} delta={change(t.pageviews, p.pageviews)} hint={`${int(p.pageviews)} ${vs}`} />
            <StatTile label="Time on site" value={duration(t.engagedPerVisit)} delta={change(t.engagedPerVisit, p.engagedPerVisit)} hint="Average a visit, while on screen" />
            <StatTile
              label="Left after one page"
              value={pct(t.bounceRate)}
              hint={`${pct(p.bounceRate)} ${vs}. Lower is better`}
              tone={t.bounceRate !== null && t.bounceRate > 0.7 ? "warn" : "neutral"}
            />
            <StatTile label="Goals reached" value={int(t.conversions)} delta={change(t.conversions, p.conversions)} hint={`${pct(t.conversionRate, 1)} of visits`} tone={t.conversions ? "ok" : "neutral"} />
            {leads && <StatTile label="Leads from the site" value={int(leads.now)} delta={change(leads.now, leads.before)} hint={`${leads.won} won · ${int(leads.before)} ${vs}`} tone={leads.now ? "ok" : "neutral"} />}
          </div>

          {!stats.hasData ? (
            <p className="ws-empty card card-pad">No visits {days.label} yet.</p>
          ) : (
            <section className="ws-card card" data-testid="ws-chart">
              <h3>Visitors each day</h3>
              <VisitorsChart series={stats.series} prevLabel={days.prevLabel.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase())} />
            </section>
          )}

          <div className="ws-grid">
            <Ranked
              testid="ws-pages"
              title="Top pages"
              rows={stats.pages}
              main={(r) => r.pageviews}
              empty="No page views yet."
              cols={[
                { label: "Views", value: (r) => int(r.pageviews) },
                { label: "Time", value: (r) => duration(r.pageviews ? r.engagedMs / r.pageviews : null) },
                { label: "Read 75%", value: (r) => pct(r.pageviews ? Math.min(1, r.extra / r.pageviews) : null) },
              ]}
            />
            <Ranked
              testid="ws-sources"
              title="Where visitors come from"
              rows={stats.sources}
              main={(r) => r.sessions}
              empty="No visits yet."
              cols={[
                { label: "Visits", value: (r) => int(r.sessions) },
                { label: "Left", value: (r) => pct(r.sessions ? r.bounces / r.sessions : null) },
                { label: "Goals", value: (r) => int(r.conversions) },
              ]}
            />
            <Ranked testid="ws-refs" title="Sites that sent visitors" rows={stats.refs} main={(r) => r.sessions} empty="No visits from other sites yet." cols={[{ label: "Visits", value: (r) => int(r.sessions) }]} />
            <Ranked
              testid="ws-campaigns"
              title="Campaigns (utm_campaign)"
              rows={stats.campaigns}
              main={(r) => r.sessions}
              empty="No tagged links used yet. Add ?utm_source=instagram&utm_campaign=… to links in ads and bios."
              cols={[
                { label: "Visits", value: (r) => int(r.sessions) },
                { label: "Goals", value: (r) => int(r.conversions) },
              ]}
            />
            <Ranked
              testid="ws-entries"
              title="Landing pages"
              note="The first page of each visit."
              rows={stats.entries}
              main={(r) => r.sessions}
              empty="No visits yet."
              cols={[
                { label: "Visits", value: (r) => int(r.sessions) },
                { label: "Left", value: (r) => pct(r.sessions ? r.bounces / r.sessions : null) },
              ]}
            />
            <Ranked testid="ws-exits" title="Exit pages" note="The last page before people left." rows={stats.exits} main={(r) => r.sessions} empty="No visits yet." cols={[{ label: "Visits", value: (r) => int(r.sessions) }]} />
            <Ranked
              testid="ws-devices"
              title="Devices"
              rows={stats.devices}
              main={(r) => r.sessions}
              empty="No visits yet."
              cols={[
                { label: "Visits", value: (r) => int(r.sessions) },
                { label: "Share", value: (r) => pct(t.sessions ? r.sessions / t.sessions : null) },
              ]}
            />
            <Ranked testid="ws-browsers" title="Browsers and apps" rows={stats.browsers} main={(r) => r.sessions} empty="No visits yet." cols={[{ label: "Visits", value: (r) => int(r.sessions) }]} />
            <Ranked testid="ws-countries" title="Countries" rows={stats.countries} main={(r) => r.sessions} name={(r) => countryName(r.key)} empty="No visits yet." cols={[{ label: "Visits", value: (r) => int(r.sessions) }]} />
            <Ranked
              testid="ws-goals"
              title="Goals"
              note="Buttons and links marked as goals on the site (e.g. enquiry, call, donate)."
              rows={stats.goals}
              main={(r) => r.events}
              empty="No goals reached yet."
              cols={[
                { label: "Times", value: (r) => int(r.events) },
                { label: "People", value: (r) => int(r.visitors) },
              ]}
            />
            <Ranked testid="ws-clicks" title="Clicks" note="Buttons, phone numbers, email addresses and links to other sites." rows={stats.clicks} main={(r) => r.events} empty="No clicks recorded yet." cols={[{ label: "Clicks", value: (r) => int(r.events) }]} />
            <Ranked
              testid="ws-forms"
              title="Forms"
              rows={stats.forms}
              main={(r) => r.extra}
              empty="No forms used yet."
              cols={[
                { label: "Started", value: (r) => int(r.extra) },
                { label: "Sent", value: (r) => int(r.events) },
                { label: "Finished", value: (r) => pct(r.extra ? Math.min(1, r.events / r.extra) : null) },
              ]}
            />
            <Ranked testid="ws-notfound" title="Pages not found" note="Broken links people followed. Fix or redirect these." rows={stats.notFound} main={(r) => r.events} empty="None. Good." cols={[{ label: "Times", value: (r) => int(r.events) }]} />
            <section className="ws-card card" data-testid="ws-speed">
              <h3>Loading speed</h3>
              <p className="ws-note">From real visitors (Google’s Core Web Vitals; 3 in 4 visits are at least this fast).</p>
              {stats.vitals.length === 0 ? (
                <p className="ws-empty">Not enough visits yet.</p>
              ) : (
                <ul className="ws-vitals">
                  {stats.vitals.map((v) => (
                    <li key={v.name}>
                      <div>
                        <b>{VITAL_INFO[v.name].name}</b>
                        <span className="ws-note">{VITAL_INFO[v.name].what} {VITAL_INFO[v.name].limits}.</span>
                      </div>
                      <span className="ws-vital-val">{VITAL_INFO[v.name].fmt(v.value)}</span>
                      <span className={RATING[v.rating].cls}>{RATING[v.rating].label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <p className="ws-note">
            Visitors are counted once a day per device, without cookies, so the same person on two days counts twice. Visits end after 30 minutes without activity. UK days.
          </p>
        </>
      )}
    </section>
  );
}
