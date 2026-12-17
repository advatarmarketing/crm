import { sourceLabel, type LeadStatus } from "@/lib/leads";
import type { DimRow, Totals } from "@/lib/site-stats";

/**
 * Performance → "Website & leads" (Phase 4): the client's website, CRM
 * and Google numbers for the same time as the videos above, and the
 * chain from a video to a sale. Pure: the figures are worked out here
 * from rows the server loads, so they can be tested on their own and
 * saved into a report exactly as shown.
 *
 * Only totals and names of pages, sources and searches: never a lead's
 * name or contact details, because a report is sent to the client.
 */

export interface WebPerfWebsite {
  /** The sites counted, by address. */
  sites: string[];
  visitors: number;
  visits: number;
  pageviews: number;
  /** Average time on site per visit, in milliseconds. */
  timePerVisit: number | null;
  /** Visits that left after one page, 0–1. */
  bounceRate: number | null;
  goals: number;
  /** Goals reached per visit, 0–1. */
  conversionRate: number | null;
  prev: { visitors: number; visits: number; goals: number } | null;
  sources: { key: string; visits: number }[];
  /** Visits from social media (unpaid and paid), and which platforms sent them. */
  social: { visits: number; paid: number; platforms: { key: string; visits: number }[] };
  pages: { key: string; views: number }[];
  goalList: { key: string; times: number }[];
  forms: { key: string; started: number; sent: number }[];
}

export interface WebPerfCrm {
  leads: number;
  leadsPrev: number | null;
  bySource: { label: string; count: number }[];
  /** Leads from this time that reached booked (or won). */
  booked: number;
  /** Won in this time (by the day it was won). */
  won: number;
  sales: number;
  currency: string;
  fromAdvatar: number;
  fromAdvatarSales: number;
  /** Leads that came from social media (paid or not). */
  fromSocial: number;
  /** Won ÷ leads in this time, 0–1. */
  conversion: number | null;
}

export interface WebPerfGoogle {
  clicks: number;
  impressions: number;
  /** Average position in Google, weighted by impressions (lower is better). */
  position: number | null;
  ctr: number | null;
  prev: { clicks: number; impressions: number; position: number | null } | null;
  /** The latest SEO score out of 100, and when it was checked. */
  seoScore: number | null;
  seoScoreAt: string | null;
  queries: { key: string; clicks: number }[];
  /** Google's numbers run a few days behind. */
  lastDay: string | null;
}

export interface WebPerf {
  from: string;
  to: string;
  prevFrom: string | null;
  prevTo: string | null;
  website: WebPerfWebsite | null;
  crm: WebPerfCrm | null;
  google: WebPerfGoogle | null;
  /** Business numbers an app sends each day (0085). Missing on reports saved before Phase 5. */
  numbers?: WebPerfNumber[] | null;
}

/** One business number over the period, e.g. students enrolled or fees collected. */
export interface WebPerfNumber {
  key: string;
  label: string;
  unit: "count" | "money" | "hours" | "percent";
  currency: string | null;
  /** How it's worked out: added up over the days, the latest day's value, or the average. */
  how: "total" | "latest" | "average";
  value: number;
  prev: number | null;
  lastDay: string;
}

export interface MetricRow {
  day: string;
  key: string;
  label: string | null;
  value: number;
  unit: string;
  currency: string | null;
}

/** A number that is a level, not a day's amount (e.g. active_students): show the latest day's value. */
export const isLevel = (key: string) => /^(active|total|current|open)_|_(now|level|count_now)$/.test(key);

