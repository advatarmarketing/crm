import Link from "next/link";
import { StatTile } from "@/components/StatTile";
import { TrendChart } from "@/components/seo/TrendChart";
import { ActionList, AiSwitch, CheckAccessButton, CopyText, RunAuditButton } from "@/components/seo/SeoControls";
import type { SeoData } from "@/lib/seo/view";
import { change } from "@/lib/site-stats";
import { daysUntil } from "@/lib/seo/health-view";
import { SEARCH_RANGES, SEARCH_RANGE_LABEL, countryName3, deviceName, shortPage, type Mover, type TopRow } from "@/lib/seo/search-view";
import { levelOf } from "@/lib/seo/score";

const int = (n: number) => new Intl.NumberFormat("en-GB").format(Math.round(n));
const pct = (n: number | null) => (n === null ? "—" : `${(n * 100).toFixed(1)}%`);
const pos = (n: number | null) => (n === null ? "—" : n.toFixed(1));
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const LEVEL_CLS: Record<string, string> = { "Needs work": "pill pill-danger", Fair: "pill pill-warn", Good: "pill pill-info", Excellent: "pill pill-ok" };
const SC_LINK = "https://search.google.com/search-console";

function Top({ title, rows, name, testid, note, empty = "Nothing yet." }: { title: string; rows: TopRow[]; name?: (k: string) => string; testid: string; note?: string; empty?: string }) {
  const top = rows.slice(0, 10);
  const max = Math.max(1, ...top.map((r) => r.clicks || r.impressions / 50));
  return (
    <section className="ws-card card" data-testid={testid}>
      <h3>{title}</h3>
      {note && <p className="ws-note">{note}</p>}
      {!top.length ? (
        <p className="ws-empty">{empty}</p>
      ) : (
        <table className="ws-table seo-table">
          <thead>
            <tr>
              <th scope="col"> </th>
              <th scope="col" className="num">Clicks</th>
              <th scope="col" className="num">Shown</th>
              <th scope="col" className="num">Position</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  <span className="ws-name" title={r.key}>{name ? name(r.key) : r.key}</span>
                  <span className="ws-bar" aria-hidden="true"><i style={{ width: `${((r.clicks || r.impressions / 50) / max) * 100}%` }} /></span>
                </th>
                <td className="num">{int(r.clicks)}</td>
                <td className="num">{int(r.impressions)}</td>
                <td className="num">{pos(r.position)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Movers({ title, rows, name, testid, up }: { title: string; rows: Mover[]; name?: (k: string) => string; testid: string; up: boolean }) {
  return (
    <section className="ws-card card" data-testid={testid}>
      <h3>{title}</h3>
      {!rows.length ? (
        <p className="ws-empty">{up ? "No rises in the last 28 days." : "No falls in the last 28 days."}</p>
      ) : (
        <ul className="seo-movers">
          {rows.map((m) => (
            <li key={m.key}>
              <span className="ws-name" title={m.key}>{name ? name(m.key) : m.key}</span>
              <span className={up ? "seo-up" : "seo-down"}>
                {up ? "▲" : "▼"} {m.clicksBefore} → {m.clicksNow} clicks
              </span>
              <span className="ws-note">
                shown {int(m.imprBefore)} → {int(m.imprNow)}
                {m.positionNow !== null ? ` · position ${pos(m.positionNow)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The client page's Search & SEO tab (0082): the Advatar SEO score and
 * how to raise it, Google Search Console's numbers, PageSpeed and the
 * site's health. CEO and operations managers only.
 */
export function SeoPanel({ data, clientId, basePath, isCeo }: { data: SeoData; clientId: string; basePath: string; isCeo: boolean }) {
  if (data.problem) {
    return (
      <section className="ws" data-testid="client-seo">
        <p className="sh-banner sh-banner-bad">{data.problem}</p>
      </section>
    );
  }
  const { sites, site, audit, history, search } = data;
  const href = (o: { range?: string; site?: string }) => `${basePath}&ss=${o.site ?? site.id}${o.range ? `&sr=${o.range}` : search ? `&sr=${search.range}` : ""}`;
  const canFix = isCeo && (site.mode === "manual" || (site.mode === "linked" && site.hasCode));
  const h = site.health;
  const sslDays = daysUntil(h?.sslExpires ?? null);
  const domDays = daysUntil(h?.domainExpires ?? null);
  const mob = audit?.psi?.mobile;
  const desk = audit?.psi?.desktop;
  const vs = search ? `vs the ${SEARCH_RANGE_LABEL[search.range]} before` : "";

  return (
    <section className="ws seo" data-testid="client-seo">
      <div className="ws-head">
        <div className="ws-sites">
          {sites.length > 1 ? (
            <nav className="sh-range" aria-label="Site">
              {sites.map((s) => (
                <Link key={s.id} href={href({ site: s.id })} aria-current={s.id === site.id ? "page" : undefined} scroll={false}>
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
        <RunAuditButton clientId={clientId} siteId={site.id} first={!audit} />
      </div>

      {/* ------------- Score ------------- */}
      <section className="card seo-score-card" data-testid="seo-score">
        {!audit ? (
          <div className="seo-empty">
            <h2>No audit yet</h2>
            <p>The site is checked every week automatically. Run the first one now to get its score and the list of ways to raise it.</p>
          </div>
        ) : audit.score === null ? (
          <div className="seo-empty">
            <h2>The site couldn't be checked</h2>
            <p>{audit.error ?? "Try again later."}</p>
          </div>
        ) : (
          <div className="seo-score-grid">
            <div className="seo-score-main">
              <span className="seo-score-label">Advatar SEO score</span>
              <span className="seo-score-num" data-testid="seo-score-num">
                {audit.score}
                <small>/100</small>
              </span>
              <span className={LEVEL_CLS[levelOf(audit.score)]} data-testid="seo-level">{levelOf(audit.score)}</span>
              <span className="ws-note">
                Checked {when(audit.ranAt)} · {audit.pagesCrawled} page{audit.pagesCrawled === 1 ? "" : "s"}
                {audit.linksChecked ? ` · ${audit.linksChecked} links` : ""}
                {site.seoNextAt ? ` · next ${when(site.seoNextAt)}` : ""}
              </span>
            </div>
            <ul className="seo-parts" data-testid="seo-parts">
              {audit.parts.map((p) => (
                <li key={p.id} data-measured={p.measured ? "" : undefined}>
                  <div className="seo-part-top">
                    <span>{p.label}</span>
                    <b>{p.measured ? `${Math.round(p.earned)} / ${p.max}` : "Not measured"}</b>
                  </div>
                  <span className="seo-meter" aria-hidden="true">
                    <i style={{ width: p.measured && p.max ? `${(p.earned / p.max) * 100}%` : "0%" }} />
                  </span>
                  {!p.measured && (
                    <span className="ws-note">
                      {p.id === "speed" ? "Add PAGESPEED_API_KEY in Vercel (Builder → Setup)." : p.id === "visibility" ? "Connect Google Search Console below." : "Couldn't be measured."}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {audit && audit.parts.some((p) => !p.measured) && audit.score !== null && <p className="ws-note seo-scaled">Parts that can't be measured yet are left out, and the rest is scaled to 100.</p>}
        {history.length > 1 && (
          <div className="seo-history">
            <h3>Score over time</h3>
            <TrendChart points={history.map((x) => ({ day: x.at, value: x.score }))} label="Score" fixedMax={100} testId="seo-history" />
          </div>
        )}
        <p className="ws-note seo-levels">0–49 Needs work · 50–69 Fair · 70–84 Good · 85–100 Excellent</p>
      </section>

      {/* ------------- Ways to increase ------------- */}
      {audit && audit.score !== null && (
        <section className="card card-pad" data-testid="seo-ways">
          <h2 className="seo-h2">Ways to increase the score</h2>
          {data.actions.length === 0 ? (
            <p className="ws-empty">Nothing left to fix. 🎉</p>
          ) : (
            <>
              <p className="ws-note">Best value first: the most points for the least work. “Mark fixed” checks that thing again straight away.</p>
              <ActionList actions={data.actions} clientId={clientId} siteId={site.id} canFix={canFix} />
            </>
          )}
        </section>
      )}

      {/* ------------- AI summary ------------- */}
      <section className="card card-pad" data-testid="seo-ai">
        <h2 className="seo-h2">This month’s priorities</h2>
        {audit?.ai ? (
          <>
            <ol className="seo-priorities" data-testid="seo-ai-summary">
              {audit.ai.priorities.map((p, i) => (
                <li key={i}>
                  <b>{p.title}</b>
                  <p>{p.why}</p>
                  <p className="seo-how">{p.how}</p>
                </li>
              ))}
            </ol>
            <p className="ws-note">Written by AI on {when(audit.aiAt)} from the audit and Google’s numbers. Check before acting.</p>
          </>
        ) : (
          <p className="ws-note">Switch this on for three plain-English priorities each month.</p>
        )}
        <AiSwitch clientId={clientId} siteId={site.id} on={site.seoAi} ready={data.aiReady} hasSummary={!!audit?.ai} />
      </section>

      {/* ------------- Google search ------------- */}
      <section className="card card-pad" data-testid="seo-search">
        <div className="ws-head">
          <h2 className="seo-h2">Google search</h2>
          {search && (
            <nav className="sh-range" aria-label="Period" data-testid="seo-range">
              {SEARCH_RANGES.map((r) => (
                <Link key={r} href={href({ range: r })} aria-current={r === search.range ? "page" : undefined} scroll={false}>
                  {SEARCH_RANGE_LABEL[r]}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {site.gscStatus !== "ok" ? (
          <div className="seo-connect" data-testid="seo-gsc-connect">
            {!data.serviceEmail ? (
              <p className="sh-banner sh-banner-bad">
                {data.keyProblem ?? "Google Search Console isn't set up yet."} {isCeo ? <Link href="/app/builder?tab=setup">Builder → Setup</Link> : "Ask the CEO to add it in Builder → Setup."} shows how (a one-time job).
              </p>
            ) : (
              <>
                <p>Connect this site to see what people search on Google to find it. A two-minute job, done once:</p>
                <ol className="seo-steps">
                  <li>
                    Open <a href={SC_LINK} target="_blank" rel="noopener noreferrer">Google Search Console ↗</a> signed in as whoever owns the site’s listing (often the client), and pick this site’s property. No property yet? Add one for <b>{site.url?.replace(/^https?:\/\//, "").replace(/\/$/, "")}</b> and verify it first.
                  </li>
                  <li>Go to <b>Settings → Users and permissions → Add user</b>.</li>
                  <li>
                    Paste this email:
                    <span className="seo-email">
                      <code data-testid="seo-service-email">{data.serviceEmail}</code>
                      <CopyText text={data.serviceEmail} label="Copy" className="btn seo-mini" testId="seo-copy-email" />
                    </span>
                  </li>
                  <li>Choose <b>Restricted</b> permission, then <b>Add</b>.</li>
                  <li>Come back here and press Check access. (It is also checked every morning.)</li>
                </ol>
                {site.gscStatus === "no_access" && <p className="bs-bad">Last checked {when(site.gscCheckedAt)}: not added yet.</p>}
                <CheckAccessButton clientId={clientId} siteId={site.id} />
              </>
            )}
          </div>
        ) : !search ? (
          <div className="seo-connect">
            <p>Connected to <code>{site.gscProperty}</code>. Google hasn’t shared any numbers yet: a new site can take a few days to appear.</p>
            <CheckAccessButton clientId={clientId} siteId={site.id} label="Fetch Google's numbers now" />
          </div>
        ) : (
          <>
            <p className="ws-note">
              {when(search.from)} – {when(search.to)} · from <code>{site.gscProperty}</code>. Google’s numbers are 2–3 days behind and the last few days can still change.
            </p>
            <div className="dashboard-widgets ws-tiles" data-testid="seo-tiles">
              <StatTile label="Clicks from Google" value={int(search.now.clicks)} delta={change(search.now.clicks, search.prev.clicks)} hint={`${int(search.prev.clicks)} ${vs}`} />
              <StatTile label="Times shown" value={int(search.now.impressions)} delta={change(search.now.impressions, search.prev.impressions)} hint={`${int(search.prev.impressions)} ${vs}`} />
              <StatTile label="Click rate" value={pct(search.now.ctr)} hint={`${pct(search.prev.ctr)} ${vs}`} />
              <StatTile label="Average position" value={pos(search.now.position)} hint={`${pos(search.prev.position)} ${vs}. Lower is better; 1–10 is page one`} tone={search.now.position !== null && search.now.position <= 10 ? "ok" : "neutral"} />
            </div>
            <div className="ws-grid">
              <section className="ws-card card" data-testid="seo-chart-clicks">
                <h3>Clicks {search.weekly ? "each week" : "each day"}</h3>
                <TrendChart points={search.series.map((p) => ({ day: p.day, value: p.clicks }))} label="Clicks" weekly={search.weekly} />
              </section>
              <section className="ws-card card" data-testid="seo-chart-impressions">
                <h3>Times shown {search.weekly ? "each week" : "each day"}</h3>
                <TrendChart points={search.series.map((p) => ({ day: p.day, value: p.impressions }))} label="Times shown" weekly={search.weekly} />
              </section>
              <section className="ws-card card" data-testid="seo-chart-position">
                <h3>Average position</h3>
                <TrendChart points={search.series.map((p) => ({ day: p.day, value: p.position }))} label="Position" invert digits={1} weekly={search.weekly} />
              </section>
            </div>
            {search.dimsCapped && <p className="ws-note">The lists below cover the last 3 months.</p>}
            <div className="ws-grid">
              <Top title="Top search terms" rows={search.queries} testid="seo-queries" />
              <Top title="Top pages" rows={search.pages} name={shortPage} testid="seo-pages" />
              <Top
                title="Almost there: page two"
                rows={search.almost}
                testid="seo-almost"
                note="Search terms at position 8–20 in the last 28 days. A little work on these pages can move them onto page one."
                empty="None right now."
              />
              <Movers title="Biggest rises" rows={search.rises} testid="seo-rises" up />
              <Movers title="Biggest falls" rows={search.falls} testid="seo-falls" up={false} />
              {(search.pageRises.length > 0 || search.pageFalls.length > 0) && (
                <section className="ws-card card" data-testid="seo-page-movers">
                  <h3>Pages that moved</h3>
                  <ul className="seo-movers">
                    {[...search.pageRises.map((m) => ({ m, up: true })), ...search.pageFalls.map((m) => ({ m, up: false }))].map(({ m, up }) => (
                      <li key={m.key + up}>
                        <span className="ws-name" title={m.key}>{shortPage(m.key)}</span>
                        <span className={up ? "seo-up" : "seo-down"}>
                          {up ? "▲" : "▼"} {m.clicksBefore} → {m.clicksNow} clicks
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <Top title="Countries" rows={search.countries} name={countryName3} testid="seo-countries" />
              <Top title="Devices" rows={search.devices} name={deviceName} testid="seo-devices" />
            </div>
            <section className="ws-card card" data-testid="seo-index">
              <h3>In Google’s index</h3>
              {!site.gscExtra ? (
                <p className="ws-empty">Checked with the next audit.</p>
              ) : (
                <>
                  <p className="ws-note">Sitemaps submitted to Google:</p>
                  {site.gscExtra.sitemaps.length === 0 ? (
                    <p className="bs-bad">None. In Search Console → Sitemaps, add sitemap.xml.</p>
                  ) : (
                    <ul className="seo-list">
                      {site.gscExtra.sitemaps.map((s) => (
                        <li key={s.path}>
                          <span className="ws-name">{shortPage(s.path)}</span>
                          <span className={s.errors ? "pill pill-danger" : s.isPending ? "pill" : "pill pill-ok"}>{s.errors ? `${s.errors} errors` : s.isPending ? "Waiting" : "Read OK"}</span>
                          <span className="ws-note">
                            {s.submitted !== null ? `${s.submitted} pages listed` : ""}
                            {s.lastDownloaded ? ` · read ${when(s.lastDownloaded)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {site.gscExtra.pages.length > 0 && (
                    <>
                      <p className="ws-note">Key pages:</p>
                      <ul className="seo-list">
                        {site.gscExtra.pages.map((p) => (
                          <li key={p.url}>
                            <span className="ws-name">{shortPage(p.url)}</span>
                            <span className={p.verdict === "PASS" ? "pill pill-ok" : "pill pill-warn"}>{p.verdict === "PASS" ? "In Google" : "Not in Google"}</span>
                            <span className="ws-note">
                              {p.coverage ?? ""}
                              {p.lastCrawl ? ` · last read ${when(p.lastCrawl)}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </section>

      {/* ------------- Speed ------------- */}
      <section className="card card-pad" data-testid="seo-speed">
        <h2 className="seo-h2">Speed (Google PageSpeed)</h2>
        {!data.psiReady && !audit?.psi ? (
          <p className="ws-note">{isCeo ? <>Add PAGESPEED_API_KEY in Vercel to measure speed: <Link href="/app/builder?tab=setup">Builder → Setup</Link> shows how.</> : "Ask the CEO to add the PageSpeed key (Builder → Setup)."}</p>
        ) : !audit?.psi ? (
          <p className="ws-note">Measured with the next audit.</p>
        ) : (
          <div className="seo-psi">
            {[mob, desk].map((r) =>
              r ? (
                <div key={r.strategy} className="seo-psi-col" data-testid={`seo-psi-${r.strategy}`}>
                  <h3>{r.strategy === "mobile" ? "On a phone" : "On a computer"}</h3>
                  {!r.ok ? (
                    <p className="bs-bad">{r.error}</p>
                  ) : (
                    <ul className="seo-psi-scores">
                      {(
                        [
                          ["performance", "Speed"],
                          ["seo", "Search basics"],
                          ["accessibility", "Accessibility"],
                          ["best-practices", "Best practice"],
                        ] as const
                      ).map(([k, label]) => {
                        const v = r.scores[k];
                        return (
                          <li key={k}>
                            <span className={`seo-ring ${v === undefined ? "" : v >= 90 ? "is-good" : v >= 50 ? "is-ok" : "is-poor"}`}>{v ?? "—"}</span>
                            <span>{label}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {r.ok && r.strategy === "mobile" && (
                    <p className="ws-note">
                      {r.field
                        ? `Real visitors: main content in ${r.field.lcp !== null ? `${(r.field.lcp / 1000).toFixed(1)}s` : "—"}, reacts in ${r.field.inp ?? "—"}ms, layout shift ${r.field.cls !== null ? r.field.cls.toFixed(2) : "—"}.`
                        : "Not enough visitors yet for Google’s real-visitor numbers (Core Web Vitals); the lab test is used instead."}
                    </p>
                  )}
                </div>
              ) : null
            )}
          </div>
        )}
      </section>

      {/* ------------- Health ------------- */}
      <section className="card card-pad" data-testid="seo-health">
        <h2 className="seo-h2">Site health</h2>
        {!h ? (
          <p className="ws-note">Checked every morning.</p>
        ) : (
          <ul className="seo-health">
            <li>
              <span className={h.up ? "pill pill-ok" : "pill pill-danger"} data-testid="seo-up">{h.up ? "Up" : "Down"}</span>
              <span>{h.up ? `Answered in ${h.ms ?? "—"}ms` : h.error ?? "Not answering"} · checked {when(h.at)}</span>
            </li>
            <li>
              <span className={sslDays === null ? "pill" : sslDays <= 14 ? "pill pill-danger" : "pill pill-ok"}>Security certificate</span>
              <span>{h.sslExpires ? `Runs out ${when(h.sslExpires)} (${sslDays} days)` : h.url.startsWith("https://") ? h.sslError ?? "Couldn't be read" : "The site isn't on https"}</span>
            </li>
            <li>
              <span className={domDays === null ? "pill" : domDays <= 30 ? "pill pill-danger" : "pill pill-ok"}>Domain</span>
              <span>{h.domain ? (h.domainExpires ? `${h.domain} runs out ${when(h.domainExpires)} (${domDays} days)` : `${h.domain}: expiry date not published`) : "Hosted address (renewed by the host)"}</span>
            </li>
            {site.connected && (
              <li>
                <span className={site.lastSeenAt && Date.now() - Date.parse(site.lastSeenAt) < 2 * 86_400_000 ? "pill pill-ok" : "pill pill-warn"}>Reporting to the CRM</span>
                <span>{site.lastSeenAt ? `Last heard from ${when(site.lastSeenAt)}` : "Not heard from yet"}</span>
              </li>
            )}
          </ul>
        )}
        <p className="ws-note">The CEO is told if the site goes down, stops reporting for 2 days, its certificate or domain is about to run out, or its SEO score drops by 10 or more.</p>
      </section>
    </section>
  );
}
