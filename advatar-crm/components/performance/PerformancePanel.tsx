"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { StatTile } from "@/components/StatTile";
import { BarChart } from "@/components/BarChart";
import { todayKey, type VideoCycle } from "@/lib/videos";
import { compact, loadPerformance, percent, platformLabel, summarise, viewsUnknown, PLATFORMS, type Group, type PerfVideo } from "@/lib/performance";
import { createReportAction, deleteReportAction, gatherMetricsAction, metricsSetupAction, webPerfAction, type GatherResult } from "@/app/app/performance/actions";
import { WebPerfPanel } from "./WebPerfPanel";
import { hasWebPerf, type WebPerf } from "@/lib/web-performance";
import { PostRow, type MetricsSetup } from "./PostRow";
import { LineChart } from "./LineChart";
import {
  GROWTH_METRICS,
  autoUnit,
  filterPlatform,
  followerSpan,
  growthSeries,
  growthWindow,
  loadGrowth,
  platformName,
  type GrowthData,
  type GrowthMetric,
  type PlatformFilter,
  type Unit,
} from "@/lib/performance/growth";

/**
 * How a client's videos are doing: every posted video's numbers added
 * up for the time chosen, split by platform, pillar and month, with
 * anything that is missing listed so it can be filled in on the spot.
 */

type Mode = "all" | "months" | "last" | "custom";

interface SavedReport {
  id: string;
  title: string;
  created_at: string;
}

function monthsAgo(n: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return todayKey(d);
}

type ChartWindow = "page" | "7" | "30" | "90" | "180" | "365" | "all" | "custom";
const CHART_WINDOWS: { id: ChartWindow; label: string }[] = [
  { id: "page", label: "Same as the page" },
  { id: "7", label: "Last 7 days" },
  { id: "30", label: "Last 30 days" },
  { id: "90", label: "Last 90 days" },
  { id: "180", label: "Last 6 months" },
  { id: "365", label: "Last 12 months" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Between two dates…" },
];

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayKey(d);
}

const day = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const followerDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Change({ from, to }: { from: number; to: number }) {
  const d = to - from;
  const pct = from > 0 ? (d / from) * 100 : null;
  return (
    <span className="perf-change" data-dir={d > 0 ? "up" : d < 0 ? "down" : "flat"}>
      {d > 0 ? "+" : d < 0 ? "−" : "±"}
      {compact(Math.abs(d))}
      {pct != null && ` (${d >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%)`}
    </span>
  );
}

