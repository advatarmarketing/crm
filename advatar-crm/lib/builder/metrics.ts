/**
 * Business numbers (0085): daily totals a client's app sends to Advatar
 * with POST /api/ingest/v1/metrics, e.g. trial lessons booked or fees
 * collected. Totals only: never a name, email or anything about a person.
 * Pure, so it can be tested and used by the brief and the prompt pack.
 */

export type MetricUnit = "count" | "money" | "hours" | "percent";
export const METRIC_UNITS: MetricUnit[] = ["count", "money", "hours", "percent"];

export interface MetricIn {
  day: string;
  key: string;
  label: string | null;
  value: number;
  unit: MetricUnit;
  currency: string | null;
}

export const METRICS_LIMITS = { perRequest: 200, keys: 40 };

/** Words that mean a "number" is really about a person. */
const PERSONAL = /(^|_)(name|email|e_mail|phone|mobile|address|postcode|dob|birth|passport|nhs|password|ip)(_|$)/;

export const keyOk = (k: string) => /^[a-z][a-z0-9_]{0,39}$/.test(k) && !PERSONAL.test(k);

/** "Trial lessons booked" → "trial_lessons_booked". */
export function metricKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/%/g, " percent ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/_+$/, "")
    .slice(0, 40)
    .replace(/_+$/, "");
}

function isDay(s: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const t = new Date(`${today}T00:00:00Z`).getTime();
  // Up to 400 days back (a first import), and never after tomorrow (time zones).
  return d.getTime() <= t + 86_400_000 && d.getTime() >= t - 400 * 86_400_000;
}

/**
 * Checks a body like {"day": "2026-12-16", "metrics": [{"key": "students_enrolled", "value": 3}]}
 * (or {"days": [{"day": …, "metrics": […]}, …]} for several days).
 */
export function parseMetrics(body: unknown, today: string): { ok: true; rows: MetricIn[] } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Send JSON like {\"day\": \"2026-12-16\", \"metrics\": [{\"key\": \"students_enrolled\", \"value\": 3}]}." };
  const b = body as { day?: unknown; metrics?: unknown; days?: unknown };
  const groups: { day: unknown; metrics: unknown }[] = Array.isArray(b.days) ? (b.days as { day: unknown; metrics: unknown }[]) : [{ day: b.day, metrics: b.metrics }];
  const rows: MetricIn[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    if (!g || typeof g !== "object") return { ok: false, error: "Each day needs a day and metrics." };
    const day = typeof g.day === "string" ? g.day : "";
    if (!isDay(day, today)) return { ok: false, error: "day must be a date like 2026-12-16, not in the future." };
    if (!Array.isArray(g.metrics) || g.metrics.length === 0) return { ok: false, error: "metrics must be a list with at least one number." };
    for (const raw of g.metrics) {
      if (!raw || typeof raw !== "object") return { ok: false, error: "Each metric needs a key and a value." };
      const m = raw as Record<string, unknown>;
      const allowed = new Set(["key", "label", "value", "unit", "currency"]);
      const extra = Object.keys(m).find((k) => !allowed.has(k));
      if (extra) return { ok: false, error: `Only key, label, value, unit and currency are allowed (not "${extra}"). Send totals, never details about a person.` };
      const key = typeof m.key === "string" ? m.key : "";
      if (!keyOk(key)) return { ok: false, error: `"${key.slice(0, 40)}" isn't a good key: use lower case words joined by _ (e.g. students_enrolled), and nothing about a person.` };
      const value = typeof m.value === "number" ? m.value : NaN;
      if (!Number.isFinite(value) || value < 0 || value >= 1e9) return { ok: false, error: `${key}: value must be a number from 0 up to 999,999,999.` };
      const unit = (m.unit ?? "count") as MetricUnit;
      if (!METRIC_UNITS.includes(unit)) return { ok: false, error: `${key}: unit must be count, money, hours or percent.` };
      if (unit === "percent" && value > 100) return { ok: false, error: `${key}: a percent can't be over 100.` };
      let currency: string | null = null;
      if (unit === "money") {
        currency = typeof m.currency === "string" ? m.currency.toUpperCase() : "GBP";
        if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: `${key}: currency must be three letters, e.g. GBP.` };
      }
      let label: string | null = null;
      if (m.label !== undefined && m.label !== null) {
        if (typeof m.label !== "string") return { ok: false, error: `${key}: label must be text.` };
        label = m.label.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60) || null;
        if (label && /@|\d{6,}/.test(label)) return { ok: false, error: `${key}: the label looks like personal details. Use a plain name like "Students enrolled".` };
      }
      const id = `${day}|${key}`;
      if (seen.has(id)) return { ok: false, error: `${key} is in ${day} twice.` };
      seen.add(id);
      rows.push({ day, key, label, value: Math.round(value * 100) / 100, unit, currency });
    }
  }
  if (rows.length > METRICS_LIMITS.perRequest) return { ok: false, error: `Up to ${METRICS_LIMITS.perRequest} numbers at a time.` };
  if (new Set(rows.map((r) => r.key)).size > METRICS_LIMITS.keys) return { ok: false, error: `Up to ${METRICS_LIMITS.keys} different numbers.` };
  return { ok: true, rows };
}

