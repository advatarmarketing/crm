/**
 * The Website tab's figures, worked out from site_daily rows (0079).
 * Pure: no database here, so it can be tested on its own.
 */

export interface DailyRow {
  day: string;
  dim: string;
  key: string;
  visitors: number;
  sessions: number;
  pageviews: number;
  bounces: number;
  engaged_ms: number;
  conversions: number;
  events: number;
  extra: number | null;
}

export const RANGES = ["7d", "28d", "90d", "month", "last"] as const;
export type SiteRange = (typeof RANGES)[number];
export const RANGE_LABEL: Record<SiteRange, string> = { "7d": "7 days", "28d": "28 days", "90d": "90 days", month: "This month", last: "Last month" };

export function parseSiteRange(v: string | undefined | null): SiteRange {
  return (RANGES as readonly string[]).includes(v ?? "") ? (v as SiteRange) : "28d";
}

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}
function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The days a range covers (UK dates, `today` given), and the same length just before it. */
export function rangeDays(range: SiteRange, today: string): { from: string; to: string; prevFrom: string; prevTo: string; label: string; prevLabel: string } {
  let from: string;
  let to = today;
  if (range === "month") from = `${today.slice(0, 7)}-01`;
  else if (range === "last") {
    const first = `${today.slice(0, 7)}-01`;
    to = addDays(first, -1);
    from = `${to.slice(0, 7)}-01`;
  } else from = addDays(today, -(Number.parseInt(range, 10) - 1));
  const n = daysBetween(from, to);
  let prevTo = addDays(from, -1);
  let prevFrom = addDays(prevTo, -(n - 1));
  if (range === "month" || range === "last") {
    // Compare a month with the month before (to the same day for "this month").
    prevFrom = `${addDays(from, -1).slice(0, 7)}-01`;
    const prevLen = daysBetween(prevFrom, addDays(from, -1));
    prevTo = addDays(prevFrom, Math.min(n, prevLen) - 1);
  }
  const label = range === "month" ? "this month" : range === "last" ? "last month" : `the last ${Number.parseInt(range, 10)} days`;
  const prevLabel = range === "month" ? "the same days last month" : range === "last" ? "the month before" : `the ${Number.parseInt(range, 10)} days before`;
  return { from, to, prevFrom, prevTo, label, prevLabel };
}

export interface Totals {
  visitors: number;
  sessions: number;
  pageviews: number;
  bounces: number;
  engagedMs: number;
  conversions: number;
  bounceRate: number | null;
  engagedPerVisit: number | null;
  pagesPerVisit: number | null;
  conversionRate: number | null;
}

function totalsOf(rows: DailyRow[]): Totals {
  const t = rows.filter((r) => r.dim === "total");
  const sum = (k: keyof DailyRow) => t.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const sessions = sum("sessions");
  const bounces = sum("bounces");
  const engagedMs = sum("engaged_ms");
  const pageviews = sum("pageviews");
  const conversions = sum("conversions");
  return {
    visitors: sum("visitors"),
    sessions,
    pageviews,
    bounces,
    engagedMs,
    conversions,
    bounceRate: sessions ? bounces / sessions : null,
    engagedPerVisit: sessions ? engagedMs / sessions : null,
    pagesPerVisit: sessions ? pageviews / sessions : null,
    conversionRate: sessions ? conversions / sessions : null,
  };
}

export interface DimRow {
  key: string;
  visitors: number;
  sessions: number;
  pageviews: number;
  bounces: number;
  engagedMs: number;
  conversions: number;
  events: number;
  extra: number;
}

function group(rows: DailyRow[], dim: string): DimRow[] {
  const m = new Map<string, DimRow>();
  for (const r of rows) {
    if (r.dim !== dim) continue;
    const g = m.get(r.key) ?? { key: r.key, visitors: 0, sessions: 0, pageviews: 0, bounces: 0, engagedMs: 0, conversions: 0, events: 0, extra: 0 };
    g.visitors += Number(r.visitors) || 0;
    g.sessions += Number(r.sessions) || 0;
    g.pageviews += Number(r.pageviews) || 0;
    g.bounces += Number(r.bounces) || 0;
    g.engagedMs += Number(r.engaged_ms) || 0;
    g.conversions += Number(r.conversions) || 0;
    g.events += Number(r.events) || 0;
    g.extra += Number(r.extra) || 0;
    m.set(r.key, g);
  }
  return [...m.values()];
}

