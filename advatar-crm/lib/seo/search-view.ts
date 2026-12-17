/**
 * Google search numbers for the Search & SEO tab, worked out from the
 * saved daily rows. Pure, so it can be tested on its own.
 */

export const SEARCH_RANGES = ["7d", "28d", "90d", "16m"] as const;
export type SearchRange = (typeof SEARCH_RANGES)[number];
export const SEARCH_RANGE_LABEL: Record<SearchRange, string> = { "7d": "7 days", "28d": "28 days", "90d": "3 months", "16m": "16 months" };
const RANGE_DAYS: Record<SearchRange, number> = { "7d": 7, "28d": 28, "90d": 90, "16m": 486 };

export function parseSearchRange(v: string | null | undefined): SearchRange {
  return (SEARCH_RANGES as readonly string[]).includes(v ?? "") ? (v as SearchRange) : "28d";
}

export const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface DayRow {
  day: string;
  clicks: number;
  impressions: number;
  position: number | null;
}

export interface TopRow {
  key: string;
  clicks: number;
  impressions: number;
  position: number | null;
}

export interface SearchTotals {
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
}

export function totalsOf(rows: DayRow[]): SearchTotals {
  const clicks = rows.reduce((a, r) => a + r.clicks, 0);
  const impressions = rows.reduce((a, r) => a + r.impressions, 0);
  const weighted = rows.reduce((a, r) => a + (r.position ?? 0) * r.impressions, 0);
  return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: impressions ? weighted / impressions : null };
}

/** The period shown and the one before it, ending on the last day Google has numbers for. */
export function periods(range: SearchRange, lastDay: string) {
  const n = RANGE_DAYS[range];
  const to = lastDay;
  const from = addDay(to, -(n - 1));
  return { from, to, prevFrom: addDay(from, -n), prevTo: addDay(from, -1), days: n };
}

/** Every day in the period (missing days as zero), for the chart. For 16 months, weeks. */
export function series(rows: DayRow[], from: string, to: string, weekly = false): { day: string; clicks: number; impressions: number; position: number | null }[] {
  const by = new Map(rows.map((r) => [r.day, r]));
  const out: { day: string; clicks: number; impressions: number; position: number | null }[] = [];
  for (let d = from; d <= to; d = addDay(d, 1)) {
    const r = by.get(d);
    out.push({ day: d, clicks: r?.clicks ?? 0, impressions: r?.impressions ?? 0, position: r?.position ?? null });
  }
  if (!weekly) return out;
  const weeks: typeof out = [];
  for (let i = 0; i < out.length; i += 7) {
    const chunk = out.slice(i, i + 7);
    const t = totalsOf(chunk);
    weeks.push({ day: chunk[0].day, clicks: t.clicks, impressions: t.impressions, position: t.position });
  }
  return weeks;
}

/** Search terms on the edge of page one: average position 8–20 with real searches behind them. */
export function almostThere(rows: TopRow[], minImpressions = 10): TopRow[] {
  return rows
    .filter((r) => r.position !== null && r.position >= 8 && r.position <= 20 && r.impressions >= minImpressions)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 15);
}

export interface Mover {
  key: string;
  clicksNow: number;
  clicksBefore: number;
  imprNow: number;
  imprBefore: number;
  positionNow: number | null;
  positionBefore: number | null;
  change: number;
}

/** The biggest rises and falls in clicks (impressions when clicks are level). */
export function movers(now: TopRow[], before: TopRow[], limit = 6): { rises: Mover[]; falls: Mover[] } {
  const keys = new Set([...now.map((r) => r.key), ...before.map((r) => r.key)]);
  const n = new Map(now.map((r) => [r.key, r]));
  const b = new Map(before.map((r) => [r.key, r]));
  const all: Mover[] = [...keys].map((k) => {
    const x = n.get(k);
    const y = b.get(k);
    const dc = (x?.clicks ?? 0) - (y?.clicks ?? 0);
    const di = (x?.impressions ?? 0) - (y?.impressions ?? 0);
    return {
      key: k,
      clicksNow: x?.clicks ?? 0,
      clicksBefore: y?.clicks ?? 0,
      imprNow: x?.impressions ?? 0,
      imprBefore: y?.impressions ?? 0,
      positionNow: x?.position ?? null,
      positionBefore: y?.position ?? null,
      change: dc * 1000 + di,
    };
  });
  const big = (m: Mover) => Math.abs(m.clicksNow - m.clicksBefore) >= 1 || Math.abs(m.imprNow - m.imprBefore) >= 10;
  return {
    rises: all.filter((m) => m.change > 0 && big(m)).sort((a, c) => c.change - a.change).slice(0, limit),
    falls: all.filter((m) => m.change < 0 && big(m)).sort((a, c) => a.change - c.change).slice(0, limit),
  };
}

const DEVICE: Record<string, string> = { MOBILE: "Phone", DESKTOP: "Computer", TABLET: "Tablet" };
export const deviceName = (k: string) => DEVICE[k.toUpperCase()] ?? k;

/** Search Console's countries are three-letter codes (gbr); show a name. */
const ISO3: Record<string, string> = {
  gbr: "United Kingdom", usa: "United States", irl: "Ireland", fra: "France", deu: "Germany", esp: "Spain", ita: "Italy", nld: "Netherlands", bel: "Belgium", can: "Canada", aus: "Australia", nzl: "New Zealand", ind: "India",
  pak: "Pakistan", are: "United Arab Emirates", sau: "Saudi Arabia", nga: "Nigeria", zaf: "South Africa", pol: "Poland", rou: "Romania", prt: "Portugal", swe: "Sweden", nor: "Norway", dnk: "Denmark", che: "Switzerland",
  aut: "Austria", isr: "Israel", tur: "Turkey", bgd: "Bangladesh", phl: "Philippines", sgp: "Singapore", hkg: "Hong Kong", chn: "China", jpn: "Japan", bra: "Brazil", mex: "Mexico", ken: "Kenya", gha: "Ghana", egy: "Egypt",
};
export const countryName3 = (k: string) => ISO3[k.toLowerCase()] ?? k.toUpperCase();

/** "https://site.com/about?x" → "/about?x" for display. */
export function shortPage(u: string): string {
  try {
    const x = new URL(u);
    return (x.pathname + x.search) || "/";
  } catch {
    return u;
  }
}
