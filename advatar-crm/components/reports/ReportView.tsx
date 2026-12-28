import { compact, monthName, percent, platformLabel, viewsUnknown, type Group } from "@/lib/performance";
import type { ReportContent } from "@/lib/performance/read";
import { WebPerfPanel } from "@/components/performance/WebPerfPanel";
import { hasWebPerf } from "@/lib/web-performance";
import { honestLines } from "@/lib/performance/honest";

/**
 * One performance report, laid out to be read, printed, saved as a
 * PDF, or opened in Word. Headings, paragraphs, lists and plain tables
 * only, so it comes out the same in all four. Shared by the team's
 * report page and the client's portal, so what the client is sent is
 * exactly what the team checked.
 */
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${compact(Math.abs(n))}`;


export function ReportView({ content, internal = false }: { content: ReportContent; internal?: boolean }) {
  const c = content;
  const s = c.summary;
  const t = s.totals;
  const made = new Date(c.madeAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const period =
    c.from || c.to
      ? `${c.from ? new Date(`${c.from}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "The start"} to ${
          c.to ? new Date(`${c.to}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "today"
        }`
      : "Everything posted so far";

  const groupTable = (title: string, first: string, groups: Group[], name: (g: Group) => string, note?: string) =>
    groups.length > 0 && (
      <section>
        <h2>{title}</h2>
        {note && <p className="report-note">{note}</p>}
        <table>
          <thead>
            <tr>
              <th>{first}</th>
              <th>Videos</th>
              <th>Views</th>
              <th>Average views</th>
              <th>Likes</th>
              <th>Comments</th>
              <th>Shares</th>
              <th>Saves</th>
              <th>Engagement</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.name}>
                <td>{name(g)}</td>
                <td>{g.videos}</td>
                <td>
                  <strong>{viewsUnknown(g) ? "n/a" : compact(g.views)}</strong>
                </td>
                <td>{viewsUnknown(g) ? "n/a" : compact(g.avgViews)}</td>
                <td>{compact(g.likes)}</td>
                <td>{compact(g.comments)}</td>
                <td>{compact(g.shares)}</td>
                <td>{compact(g.saves)}</td>
                <td>{percent(g.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );

  const list = (title: string, items: string[]) =>
    items.length > 0 && (
      <section>
        <h2>{title}</h2>
        <ul>
          {items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </section>
    );

  // 0095: the month in three lines, and the plain truth about it, before anything else.
  const honest = honestLines(c);
  const short = c.lines && (c.lines.win || c.lines.learned || c.lines.next) ? c.lines : null;

  return (
    <article className="report" id="report">
      <header>
        <p className="report-kicker">Performance report · Advatar</p>
        <h1>{c.clientName}</h1>
        <p className="report-period">
          {c.range} · {period}
        </p>
        <p className="report-note">Prepared {made}</p>
      </header>

      {(short || honest.lines.length > 0) && (
        <section className="report-short">
          <h2>In short</h2>
          {short && (
            <ul>
              {short.win && (
                <li>
                  <strong>What went well:</strong> {short.win}
                </li>
              )}
              {short.learned && (
                <li>
                  <strong>What we learned:</strong> {short.learned}
                </li>
              )}
              {short.next && (
                <li>
                  <strong>{honest.down ? "What we'll change:" : "What's next:"}</strong> {short.next}
                </li>
              )}
            </ul>
          )}
          {honest.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </section>
      )}

      <section>
        <h2>{c.analysis.headline}</h2>
        <p className="report-overview">{c.analysis.overview}</p>
      </section>

      <section>
        <h2>The numbers</h2>
        <table className="report-totals">
          <tbody>
            <tr>
              <th>Views</th>
              <th>Videos</th>
              <th>Likes</th>
              <th>Comments</th>
              <th>Shares</th>
              <th>Saves</th>
              <th>Engagement rate</th>
            </tr>
            <tr>
              <td>
                <strong>{compact(t.views)}</strong>
              </td>
              <td>{t.videos}</td>
              <td>{compact(t.likes)}</td>
              <td>{compact(t.comments)}</td>
              <td>{compact(t.shares)}</td>
              <td>{compact(t.saves)}</td>
              <td>{percent(t.rate)}</td>
            </tr>
          </tbody>
        </table>
        <p className="report-note">Engagement rate is likes, comments, shares and saves for every view, counted on posts whose platform shares view counts. "n/a" means the platform doesn’t share views.</p>
      </section>

      {c.followers && (
        <section>
          <h2>Followers</h2>
          <table>
            <thead>
              <tr>
                <th>Platform</th>
                <th>At the start</th>
                <th>At the end</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {c.followers.rows.map((r) => (
                <tr key={r.platform}>
                  <td>{platformLabel(r.platform)}</td>
                  <td>
                    {compact(r.start)} <small>({shortDay(r.startDay)})</small>
                  </td>
                  <td>
                    {compact(r.end)} <small>({shortDay(r.endDay)})</small>
                  </td>
                  <td>
                    <strong>{signed(r.end - r.start)}</strong>
                  </td>
                </tr>
              ))}
              {c.followers.rows.length > 1 && (
                <tr>
                  <td>
                    <strong>All together</strong>
                  </td>
                  <td>{compact(c.followers.start)}</td>
                  <td>{compact(c.followers.end)}</td>
                  <td>
                    <strong>{signed(c.followers.end - c.followers.start)}</strong>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {c.followers.rows.some((r) => r.lateStart) && <p className="report-note">Where counting began after the start of this time, the change is from the first count.</p>}
        </section>
      )}

      {/* Phase 4: their website, leads and Google numbers, as they were when this was made. */}
      {hasWebPerf(c.web) && <WebPerfPanel web={c.web} videos={{ videos: t.videos, views: t.views }} report />}

      {list("What worked", c.analysis.worked)}
      {list("What needs improving", c.analysis.improve)}
      {list("What we tested", c.analysis.tested)}
      {list("What we’ll do next", c.analysis.next)}

      {groupTable("By content pillar", "Pillar", s.byPillar, (g) => g.name, "Ordered by average views per video.")}
      {groupTable("By platform", "Platform", s.byPlatform, (g) => platformLabel(g.name))}
      {groupTable("By type of video", "Type", s.byType, (g) => g.name)}
      {s.byMonth.length > 1 && groupTable("Month by month", "Posted in", s.byMonth, (g) => monthName(g.name))}

      <section>
        <h2>Every video</h2>
        <p className="report-note">Most watched first.</p>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Video</th>
              <th>Pillar</th>
              <th>Views</th>
              <th>Likes</th>
              <th>Comments</th>
              <th>Shares</th>
              <th>Saves</th>
              <th>Engagement</th>
            </tr>
          </thead>
          <tbody>
            {s.ranked.map((v, i) => (
              <tr key={v.id}>
                <td>{i + 1}</td>
                <td>
                  {v.title ?? v.name}
                  {v.title && (
                    <>
                      <br />
                      <small>{v.name}</small>
                    </>
                  )}
                </td>
                <td>{v.pillar ?? "–"}</td>
                <td>
                  <strong>{compact(v.views)}</strong>
                </td>
                <td>{compact(v.likes)}</td>
                <td>{compact(v.comments)}</td>
                <td>{compact(v.shares)}</td>
                <td>{compact(v.saves)}</td>
                <td>{percent(v.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.missingLinks.length + s.missingNumbers.length > 0 && (
        <p className="report-note report-internal">
          Not counted: {s.missingLinks.length} posted video{s.missingLinks.length === 1 ? "" : "s"} with no link and {s.missingNumbers.length} link
          {s.missingNumbers.length === 1 ? "" : "s"} with no numbers when this was made.
        </p>
      )}
    </article>
  );
}