export interface MetricSpec {
  key: string;
  label: string;
  unit: MetricUnit;
  currency: string | null;
}

/**
 * The numbers written in the brief, e.g.
 * "trial_lessons_booked (count), fees_collected (money, GBP)" or one per line in plain words.
 */
export function parseMetricSpecs(text: string | undefined | null): MetricSpec[] {
  if (!text) return [];
  const out: MetricSpec[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\n,;](?![^(]*\))/)) {
    const m = part.trim().replace(/^[-*•\d.)\s]+/, "").match(/^(.+?)\s*(?:\(([^)]*)\))?\s*$/);
    if (!m || !m[1].trim()) continue;
    const name = m[1].trim();
    const hint = (m[2] ?? "").toLowerCase();
    const key = /^[a-z][a-z0-9_]*$/.test(name) ? name.slice(0, 40) : metricKey(name);
    if (!key || !keyOk(key) || seen.has(key)) continue;
    seen.add(key);
    const unit: MetricUnit = /money|£|\$|€|gbp|usd|eur|fee|revenue|income|paid|collected/.test(hint || name.toLowerCase())
      ? "money"
      : /hour/.test(hint || name.toLowerCase())
        ? "hours"
        : /percent|%|rate/.test(hint || name.toLowerCase())
          ? "percent"
          : "count";
    const cur = hint.match(/\b([a-z]{3})\b(?!.*\b[a-z]{3}\b)/);
    const currency = unit === "money" ? (cur && /^(gbp|usd|eur|cad|aud)$/.test(cur[1]) ? cur[1].toUpperCase() : "GBP") : null;
    const label = /_/.test(name) || /^[a-z0-9_]+$/.test(name) ? name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : name;
    out.push({ key, label: label.slice(0, 60), unit, currency });
    if (out.length >= METRICS_LIMITS.keys) break;
  }
  return out;
}

/** A number as people read it: 1,234 / £1,234 / 12.5 hrs / 87%. */
export function formatMetric(value: number, unit: MetricUnit, currency: string | null): string {
  if (unit === "money") {
    try {
      return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency ?? "GBP", maximumFractionDigits: value % 1 ? 2 : 0 }).format(value);
    } catch {
      return `${currency ?? ""} ${value.toLocaleString("en-GB")}`.trim();
    }
  }
  if (unit === "percent") return `${Math.round(value * 10) / 10}%`;
  if (unit === "hours") return `${Math.round(value * 10) / 10} hrs`;
  return Math.round(value * 100) % 100 ? value.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : Math.round(value).toLocaleString("en-GB");
}
