import { compact } from "@/lib/performance";
import { chain, money, type WebPerf } from "@/lib/web-performance";
import { formatMetric } from "@/lib/builder/metrics";

/**
 * Performance → "Website & leads" (Phase 4): the chain from videos to
 * sales, then the website, the leads and Google search for the same
 * time as the rest of the page. Used on the Performance tab, and (with
 * `report`) inside a saved report, where it is printed and sent.
 */

const pct = (v: number | null, dp = 0) => (v === null ? "–" : `${(v * 100).toFixed(dp)}%`);
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const mins = (ms: number | null) => {
  if (ms === null) return "–";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

/** "+12%" against the time before, or nothing to compare. */
export function changeText(now: number, before: number | null | undefined, lowerIsBetter = false): { text: string; dir: "up" | "down" | "flat" } | null {
  if (before === null || before === undefined) return null;
  if (!before) return now ? { text: "new", dir: lowerIsBetter ? "down" : "up" } : null;
  const c = Math.round(((now - before) / before) * 100);
  const good = lowerIsBetter ? c < 0 : c > 0;
  return { text: `${c > 0 ? "+" : c < 0 ? "−" : "±"}${Math.abs(c)}%`, dir: c === 0 ? "flat" : good ? "up" : "down" };
}

function Tile({ label, value, change, note, testid }: { label: string; value: string; change?: ReturnType<typeof changeText>; note?: string | null; testid?: string }) {
  return (
    <div className="wpp-tile" data-testid={testid}>
      <span className="wpp-tile-label">{label}</span>
      <strong className="wpp-tile-value">{value}</strong>
      {change && (
        <span className="wpp-change" data-dir={change.dir}>
          {change.text}
        </span>
      )}
      {note && <span className="wpp-tile-note">{note}</span>}
    </div>
  );
}

function List({ title, rows, testid }: { title: string; rows: { key: string; value: string }[]; testid?: string }) {
  if (!rows.length) return null;
  return (
    <div className="wpp-list" data-testid={testid}>
      <h4>{title}</h4>
      <ol>
        {rows.map((r) => (
          <li key={r.key}>
            <span className="wpp-list-key">{r.key}</span>
            <span className="wpp-list-val">{r.value}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function WebPerfPanel({ web, videos, report = false }: { web: WebPerf; videos: { videos: number; views: number }; report?: boolean }) {
  if (report) return <WebPerfReport web={web} videos={videos} />;
  const w = web.website;
  const c = web.crm;
  const g = web.google;
  const n = web.numbers ?? null;
  const steps = chain(videos, web);
  const before = web.prevFrom ? `against ${day(web.prevFrom)} to ${day(web.prevTo!)}` : null;

  return (
    <section className="wpp" data-testid="web-perf">
      <header className="wpp-head">
        <h3>Website &amp; leads</h3>
        <p className="wpp-sub">
          {day(web.from)} to {day(web.to)}
          {before ? ` · changes ${before}` : ""}
        </p>
      </header>

      <ol className="wpp-chain" data-testid="web-chain" aria-label="From videos to sales">
        {steps.map((s, i) => (
          <li key={s.id} className="wpp-step" data-empty={s.value === null ? "1" : undefined}>
            <span className="wpp-step-label">{s.label}</span>
            <strong className="wpp-step-value">{s.value === null ? "–" : compact(s.value)}</strong>
            {s.note && <span className="wpp-step-note">{s.note}</span>}
            {i < steps.length - 1 && <span className="wpp-arrow" aria-hidden="true" />}
          </li>
        ))}
      </ol>

      {w && (
        <div className="wpp-part" data-testid="web-perf-website">
          <h4 className="wpp-part-title">
            Website <span className="wpp-part-sub">{w.sites.join(", ")}</span>
          </h4>
          <div className="wpp-tiles">
            <Tile label="Visitors" value={compact(w.visitors)} change={changeText(w.visitors, w.prev?.visitors)} />
            <Tile label="Visits" value={compact(w.visits)} change={changeText(w.visits, w.prev?.visits)} />
            <Tile label="Visits from social" value={compact(w.social.visits)} note={w.social.paid ? `${compact(w.social.paid)} from ads` : null} testid="wpp-social" />
            <Tile label="Goals reached" value={compact(w.goals)} change={changeText(w.goals, w.prev?.goals)} note={`${pct(w.conversionRate, 1)} of visits`} />
            <Tile label="Time on site" value={mins(w.timePerVisit)} note="a visit" />
            <Tile label="Left after one page" value={pct(w.bounceRate)} />
          </div>
          <div className="wpp-lists">
            <List title="Where visits came from" rows={w.sources.map((s) => ({ key: s.key, value: compact(s.visits) }))} testid="wpp-sources" />
            <List title="Social media that sent visits" rows={w.social.platforms.map((s) => ({ key: s.key, value: compact(s.visits) }))} testid="wpp-social-list" />
            <List title="Top pages" rows={w.pages.map((p) => ({ key: p.key, value: `${compact(p.views)} views` }))} />
            <List title="Goals" rows={w.goalList.map((x) => ({ key: x.key, value: compact(x.times) }))} />
            <List title="Forms (started → sent)" rows={w.forms.map((f) => ({ key: f.key, value: `${compact(f.started)} → ${compact(f.sent)}` }))} />
          </div>
        </div>
      )}

      {c && (
        <div className="wpp-part" data-testid="web-perf-crm">
          <h4 className="wpp-part-title">Leads</h4>
          <div className="wpp-tiles">
            <Tile label="Leads" value={compact(c.leads)} change={changeText(c.leads, c.leadsPrev)} />
            <Tile label="Booked" value={compact(c.booked)} note="of this time's leads" />
            <Tile label="Won" value={compact(c.won)} note={c.conversion === null ? null : `${pct(c.conversion)} of leads`} />
            <Tile label="Sales" value={money(c.sales, c.currency)} testid="wpp-sales" />
            <Tile label="From Advatar" value={compact(c.fromAdvatar)} note={c.fromAdvatarSales ? `${money(c.fromAdvatarSales, c.currency)} won` : null} />
            <Tile label="From social" value={compact(c.fromSocial)} />
          </div>
          <div className="wpp-lists">
            <List title="Where leads came from" rows={c.bySource.map((s) => ({ key: s.label, value: compact(s.count) }))} testid="wpp-lead-sources" />
          </div>
        </div>
      )}

      {g && (
        <div className="wpp-part" data-testid="web-perf-google">
          <h4 className="wpp-part-title">Google search</h4>
          <div className="wpp-tiles">
            <Tile label="Clicks from Google" value={compact(g.clicks)} change={changeText(g.clicks, g.prev?.clicks)} />
            <Tile label="Seen in Google" value={compact(g.impressions)} change={changeText(g.impressions, g.prev?.impressions)} note="times" />
            <Tile
              label="Average position"
              value={g.position === null ? "–" : g.position.toFixed(1)}
              change={g.position !== null && g.prev?.position ? changeText(g.position, g.prev.position, true) : null}
              note="lower is better"
            />
            <Tile label="SEO score" value={g.seoScore === null ? "–" : `${g.seoScore}/100`} note={g.seoScoreAt ? `checked ${day(g.seoScoreAt.slice(0, 10))}` : null} testid="wpp-seo" />
          </div>
          <div className="wpp-lists">
            <List title="Top searches" rows={g.queries.map((q) => ({ key: q.key, value: `${compact(q.clicks)} clicks` }))} />
          </div>
          {g.lastDay && g.lastDay < web.to && <p className="wpp-note">Google&rsquo;s numbers run a few days behind: these go up to {day(g.lastDay)}.</p>}
        </div>
      )}

      {n && n.length > 0 && (
        <div className="wpp-part" data-testid="web-perf-numbers">
          <h4 className="wpp-part-title">
            Business numbers <span className="wpp-part-sub">sent by their app each day</span>
          </h4>
          <div className="wpp-tiles">
            {n.map((x) => (
              <Tile
                key={x.key}
                label={x.label}
                value={formatMetric(x.value, x.unit, x.currency)}
                change={x.prev === null ? null : changeText(x.value, x.prev)}
                note={x.how === "latest" ? `on ${day(x.lastDay)}` : x.how === "average" ? "average" : null}
                testid={`wpp-num-${x.key}`}
              />
            ))}
          </div>
        </div>
      )}

      <p className="wpp-note">
        Visits and leads are counted on their website and CRM; views are counted on the videos. They show how people moved from one to the next, not that one video made one sale.
      </p>
    </section>
  );
}

/**
 * The same, for a saved report: headings and plain tables only, like the
 * rest of the report, so it prints, saves as a PDF and opens in Word the
 * same way.
 */
function WebPerfReport({ web, videos }: { web: WebPerf; videos: { videos: number; views: number } }) {
  const w = web.website;
  const c = web.crm;
  const g = web.google;
  const n = web.numbers ?? null;
  const steps = chain(videos, web);
  const ch = (now: number, before: number | null | undefined, lower = false) => changeText(now, before, lower)?.text ?? "–";
  const has = web.prevFrom !== null;
  const pairs = (title: string, head: [string, string], rows: { key: string; value: string }[]) =>
    rows.length > 0 && (
      <>
        <h3>{title}</h3>
        <table>
          <thead>
            <tr>
              <th>{head[0]}</th>
              <th>{head[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.key}</td>
                <td>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  const figures = (rows: { label: string; value: string; change?: string; note?: string | null }[]) => (
    <table>
      <thead>
        <tr>
          <th>&nbsp;</th>
          <th>This time</th>
          {has && <th>Change</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <td>{r.label}</td>
            <td>
              <strong>{r.value}</strong>
              {r.note ? <small> ({r.note})</small> : null}
            </td>
            {has && <td>{r.change ?? "–"}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <section className="report-web" data-testid="web-perf">
      <h2>Website &amp; leads</h2>
      <p className="report-note">
        {day(web.from)} to {day(web.to)}
        {has ? `. Changes are against ${day(web.prevFrom!)} to ${day(web.prevTo!)}.` : "."}
      </p>
      <h3>From videos to sales</h3>
      <table className="report-chain" data-testid="web-chain">
        <thead>
          <tr>
            {steps.map((s) => (
              <th key={s.id}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {steps.map((s) => (
              <td key={s.id}>
                <strong>{s.value === null ? "–" : compact(s.value)}</strong>
                {s.note && (
                  <>
                    <br />
                    <small>{s.note}</small>
                  </>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {w && (
        <>
          <h3>Your website</h3>
          {figures([
            { label: "Visitors", value: compact(w.visitors), change: ch(w.visitors, w.prev?.visitors) },
            { label: "Visits", value: compact(w.visits), change: ch(w.visits, w.prev?.visits) },
            { label: "Visits from social media", value: compact(w.social.visits), note: w.social.paid ? `${compact(w.social.paid)} from ads` : null },
            { label: "Goals reached", value: compact(w.goals), change: ch(w.goals, w.prev?.goals), note: `${pct(w.conversionRate, 1)} of visits` },
            { label: "Time on site", value: mins(w.timePerVisit), note: "a visit" },
            { label: "Left after one page", value: pct(w.bounceRate) },
          ])}
          {pairs("Where visits came from", ["Source", "Visits"], w.sources.map((s) => ({ key: s.key, value: compact(s.visits) })))}
          {pairs("Social media that sent visits", ["Platform", "Visits"], w.social.platforms.map((s) => ({ key: s.key, value: compact(s.visits) })))}
          {pairs("Top pages", ["Page", "Views"], w.pages.map((p) => ({ key: p.key, value: compact(p.views) })))}
          {pairs("Goals", ["Goal", "Times"], w.goalList.map((x) => ({ key: x.key, value: compact(x.times) })))}
          {pairs("Forms", ["Form", "Started → sent"], w.forms.map((f) => ({ key: f.key, value: `${compact(f.started)} → ${compact(f.sent)}` })))}
        </>
      )}

      {c && (
        <>
          <h3>Leads</h3>
          {figures([
            { label: "Leads", value: compact(c.leads), change: ch(c.leads, c.leadsPrev) },
            { label: "Booked", value: compact(c.booked), note: "of this time's leads" },
            { label: "Won", value: compact(c.won), note: c.conversion === null ? null : `${pct(c.conversion)} of leads` },
            { label: "Sales", value: money(c.sales, c.currency) },
            { label: "Leads from Advatar", value: compact(c.fromAdvatar), note: c.fromAdvatarSales ? `${money(c.fromAdvatarSales, c.currency)} won` : null },
            { label: "Leads from social media", value: compact(c.fromSocial) },
          ])}
          {pairs("Where leads came from", ["Source", "Leads"], c.bySource.map((s) => ({ key: s.label, value: compact(s.count) })))}
        </>
      )}

      {g && (
        <>
          <h3>Google search</h3>
          {figures([
            { label: "Clicks from Google", value: compact(g.clicks), change: ch(g.clicks, g.prev?.clicks) },
            { label: "Times seen in Google", value: compact(g.impressions), change: ch(g.impressions, g.prev?.impressions) },
            {
              label: "Average position (lower is better)",
              value: g.position === null ? "–" : g.position.toFixed(1),
              change: g.position !== null && g.prev?.position ? ch(g.position, g.prev.position, true) : "–",
            },
            { label: "SEO score", value: g.seoScore === null ? "–" : `${g.seoScore}/100`, note: g.seoScoreAt ? `checked ${day(g.seoScoreAt.slice(0, 10))}` : null },
          ])}
          {pairs("Top searches", ["Search", "Clicks"], g.queries.map((q) => ({ key: q.key, value: compact(q.clicks) })))}
          {g.lastDay && g.lastDay < web.to && <p className="report-note">Google&rsquo;s numbers run a few days behind: these go up to {day(g.lastDay)}.</p>}
        </>
      )}

      {n && n.length > 0 && (
        <>
          <h3>Business numbers</h3>
          {figures(
            n.map((x) => ({
              label: x.label,
              value: formatMetric(x.value, x.unit, x.currency),
              change: x.prev === null ? "–" : ch(x.value, x.prev),
              note: x.how === "latest" ? `on ${day(x.lastDay)}` : x.how === "average" ? "average" : null,
            }))
          )}
        </>
      )}
      <p className="report-note">Visits and leads are counted on your website and CRM; views are counted on the videos. Together they show how people moved from one to the next.</p>
    </section>
  );
}