export function PerformancePanel({
  clientId,
  onOpenVideo,
  webOn = false,
}: {
  clientId: string;
  onOpenVideo: (videoId: string) => void;
  /** Phase 4: they have a website or CRM with us, and this person manages them. */
  webOn?: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [videos, setVideos] = useState<PerfVideo[]>([]);
  const [cycles, setCycles] = useState<VideoCycle[]>([]);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [setup, setSetup] = useState<MetricsSetup>({ youtube: false });

  const [mode, setMode] = useState<Mode>("all");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [last, setLast] = useState(12);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const [gathering, setGathering] = useState(false);
  const [gathered, setGathered] = useState<GatherResult | null>(null);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [madeReport, setMadeReport] = useState<{ id: string; problem: string | null } | null>(null);

  const [growth, setGrowth] = useState<GrowthData>({ points: [], extra: [], linked: [], startedOn: null });
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [metric, setMetric] = useState<GrowthMetric>("views");
  const [unitPick, setUnitPick] = useState<Unit | null>(null);
  const [running, setRunning] = useState(true);
  // The chart's own time window: "page" follows the Time picker above.
  const [chartWin, setChartWin] = useState<ChartWindow>("page");
  const [chartFrom, setChartFrom] = useState("");
  const [chartTo, setChartTo] = useState("");

  const load = useCallback(async () => {
    const [perf, reps] = await Promise.all([
      loadPerformance(supabase, clientId),
      supabase.from("performance_reports").select("id, title, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(20),
    ]);
    // Followers, and posts read from the profiles that aren't one of the
    // planned videos' links (so the numbers are the whole account's).
    const g = await loadGrowth(supabase, clientId, perf.videos);
    setGrowth(g);
    setAvailable(perf.available);
    setVideos([...perf.videos, ...g.extra]);
    setCycles(perf.cycles);
    setReports((reps.error ? [] : reps.data ?? []) as SavedReport[]);
    setLoading(false);
  }, [supabase, clientId]);

  useEffect(() => {
    load();
    metricsSetupAction(clientId).then(setSetup);
  }, [load]);

  // The time chosen, as two dates and the words for it.
  const range = useMemo(() => {
    if (mode === "months" && cycles.length > 0) {
      const a = cycles.find((c) => c.id === fromMonth) ?? cycles[cycles.length - 1];
      const picked = cycles.find((c) => c.id === toMonth) ?? a;
      const b = picked.number < a.number ? a : picked;
      return { from: a.starts_on, to: b.ends_on, label: a.id === b.id ? `Month ${a.number}` : `Months ${a.number} to ${b.number}`, detail: `${day(a.starts_on)} to ${day(b.ends_on)}` };
    }
    if (mode === "last") {
      const from = monthsAgo(last);
      return { from, to: todayKey(), label: last === 24 ? "The last 2 years" : last === 12 ? "The last 12 months" : `The last ${last} months`, detail: `${day(from)} to today` };
    }
    if (mode === "custom" && (customFrom || customTo)) {
      return { from: customFrom || null, to: customTo || null, label: `${customFrom ? day(customFrom) : "The start"} to ${customTo ? day(customTo) : "today"}`, detail: "" };
    }
    return { from: null as string | null, to: null as string | null, label: "All time", detail: "Every video so far" };
  }, [mode, cycles, fromMonth, toMonth, last, customFrom, customTo]);

  // Every platform we post on or have numbers from, for the platform buttons.
  const platforms = useMemo(() => {
    const seen = new Set<string>([...growth.linked, ...growth.points.map((p) => p.platform)]);
    for (const v of videos) for (const p of v.posts) seen.add(p.platform);
    return PLATFORMS.filter((p) => seen.has(p.id));
  }, [videos, growth]);
  const shown = useMemo(() => filterPlatform(videos, platform), [videos, platform]);
  const s = useMemo(() => summarise(shown, range.from, range.to), [shown, range.from, range.to]);
  const followers = useMemo(() => followerSpan(growth.points, range.from, range.to, platform), [growth.points, range.from, range.to, platform]);

  // Website & leads for the same time (Phase 4).
  const [web, setWeb] = useState<WebPerf | null>(null);
  const [webLoading, setWebLoading] = useState(false);
  useEffect(() => {
    if (!webOn) return;
    let live = true;
    setWebLoading(true);
    webPerfAction(clientId, range.from, range.to)
      .then((w) => live && setWeb(w))
      .catch(() => live && setWeb(null))
      .finally(() => live && setWebLoading(false));
    return () => {
      live = false;
    };
  }, [webOn, clientId, range.from, range.to]);
  // The chart's window: its own, or the page's.
  const chartRange = useMemo(() => {
    if (chartWin === "page") return { from: range.from, to: range.to };
    if (chartWin === "all") return { from: null as string | null, to: null as string | null };
    if (chartWin === "custom") return { from: chartFrom || null, to: chartTo || null };
    return { from: daysAgo(Number(chartWin)), to: todayKey() };
  }, [chartWin, chartFrom, chartTo, range.from, range.to]);
  const chartS = useMemo(() => summarise(shown, chartRange.from, chartRange.to), [shown, chartRange.from, chartRange.to]);
  const chartFollowers = useMemo(() => followerSpan(growth.points, chartRange.from, chartRange.to, platform), [growth.points, chartRange.from, chartRange.to, platform]);
  const span = useMemo(
    () => growthWindow(shown, growth.points.filter((p) => platform === "all" || p.platform === platform), chartRange.from, chartRange.to),
    [shown, growth.points, platform, chartRange.from, chartRange.to]
  );
  const unit: Unit = unitPick ?? (span ? autoUnit(span.from, span.to) : "day");
  const lines = useMemo(
    () =>
      span
        ? growthSeries({ videos: shown, points: growth.points, from: span.from, to: span.to, unit, metric, platform, running, rgbOf: (p) => PLATFORMS.find((x) => x.id === p)?.rgb ?? null })
        : null,
    [span, shown, growth.points, unit, metric, platform, running]
  );

  async function gather() {
    setGathering(true);
    setError(null);
    const res = await gatherMetricsAction(clientId);
    await load();
    setGathering(false);
    if (res.error) return setError(res.error);
    setGathered(res);
  }

  async function report() {
    setReporting(true);
    setError(null);
    setMadeReport(null);
    const res = await createReportAction(clientId, range.from, range.to, range.label, platform);
    setReporting(false);
    if (res.error || !res.id) return setError(res.error ?? "The report couldn’t be made.");
    setMadeReport({ id: res.id, problem: res.problem ?? null });
    load();
  }

  if (loading) return <p style={{ color: "var(--text-3)" }}>Loading…</p>;
  if (!available) {
    return (
      <div className="card card-pad" style={{ maxWidth: 760 }}>
        <h2 className="vm-title">Performance</h2>
        <p className="vm-hint">
          Performance isn’t switched on yet. Database update <strong>0046</strong> needs running in Supabase.
        </p>
      </div>
    );
  }

  const missing = s.missingLinks.length + s.missingNumbers.length;
  const t = s.totals;
  const bars = (groups: Group[], name: (g: Group) => string) => groups.map((g) => ({ label: `${name(g)} (${g.videos})`, value: g.avgViews }));
  const table = (groups: Group[], first: string, name: (g: Group) => string) => (
    <div className="perf-scroll">
      <table className="perf-table">
        <thead>
          <tr>
            <th>{first}</th>
            <th>Videos</th>
            <th>Views</th>
            <th>Avg views</th>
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
              <th scope="row">{name(g)}</th>
              <td>{g.videos}</td>
              <td className="is-main">{viewsUnknown(g) ? <span title="This platform doesn’t share view counts">n/a</span> : compact(g.views)}</td>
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
    </div>
  );

  return (
    <div className="vm perf fade-in">
      <header className="perf-head">
        <div>
          <h2 className="vm-title">Performance</h2>
          <p className="vm-dates">
            <span>
              {range.label}
              {platform !== "all" ? ` · ${platformName(platform)}` : ""}
            </span>
            {range.detail && <span className="vm-dates-note">{range.detail}</span>}
          </p>
        </div>
        <div className="perf-buttons">
          <button type="button" className="btn btn-primary" onClick={gather} disabled={gathering}>
            {gathering ? "Gathering…" : "Gather all metrics"}
          </button>
          <button type="button" className="btn" onClick={report} disabled={reporting || t.videos === 0} title={t.videos === 0 ? "No numbers in this time yet" : undefined}>
            {reporting ? "Writing the report… (up to a minute)" : "Create report"}
          </button>
        </div>
      </header>

      <div className="perf-range card card-pad-sm">
        <label>
          <span className="vm-label">Time</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label="Time">
            <option value="all">All time</option>
            {cycles.length > 0 && <option value="months">By month (Month 1, 2…)</option>}
            <option value="last">The last…</option>
            <option value="custom">Between two dates</option>
          </select>
        </label>
        {mode === "months" && cycles.length > 0 && (
          <>
            <label>
              <span className="vm-label">From</span>
              <select value={fromMonth || cycles[cycles.length - 1].id} onChange={(e) => setFromMonth(e.target.value)} aria-label="From month">
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    Month {c.number}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="vm-label">To</span>
              <select value={toMonth || fromMonth || cycles[cycles.length - 1].id} onChange={(e) => setToMonth(e.target.value)} aria-label="To month">
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    Month {c.number}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {mode === "last" && (
          <label>
            <span className="vm-label">How long</span>
            <select value={last} onChange={(e) => setLast(Number(e.target.value))} aria-label="How long">
              <option value={1}>Month</option>
              <option value={3}>3 months</option>
              <option value={6}>6 months</option>
              <option value={12}>12 months (a year)</option>
              <option value={24}>2 years</option>
            </select>
          </label>
        )}
        {mode === "custom" && (
          <>
            <label>
              <span className="vm-label">From</span>
              <input type="date" value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} />
            </label>
            <label>
              <span className="vm-label">To</span>
              <input type="date" value={customTo} min={customFrom || undefined} onChange={(e) => setCustomTo(e.target.value)} />
            </label>
          </>
        )}
        {platforms.length > 0 && (
          <div className="perf-plat">
            <span className="vm-label" id="perf-plat-l">
              Platform
            </span>
            <div className="seg" role="group" aria-labelledby="perf-plat-l">
              <button type="button" className={platform === "all" ? "on" : ""} aria-pressed={platform === "all"} onClick={() => setPlatform("all")}>
                All platforms
              </button>
              {platforms.map((p) => (
                <button key={p.id} type="button" className={platform === p.id ? "on" : ""} aria-pressed={platform === p.id} onClick={() => setPlatform(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="vm-error">
          {error}
        </p>
      )}

      {gathered && (
        <div className={missing ? "perf-note is-warn" : "perf-note is-ok"} role="status">
          <strong>
            {missing === 0
              ? `Everything is in: ${t.videos} video${t.videos === 1 ? "" : "s"} with numbers in this time.`
              : `Gathered ${t.videos} video${t.videos === 1 ? "" : "s"}. ${missing} thing${missing === 1 ? " is" : "s are"} missing, listed below.`}
          </strong>
          {(gathered.platformUpdated ?? 0) > 0 && (
            <span>
              {" "}
              {gathered.platformUpdated} Instagram/TikTok/Facebook link{gathered.platformUpdated === 1 ? "" : "s"} refreshed from their profiles.
            </span>
          )}
          {gathered.platformProblem && <span> {gathered.platformProblem}</span>}
          {gathered.youtubeUpdated > 0 && <span> {gathered.youtubeUpdated} YouTube link{gathered.youtubeUpdated === 1 ? "" : "s"} refreshed just now.</span>}
          {gathered.youtubeWaiting > 0 && (
            <span>
              {" "}
              {gathered.youtubeWaiting} YouTube link{gathered.youtubeWaiting === 1 ? "" : "s"} can be fetched automatically once a YOUTUBE_API_KEY is added in Vercel.
            </span>
          )}
          {gathered.youtubeProblem && <span> {gathered.youtubeProblem}</span>}
        </div>
      )}

      {madeReport && (
        <div className="perf-note is-ok" role="status">
          <strong>The report is ready.</strong>{" "}
          <Link href={`/app/clients/${clientId}/reports/${madeReport.id}`}>Open it to check it, change the wording and send it to the client</Link>
          {madeReport.problem && <span> {madeReport.problem}</span>}
        </div>
      )}

      <div className="perf-tiles">
        <div className="perf-views">
          <StatTile label="Views" value={compact(t.views)} tone="accent" hint={t.videos ? `${compact(Math.round(t.views / t.videos))} per video` : "No numbers yet"} />
        </div>
        <StatTile label="Videos counted" value={String(t.videos)} hint={s.inRange > t.videos ? `${s.inRange - t.videos} more without numbers` : "All with numbers"} tone={s.inRange > t.videos ? "warn" : "neutral"} />
        <StatTile label="Likes" value={compact(t.likes)} tone="danger" />
        <StatTile label="Comments" value={compact(t.comments)} tone="info" />
        <StatTile label="Shares" value={compact(t.shares)} tone="ok" />
        <StatTile label="Saves" value={compact(t.saves)} tone="violet" />
        <StatTile label="Engagement rate" value={percent(t.rate)} hint="Likes, comments, shares and saves per view" />
      </div>

      <section className="card card-pad perf-card perf-followers" aria-labelledby="perf-fol-h">
        <h3 className="vm-sub" id="perf-fol-h">
          Followers
        </h3>
        {followers.total ? (
          <>
            <p className="perf-fol-big">
              <span>
                <strong>{compact(followers.total.start)}</strong>
                <small>{followerDay(followers.rows.map((r) => r.startDay).sort()[0])}</small>
              </span>
              <span className="perf-fol-arrow" aria-hidden>
                →
              </span>
              <span>
                <strong>{compact(followers.total.end)}</strong>
                <small>{followerDay(followers.rows.map((r) => r.endDay).sort().pop()!)}</small>
              </span>
              <Change from={followers.total.start} to={followers.total.end} />
            </p>
            {followers.rows.length > 1 && (
              <ul className="perf-fol-rows">
                {followers.rows.map((r) => (
                  <li key={r.platform} style={{ ["--pc" as string]: PLATFORMS.find((p) => p.id === r.platform)?.rgb }}>
                    <span className="post-platform">{platformName(r.platform)}</span>
                    <span>
                      {compact(r.start)} → <strong>{compact(r.end)}</strong>
                    </span>
                    <Change from={r.start} to={r.end} />
                  </li>
                ))}
              </ul>
            )}
            {followers.rows.some((r) => r.lateStart) && (
              <p className="vm-hint">
                Counting started after the beginning of this time, so the change is from the first count:{" "}
                {followers.rows
                  .filter((r) => r.lateStart)
                  .map((r) => `${platformName(r.platform)} from ${followerDay(r.startDay)}`)
                  .join(", ")}
                .
              </p>
            )}
          </>
        ) : (
          <p className="vm-hint">
            No follower counts {range.from ? "in this time" : ""} yet. They&rsquo;re read once a profile link is added on the Content Hub tab: press Refresh now there, or choose an automatic refresh.
          </p>
        )}
      </section>

      {webOn && (
        <div className="card card-pad perf-card" aria-busy={webLoading}>
          {web && hasWebPerf(web) ? (
            <WebPerfPanel web={web} videos={{ videos: t.videos, views: t.views }} />
          ) : (
            <p className="vm-hint" data-testid="web-perf-empty">
              {webLoading ? "Loading their website and leads…" : "Nothing from their website or CRM in this time yet. It shows here once visitors, leads or Google numbers come in (client → Website)."}
            </p>
          )}
        </div>
      )}

      <section className="card card-pad perf-card" aria-labelledby="perf-growth-h">
        <div className="perf-growth-head">
          <h3 className="vm-sub" id="perf-growth-h">
            Growth over time
          </h3>
          <div className="perf-growth-controls">
            <label className="perf-growth-win">
              <span className="sr-only">Time shown on the chart</span>
              <select value={chartWin} onChange={(e) => setChartWin(e.target.value as ChartWindow)} aria-label="Time shown on the chart">
                {CHART_WINDOWS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id === "page" ? `Same as the page (${range.label})` : w.label}
                  </option>
                ))}
              </select>
            </label>
            {chartWin === "custom" && (
              <span className="perf-growth-dates">
                <input type="date" aria-label="Chart from" value={chartFrom} max={chartTo || todayKey()} onChange={(e) => setChartFrom(e.target.value)} />
                <span aria-hidden>to</span>
                <input type="date" aria-label="Chart to" value={chartTo} min={chartFrom || undefined} max={todayKey()} onChange={(e) => setChartTo(e.target.value)} />
              </span>
            )}
            <div className="seg" role="group" aria-label="Show by">
              {(["day", "month"] as Unit[]).map((u) => (
                <button key={u} type="button" className={unit === u ? "on" : ""} aria-pressed={unit === u} onClick={() => setUnitPick(u)}>
                  {u === "day" ? "Days" : "Months"}
                </button>
              ))}
            </div>
            {metric !== "followers" && (
              <div className="seg" role="group" aria-label="Count">
                <button type="button" className={running ? "on" : ""} aria-pressed={running} onClick={() => setRunning(true)}>
                  Running total
                </button>
                <button type="button" className={!running ? "on" : ""} aria-pressed={!running} onClick={() => setRunning(false)}>
                  Each {unit}
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="perf-mtabs" role="tablist" aria-label="What to show">
          {GROWTH_METRICS.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={metric === m.id} className={metric === m.id ? "on" : ""} onClick={() => setMetric(m.id)}>
              <span>{m.label}</span>
              <strong>{m.id === "followers" ? (chartFollowers.total ? compact(chartFollowers.total.end) : "–") : compact(chartS.totals[m.id])}</strong>
            </button>
          ))}
        </div>
        {lines && !lines.empty ? (
          <LineChart
            keys={lines.keys}
            unit={lines.unit}
            series={lines.series}
            format={compact}
            label={GROWTH_METRICS.find((m) => m.id === metric)!.label}
            zeroBased={metric !== "followers"}
          />
        ) : (
          <p className="vm-hint perf-growth-empty">
            {metric === "followers" ? "No follower counts in this time yet." : `No ${metric} in this time yet.`}
          </p>
        )}
        <p className="vm-hint">
          {metric === "followers"
            ? "The follower count at the end of each " + unit + ", from the latest reading in it."
            : `Each video's latest ${metric}, counted on the ${unit} it went out${running ? ", adding up from the start of the time chosen" : ""}.`}
        </p>
      </section>

      {missing > 0 && (
        <section className="card card-pad perf-missing">
          <h3 className="vm-sub">Missing ({missing})</h3>
          {s.missingLinks.length > 0 && (
            <>
              <p className="vm-hint">Posted, but no link has been added, so there is nothing to count:</p>
              <ul className="perf-list">
                {s.missingLinks.map((v) => (
                  <li key={v.id}>
                    <span>
                      <strong>{v.name}</strong>
                      {v.title ? ` · ${v.title}` : ""}
                    </span>
                    <button type="button" className="btn" onClick={() => onOpenVideo(v.id)}>
                      Add its link
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {s.missingNumbers.length > 0 && (
            <>
              <p className="vm-hint">
                Linked, but no numbers yet.{" "}
                Instagram and TikTok fill in a few minutes after you press Refresh now above, or at the client&rsquo;s next automatic refresh. For other platforms, type the numbers in.
              </p>
              <div className="perf-posts">
                {s.missingNumbers.map((m) => (
                  <PostRow key={m.post.id} post={m.post} editable setup={setup} heading={`${m.name}${m.title ? ` · ${m.title}` : ""}`} onChanged={load} />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {t.videos === 0 ? (
        <p className="card card-pad vm-hint">
          No numbers in this time yet. Tick a video as posted on the Videos tab, add where it was posted, and its numbers show up here.
        </p>
      ) : (
        <>
          <section className="card card-pad perf-card">
            <h3 className="vm-sub">By content pillar</h3>
            <p className="vm-hint">Average views per video, with the number of videos in brackets. Fewer than three is too few to judge.</p>
            <BarChart data={bars(s.byPillar, (g) => g.name)} formatValue={compact} />
            {table(s.byPillar, "Pillar", (g) => g.name)}
          </section>

          <section className="card card-pad perf-card">
            <h3 className="vm-sub">By platform</h3>
            <div className="perf-platforms">
              {s.byPlatform.map((g) => (
                <div key={g.name} className="perf-platform" style={{ ["--pc" as string]: PLATFORMS.find((p) => p.id === g.name)?.rgb }}>
                  <span className="post-platform">{platformLabel(g.name)}</span>
                  {viewsUnknown(g) ? (
                    <>
                      <strong>{compact(g.likes)}</strong>
                      <span className="vm-hint">
                        likes from {g.videos} post{g.videos === 1 ? "" : "s"} · {platformLabel(g.name)} didn’t share view counts
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>{compact(g.views)}</strong>
                      <span className="vm-hint">
                        views from {g.videos} post{g.videos === 1 ? "" : "s"}
                        {(g.viewPosts ?? g.videos) < g.videos ? ` (${g.viewPosts} with views)` : ""} · {percent(g.rate)} engagement
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
            {table(s.byPlatform, "Platform", (g) => platformLabel(g.name))}
          </section>

          {s.byType.length > 0 && (
            <section className="card card-pad perf-card">
              <h3 className="vm-sub">By type of video</h3>
              {table(s.byType, "Type", (g) => g.name)}
            </section>
          )}

          <section className="card card-pad perf-card">
            <h3 className="vm-sub">Every video, most watched first</h3>
            <div className="perf-scroll">
              <table className="perf-table">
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
                      <th scope="row">
                        {v.link !== undefined && v.id.startsWith("sp:") ? (
                          v.link ? (
                            <a className="vm-link" href={v.link} target="_blank" rel="noopener noreferrer">
                              {v.name} ↗
                            </a>
                          ) : (
                            <span>{v.name}</span>
                          )
                        ) : (
                          <button type="button" className="vm-link" onClick={() => onOpenVideo(v.id)}>
                            {v.name}
                          </button>
                        )}
                        {v.title && <span className="perf-title">{v.title}</span>}
                      </th>
                      <td>{v.pillar ?? "–"}</td>
                      <td className="is-main">{compact(v.views)}</td>
                      <td>{compact(v.likes)}</td>
                      <td>{compact(v.comments)}</td>
                      <td>{compact(v.shares)}</td>
                      <td>{compact(v.saves)}</td>
                      <td>{percent(v.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {reports.length > 0 && (
        <section className="card card-pad perf-card">
          <h3 className="vm-sub">Reports</h3>
          <ul className="perf-list">
            {reports.map((r) => (
              <li key={r.id}>
                <span>
                  <Link href={`/app/clients/${clientId}/reports/${r.id}`}>{r.title}</Link>
                  <span className="vm-hint"> · made {new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                </span>
                <button
                  type="button"
                  className="vm-link"
                  onClick={async () => {
                    const res = await deleteReportAction(r.id);
                    if (res.error) return setError(res.error);
                    load();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