const titleOf = (key: string) => key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The business numbers for a period: totals added up, levels from the latest day, percents averaged. Pure. */
export function numbersPart(rows: MetricRow[], p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }): WebPerfNumber[] | null {
  const byKey = new Map<string, MetricRow[]>();
  for (const r of rows) {
    const list = byKey.get(r.key) ?? [];
    list.push(r);
    byKey.set(r.key, list);
  }
  const out: WebPerfNumber[] = [];
  for (const [key, list] of byKey) {
    const now = list.filter((r) => r.day >= p.from && r.day <= p.to);
    if (!now.length) continue;
    const before = p.prevFrom && p.prevTo ? list.filter((r) => r.day >= p.prevFrom! && r.day <= p.prevTo!) : [];
    const latest = [...now].sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    const unit = (["count", "money", "hours", "percent"].includes(latest.unit) ? latest.unit : "count") as WebPerfNumber["unit"];
    const how: WebPerfNumber["how"] = unit === "percent" ? "average" : isLevel(key) ? "latest" : "total";
    const work = (xs: MetricRow[]) => {
      if (!xs.length) return null;
      if (how === "total") return Math.round(xs.reduce((a, r) => a + Number(r.value), 0) * 100) / 100;
      if (how === "average") return Math.round((xs.reduce((a, r) => a + Number(r.value), 0) / xs.length) * 10) / 10;
      return Number([...xs].sort((a, b) => (a.day < b.day ? 1 : -1))[0].value);
    };
    const label = [...now].reverse().find((r) => r.label)?.label ?? list.find((r) => r.label)?.label ?? titleOf(key);
    out.push({ key, label, unit, currency: latest.currency, how, value: work(now) ?? 0, prev: work(before), lastDay: latest.day });
  }
  if (!out.length) return null;
  // Money first, then the rest, each in the order they were first sent.
  return out.sort((a, b) => Number(b.unit === "money") - Number(a.unit === "money")).slice(0, 40);
}

export interface ChainStep {
  id: "videos" | "views" | "social" | "leads" | "won";
  label: string;
  value: number | null;
  note: string | null;
}

/* ---------------- Dates ---------------- */

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The days used, and the same number of days just before (none for "all time"). */
export function webPeriod(from: string | null, to: string | null, today: string, earliest: string | null): { from: string; to: string; prevFrom: string | null; prevTo: string | null } {
  const end = to && to < today ? to : today;
  const start = from ?? earliest ?? addDays(end, -27);
  const s = start > end ? end : start;
  if (!from) return { from: s, to: end, prevFrom: null, prevTo: null };
  const n = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86_400_000) + 1;
  const prevTo = addDays(s, -1);
  return { from: s, to: end, prevFrom: addDays(prevTo, -(n - 1)), prevTo };
}

/* ---------------- Website ---------------- */