export type VitalName = "LCP" | "INP" | "CLS";
export interface Vital {
  name: VitalName;
  value: number;
  samples: number;
  rating: "good" | "ok" | "poor";
}
const VITAL_LIMITS: Record<VitalName, [number, number]> = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] };

function vitalsOf(rows: DailyRow[]): Vital[] {
  const out: Vital[] = [];
  for (const name of ["LCP", "INP", "CLS"] as VitalName[]) {
    const v = rows.filter((r) => r.dim === "vital" && r.key === name && r.extra !== null);
    const samples = v.reduce((a, r) => a + (Number(r.events) || 0), 0);
    if (!samples) continue;
    const value = v.reduce((a, r) => a + Number(r.extra) * (Number(r.events) || 0), 0) / samples;
    const [good, poor] = VITAL_LIMITS[name];
    out.push({ name, value, samples, rating: value <= good ? "good" : value <= poor ? "ok" : "poor" });
  }
  return out;
}

export interface SiteStats {
  totals: Totals;
  prev: Totals;
  /** One point per day of the range; `prev` is the matching day of the period before. */
  series: { day: string; visitors: number; pageviews: number; prev: number | null }[];
  pages: DimRow[];
  entries: DimRow[];
  exits: DimRow[];
  sources: DimRow[];
  campaigns: DimRow[];
  refs: DimRow[];
  devices: DimRow[];
  browsers: DimRow[];
  countries: DimRow[];
  goals: DimRow[];
  clicks: DimRow[];
  forms: DimRow[];
  notFound: DimRow[];
  vitals: Vital[];
  hasData: boolean;
}

const by = (k: keyof DimRow) => (a: DimRow, b: DimRow) => (b[k] as number) - (a[k] as number) || a.key.localeCompare(b.key);

export function siteStats(rows: DailyRow[], days: { from: string; to: string; prevFrom: string; prevTo: string }): SiteStats {
  const cur = rows.filter((r) => r.day >= days.from && r.day <= days.to);
  const prev = rows.filter((r) => r.day >= days.prevFrom && r.day <= days.prevTo);
  const n = daysBetween(days.from, days.to);
  const prevN = daysBetween(days.prevFrom, days.prevTo);
  const totalByDay = new Map(cur.filter((r) => r.dim === "total").map((r) => [r.day, r]));
  const prevByDay = new Map(prev.filter((r) => r.dim === "total").map((r) => [r.day, r]));
  const series = Array.from({ length: n }, (_, i) => {
    const day = addDays(days.from, i);
    const t = totalByDay.get(day);
    const pd = addDays(days.prevFrom, i);
    return { day, visitors: t?.visitors ?? 0, pageviews: t?.pageviews ?? 0, prev: i < prevN ? prevByDay.get(pd)?.visitors ?? 0 : null };
  });
  return {
    totals: totalsOf(cur),
    prev: totalsOf(prev),
    series,
    pages: group(cur, "page").sort(by("pageviews")),
    entries: group(cur, "entry").sort(by("sessions")),
    exits: group(cur, "exit").sort(by("sessions")),
    sources: group(cur, "source").sort(by("sessions")),
    campaigns: group(cur, "campaign").sort(by("sessions")),
    refs: group(cur, "ref").sort(by("sessions")),
    devices: group(cur, "device").sort(by("sessions")),
    browsers: group(cur, "browser").sort(by("sessions")),
    countries: group(cur, "country").sort(by("sessions")),
    goals: group(cur, "goal").sort(by("events")),
    clicks: group(cur, "click").sort(by("events")),
    forms: group(cur, "form").sort(by("extra")),
    notFound: group(cur, "notfound").sort(by("events")),
    vitals: vitalsOf(cur),
    hasData: cur.some((r) => r.dim === "total"),
  };
}

/** Change against the period before, as a whole percentage (null when there's nothing to compare). */
export function change(now: number | null, before: number | null): number | null {
  if (now === null || before === null || !before) return null;
  return Math.round(((now - before) / before) * 100);
}

export function duration(ms: number | null): string {
  if (ms === null) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

const COUNTRY = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en-GB"], { type: "region" }) : null;
export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "Unknown";
  try {
    return COUNTRY?.of(code) ?? code;
  } catch {
    return code;
  }
}
