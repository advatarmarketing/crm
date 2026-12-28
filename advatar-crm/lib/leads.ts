import { z } from "zod";

/**
 * Leads sent in by client sites and CRMs (0077): what a site may send,
 * and the figures shown on the client's Leads tab. Pure: usable anywhere.
 */

export const LEAD_STATUSES = ["new", "contacted", "booked", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABEL: Record<LeadStatus, string> = { new: "New", contacted: "Contacted", booked: "Booked", won: "Won", lost: "Lost" };

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const LeadIn = z.object({
  external_id: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1).max(200)),
  name: text(200),
  email: text(320),
  phone: text(50),
  source: text(100),
  utm_source: text(200),
  utm_medium: text(200),
  utm_campaign: text(200),
  page: text(500),
  message: text(5000),
  created_at: z.string().datetime({ offset: true }).optional().nullable(),
  from_advatar: z.boolean().optional().nullable(),
  status: z.enum(LEAD_STATUSES).optional().nullable(),
  value: z.number().nonnegative().max(1e9).optional().nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).optional().nullable(),
  // The client CRM's own stage name, e.g. "Viewing booked" (0079).
  stage: text(100),
  // A few business fields of the CRM's own, e.g. { ring_size: "M", budget: 2500 } (0079).
  extra: z
    .record(z.string().min(1).max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
    .refine((o) => Object.keys(o).length <= 30, "has more than 30 fields")
    .refine((o) => JSON.stringify(o).length <= 4000, "is over 4KB")
    .optional()
    .nullable(),
});
export type LeadInput = z.infer<typeof LeadIn>;

export const EventIn = z.object({
  type: z.enum(["status", "sale"]),
  status: z.enum(LEAD_STATUSES).optional().nullable(),
  // The CRM's own stage name; a status event may send just this (0079).
  stage: text(100),
  value: z.number().nonnegative().max(1e9).optional().nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).optional().nullable(),
});
export type EventInput = z.infer<typeof EventIn>;

/** Up to 100 leads in one go (e.g. the nightly catch-up). */
export const BatchIn = z.object({ leads: z.array(z.unknown()).min(1).max(100) });

/** Opening a lead in the client's own CRM: the site's lead link with {external_id} filled in. */
export function leadUrl(template: string | null | undefined, externalId: string): string | null {
  if (!template || !/^https?:\/\//i.test(template)) return null;
  const enc = encodeURIComponent(externalId);
  return template.includes("{external_id}") ? template.split("{external_id}").join(enc) : `${template.replace(/\/+$/, "")}/${enc}`;
}

/**
 * Was this lead brought in by Advatar? Said outright by the site, or read
 * from the link it came from: paid ads (utm_medium paid/cpc/ads…) or a
 * link Advatar tagged (utm_source or utm_campaign containing "advatar").
 */
export function fromAdvatar(l: Pick<LeadInput, "from_advatar" | "utm_source" | "utm_medium" | "utm_campaign" | "source">): boolean {
  if (typeof l.from_advatar === "boolean") return l.from_advatar;
  const has = (v: string | null | undefined, re: RegExp) => !!v && re.test(v);
  if (has(l.utm_source, /advatar/i) || has(l.utm_campaign, /advatar/i)) return true;
  if (has(l.utm_medium, /^(paid|cpc|ppc|ads?|paid[_-]?social|paidsocial|social[_-]?paid)$/i)) return true;
  if (has(l.source, /\b(meta|facebook|instagram|tiktok|google)\s+ads?\b/i)) return true;
  return false;
}

/** A plain label for where a lead came from: the platform when the link says, otherwise what the site said. */
export function sourceLabel(l: { source: string | null; utm_source: string | null; utm_medium?: string | null }): string {
  const paid = /^(paid|cpc|ppc|ads?|paid[_-]?social|paidsocial|social[_-]?paid)$/i.test((l.utm_medium ?? "").trim()) || /\bads?\b|paid/i.test(l.source ?? "");
  const from = `${l.utm_source ?? ""} ${l.source ?? ""}`.toLowerCase();
  if (/(^|\W)(fb|facebook|instagram|ig|meta)(\W|$)/.test(from)) return paid ? "Meta ads" : "Meta";
  if (/tiktok/.test(from)) return paid ? "TikTok ads" : "TikTok";
  if (/google/.test(from)) return paid ? "Google ads" : "Google";
  const s = (l.source || l.utm_source || "").trim();
  return s ? s.slice(0, 40) : "Website";
}

export interface LeadRow {
  id: string;
  external_id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  utm_source: string | null;
  utm_medium?: string | null;
  status: LeadStatus;
  value: number | null;
  currency: string;
  from_advatar: boolean;
  won_at: string | null;
  lead_at: string;
  message: string | null;
  stage?: string | null;
  site_id?: string | null;
  extra?: Record<string, unknown> | null;
  /** 0096: a test we sent, or someone who was already their customer. */
  is_test?: boolean;
  existing_customer?: boolean;
}

export interface LeadStats {
  thisMonth: number;
  lastMonth: number;
  bySource: { label: string; count: number }[];
  wonThisMonth: number;
  salesThisMonth: number;
  conversion: number | null;
  advatarSalesThisMonth: number;
  commissionThisMonth: number | null;
  allTime: number;
  /** How many leads got at least this far (lost leads count only as "new"). */
  funnel: { status: LeadStatus; label: string; count: number }[];
  lost: number;
  advatarThisMonth: number;
  otherThisMonth: number;
  otherSalesThisMonth: number;
  salesAllTime: number;
}

const FUNNEL: LeadStatus[] = ["new", "contacted", "booked", "won"];

function monthStart(d: Date, back = 0) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1));
}

