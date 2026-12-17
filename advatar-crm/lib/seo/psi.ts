import "server-only";

/**
 * Google PageSpeed Insights (free). PAGESPEED_API_KEY in Vercel; the key
 * never leaves the server. PAGESPEED_API_BASE points it elsewhere for
 * tests.
 */

export const PSI_CATEGORIES = ["performance", "seo", "accessibility", "best-practices"] as const;
export type PsiCategory = (typeof PSI_CATEGORIES)[number];

export interface PsiField {
  /** Real visitors' numbers (Chrome users, last 28 days); null when the site has too little traffic. */
  lcp: number | null;
  inp: number | null;
  cls: number | null;
  overall: string | null;
}

export interface PsiRun {
  strategy: "mobile" | "desktop";
  ok: boolean;
  error: string | null;
  /** 0–100 for each category. */
  scores: Partial<Record<PsiCategory, number>>;
  field: PsiField | null;
  /** The lab test's own numbers. */
  lab: { lcp: number | null; cls: number | null; tbt: number | null; bytes: number | null };
}

export interface PsiResult {
  url: string;
  at: string;
  mobile: PsiRun;
  desktop: PsiRun;
}

export const psiReady = () => !!process.env.PAGESPEED_API_KEY?.trim();
const base = () => (process.env.PAGESPEED_API_BASE?.trim() || "https://www.googleapis.com/pagespeedonline/v5").replace(/\/$/, "");

type Lh = {
  lighthouseResult?: { categories?: Record<string, { score?: number | null }>; audits?: Record<string, { numericValue?: number }> };
  loadingExperience?: { overall_category?: string; metrics?: Record<string, { percentile?: number }> };
  error?: { message?: string };
};

async function one(url: string, strategy: "mobile" | "desktop"): Promise<PsiRun> {
  const empty: PsiRun = { strategy, ok: false, error: null, scores: {}, field: null, lab: { lcp: null, cls: null, tbt: null, bytes: null } };
  const q = new URLSearchParams({ url, strategy, key: process.env.PAGESPEED_API_KEY?.trim() ?? "" });
  for (const c of PSI_CATEGORIES) q.append("category", c);
  let res: Response | null = null;
  try {
    res = await fetch(`${base()}/runPagespeed?${q}`, { cache: "no-store", signal: AbortSignal.timeout(90_000) });
  } catch {
    return { ...empty, error: "PageSpeed didn't answer in time." };
  }
  const j = (await res.json().catch(() => ({}))) as Lh;
  if (!res.ok) {
    const bad = res.status === 400 && /key/i.test(j.error?.message ?? "");
    return { ...empty, error: bad || res.status === 403 ? "Google refused PAGESPEED_API_KEY. Check it in Vercel." : `PageSpeed couldn't test the page (error ${res.status}).` };
  }
  const cats = j.lighthouseResult?.categories ?? {};
  const scores: PsiRun["scores"] = {};
  for (const c of PSI_CATEGORIES) {
    const s = cats[c]?.score;
    if (typeof s === "number") scores[c] = Math.round(s * 100);
  }
  const m = j.loadingExperience?.metrics ?? {};
  const pct = (k: string) => (typeof m[k]?.percentile === "number" ? (m[k]!.percentile as number) : null);
  const lcp = pct("LARGEST_CONTENTFUL_PAINT_MS");
  const inp = pct("INTERACTION_TO_NEXT_PAINT");
  const clsRaw = pct("CUMULATIVE_LAYOUT_SHIFT_SCORE");
  const field = lcp === null && inp === null && clsRaw === null ? null : { lcp, inp, cls: clsRaw === null ? null : clsRaw / 100, overall: j.loadingExperience?.overall_category ?? null };
  const a = j.lighthouseResult?.audits ?? {};
  const num = (k: string) => (typeof a[k]?.numericValue === "number" ? (a[k]!.numericValue as number) : null);
  return { strategy, ok: true, error: null, scores, field, lab: { lcp: num("largest-contentful-paint"), cls: num("cumulative-layout-shift"), tbt: num("total-blocking-time"), bytes: num("total-byte-weight") } };
}

/** Tests the page on a phone and a computer, at the same time. */
export async function pageSpeed(url: string): Promise<PsiResult | null> {
  if (!psiReady()) return null;
  const [mobile, desktop] = await Promise.all([one(url, "mobile"), one(url, "desktop")]);
  return { url, at: new Date().toISOString(), mobile, desktop };
}