const SOCIAL_HOSTS: [RegExp, string][] = [
  [/(^|\.)(instagram\.com|ig\.me)$|^com\.instagram\.android$/, "Instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\.katana$/, "Facebook"],
  [/(^|\.)tiktok\.com$|^com\.zhiliaoapp\.musically$/, "TikTok"],
  [/(^|\.)threads\.net$/, "Threads"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "X"],
  [/(^|\.)pinterest\.[a-z.]+$/, "Pinterest"],
  [/(^|\.)snapchat\.com$/, "Snapchat"],
];

/** Which social platform a referring site is, if any ("l.instagram.com" → Instagram). */
export function socialPlatform(host: string): string | null {
  const h = host.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  for (const [re, name] of SOCIAL_HOSTS) if (re.test(h)) return name;
  if (/^(instagram|facebook|meta|fb|ig)$/i.test(h)) return h.toLowerCase() === "fb" ? "Facebook" : h.toLowerCase() === "ig" ? "Instagram" : h[0].toUpperCase() + h.slice(1).toLowerCase();
  if (/^tiktok$/i.test(h)) return "TikTok";
  return null;
}

export function websitePart(input: {
  sites: string[];
  totals: Totals;
  prev: Totals | null;
  sources: DimRow[];
  refs: DimRow[];
  /** In-app browsers ("Instagram app") count too: those visits often have no referring site. */
  browsers: DimRow[];
  pages: DimRow[];
  goals: DimRow[];
  forms: DimRow[];
}): WebPerfWebsite {
  const t = input.totals;
  const socialRows = input.sources.filter((s) => s.key === "Social" || s.key === "Paid social");
  const platforms = new Map<string, number>();
  for (const r of input.refs) {
    const p = socialPlatform(r.key);
    if (p) platforms.set(p, (platforms.get(p) ?? 0) + r.sessions);
  }
  // A visit from the Instagram app may carry no referring site at all, so
  // take whichever count is higher (the two overlap, so never add them).
  for (const b of input.browsers) {
    const m = /^(Instagram|Facebook|TikTok) app$/.exec(b.key);
    if (m && b.sessions > (platforms.get(m[1]) ?? 0)) platforms.set(m[1], b.sessions);
  }
  const top = <T,>(xs: T[], n: number) => xs.slice(0, n);
  return {
    sites: input.sites,
    visitors: t.visitors,
    visits: t.sessions,
    pageviews: t.pageviews,
    timePerVisit: t.engagedPerVisit,
    bounceRate: t.bounceRate,
    goals: t.conversions,
    conversionRate: t.conversionRate,
    prev: input.prev ? { visitors: input.prev.visitors, visits: input.prev.sessions, goals: input.prev.conversions } : null,
    sources: top(input.sources.filter((s) => s.sessions > 0), 8).map((s) => ({ key: s.key, visits: s.sessions })),
    social: {
      visits: socialRows.reduce((a, r) => a + r.sessions, 0),
      paid: socialRows.filter((r) => r.key === "Paid social").reduce((a, r) => a + r.sessions, 0),
      platforms: [...platforms.entries()].map(([key, visits]) => ({ key, visits })).sort((a, b) => b.visits - a.visits || a.key.localeCompare(b.key)),
    },
    pages: top(input.pages, 5).map((p) => ({ key: p.key, views: p.pageviews })),
    goalList: top(input.goals, 5).map((g) => ({ key: g.key, times: g.events })),
    forms: top(input.forms, 5).map((f) => ({ key: f.key, started: f.extra, sent: f.events })),
  };
}

/* ---------------- CRM ---------------- */

export interface PerfLead {
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  status: LeadStatus;
  value: number | null;
  currency: string | null;
  from_advatar: boolean;
  won_at: string | null;
  lead_at: string;
}

const SOCIAL_LABELS = new Set(["Meta", "Meta ads", "TikTok", "TikTok ads"]);
/** Did this lead come from social media? Meta or TikTok, or a social link. */
export function leadFromSocial(l: Pick<PerfLead, "source" | "utm_source" | "utm_medium">): boolean {
  if (SOCIAL_LABELS.has(sourceLabel(l))) return true;
  if (/^(social|paid[_-]?social|social[_-]?paid|paidsocial)$/i.test((l.utm_medium ?? "").trim())) return true;
  return !!socialPlatform(l.utm_source ?? "") || !!socialPlatform(l.source ?? "");
}

const REACHED: Record<LeadStatus, number> = { new: 0, contacted: 1, booked: 2, won: 3, lost: -1 };

/** London day of a moment, so a lead at 11pm on the 31st counts on the 31st. */
export function ukDayOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function crmPart(leads: PerfLead[], p: { from: string; to: string; prevFrom: string | null; prevTo: string | null }): WebPerfCrm {
  const inRange = (iso: string | null, a: string, b: string) => {
    if (!iso) return false;
    const d = ukDayOf(iso);
    return d >= a && d <= b;
  };
  const now = leads.filter((l) => inRange(l.lead_at, p.from, p.to));
  const won = leads.filter((l) => l.status === "won" && inRange(l.won_at ?? l.lead_at, p.from, p.to));
  const sum = (xs: PerfLead[]) => Math.round(xs.reduce((a, l) => a + (Number(l.value) || 0), 0) * 100) / 100;
  const counts = new Map<string, number>();
  for (const l of now) counts.set(sourceLabel(l), (counts.get(sourceLabel(l)) ?? 0) + 1);
  const cur = new Map<string, number>();
  for (const l of [...now, ...won]) if (l.currency) cur.set(l.currency.toUpperCase(), (cur.get(l.currency.toUpperCase()) ?? 0) + 1);
  const currency = [...cur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "GBP";
  return {
    leads: now.length,
    leadsPrev: p.prevFrom && p.prevTo ? leads.filter((l) => inRange(l.lead_at, p.prevFrom!, p.prevTo!)).length : null,
    bySource: [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 8),
    booked: now.filter((l) => REACHED[l.status] >= 2).length,
    won: won.length,
    sales: sum(won),
    currency,
    fromAdvatar: now.filter((l) => l.from_advatar).length,
    fromAdvatarSales: sum(won.filter((l) => l.from_advatar)),
    fromSocial: now.filter(leadFromSocial).length,
    conversion: now.length ? won.length / now.length : null,
  };
}

/* ---------------- The chain ---------------- */

/** Videos posted → views → visits from social → leads → won. */
export function chain(videos: { videos: number; views: number }, web: WebPerf | null | undefined): ChainStep[] {
  const w = web?.website ?? null;
  const c = web?.crm ?? null;
  return [
    { id: "videos", label: "Videos posted", value: videos.videos, note: null },
    { id: "views", label: "Views", value: videos.views, note: null },
    { id: "social", label: "Visits from social", value: w ? w.social.visits : null, note: w ? (w.social.platforms[0] ? `Most from ${w.social.platforms[0].key}` : null) : "No website tracker" },
    { id: "leads", label: "Leads", value: c ? c.leads : null, note: c ? (c.fromSocial ? `${c.fromSocial} from social` : null) : "No leads sent in" },
    { id: "won", label: "Won", value: c ? c.won : null, note: c && c.sales ? money(c.sales, c.currency) : null },
  ];
}

export function money(n: number, currency = "GBP"): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString("en-GB")}`;
  }
}

/** Has anything to show at all. */
export function hasWebPerf(w: WebPerf | null | undefined): w is WebPerf {
  return !!w && !!(w.website || w.crm || w.google || w.numbers?.length);
}

/** The figures for the written analysis (no names of people). */
export function webForAnalysis(w: WebPerf): Record<string, unknown> {
  return {
    period: { from: w.from, to: w.to, compared_with: w.prevFrom ? { from: w.prevFrom, to: w.prevTo } : null },
    website: w.website && {
      visitors: w.website.visitors,
      visits: w.website.visits,
      page_views: w.website.pageviews,
      goals_reached: w.website.goals,
      goal_rate: w.website.conversionRate === null ? null : `${Math.round(w.website.conversionRate * 1000) / 10}%`,
      before: w.website.prev,
      where_visits_came_from: w.website.sources,
      visits_from_social: w.website.social,
      top_pages: w.website.pages,
      goals: w.website.goalList,
      forms: w.website.forms,
    },
    leads: w.crm && {
      leads: w.crm.leads,
      leads_before: w.crm.leadsPrev,
      by_source: w.crm.bySource,
      booked: w.crm.booked,
      won: w.crm.won,
      sales: w.crm.sales ? money(w.crm.sales, w.crm.currency) : null,
      from_advatar: w.crm.fromAdvatar,
      sales_from_advatar: w.crm.fromAdvatarSales ? money(w.crm.fromAdvatarSales, w.crm.currency) : null,
      from_social: w.crm.fromSocial,
    },
    business_numbers: w.numbers?.length
      ? w.numbers.map((n) => ({
          name: n.label,
          value: n.unit === "money" ? money(n.value, n.currency ?? "GBP") : n.unit === "percent" ? `${n.value}%` : n.unit === "hours" ? `${n.value} hours` : n.value,
          before: n.prev,
          worked_out_as: n.how === "total" ? "added up over the days" : n.how === "latest" ? "the latest day's figure" : "the average of the days",
        }))
      : null,
    google: w.google && {
      clicks: w.google.clicks,
      impressions: w.google.impressions,
      average_position: w.google.position === null ? null : Math.round(w.google.position * 10) / 10,
      before: w.google.prev,
      seo_score_out_of_100: w.google.seoScore,
      top_searches: w.google.queries,
    },
  };
}