/** The Leads tab's figures. `salePct` is the commission % (null when there's no deal). */
export function leadStats(all: LeadRow[], salePct: number | null, now = new Date()): LeadStats {
  const leads = all.filter((l) => !l.is_test);
  const m0 = monthStart(now).getTime();
  const m1 = monthStart(now, 1).getTime();
  const inMonth = (iso: string | null) => !!iso && new Date(iso).getTime() >= m0;
  const lastMonth = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= m1 && t < m0;
  };
  const month = leads.filter((l) => inMonth(l.lead_at));
  const counts = new Map<string, number>();
  for (const l of month) counts.set(sourceLabel(l), (counts.get(sourceLabel(l)) ?? 0) + 1);
  const wonMonth = leads.filter((l) => l.status === "won" && inMonth(l.won_at ?? l.lead_at));
  const sales = wonMonth.reduce((t, l) => t + (Number(l.value) || 0), 0);
  const advatarSales = wonMonth.filter((l) => l.from_advatar && !l.existing_customer).reduce((t, l) => t + (Number(l.value) || 0), 0);
  return {
    thisMonth: month.length,
    lastMonth: leads.filter((l) => lastMonth(l.lead_at)).length,
    bySource: [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    wonThisMonth: wonMonth.length,
    salesThisMonth: Math.round(sales * 100) / 100,
    conversion: leads.length ? Math.round((leads.filter((l) => l.status === "won").length / leads.length) * 100) : null,
    advatarSalesThisMonth: Math.round(advatarSales * 100) / 100,
    commissionThisMonth: salePct === null ? null : Math.round(advatarSales * salePct) / 100,
    allTime: leads.length,
    funnel: FUNNEL.map((st, i) => ({ status: st, label: STATUS_LABEL[st], count: leads.filter((l) => l.status !== "lost" && FUNNEL.indexOf(l.status) >= i).length + (i === 0 ? leads.filter((l) => l.status === "lost").length : 0) })),
    lost: leads.filter((l) => l.status === "lost").length,
    advatarThisMonth: month.filter((l) => l.from_advatar).length,
    otherThisMonth: month.filter((l) => !l.from_advatar).length,
    otherSalesThisMonth: Math.round((sales - advatarSales) * 100) / 100,
    salesAllTime: Math.round(leads.filter((l) => l.status === "won").reduce((t, l) => t + (Number(l.value) || 0), 0) * 100) / 100,
  };
}
