/**
 * Cleaning what the visitor tracker sends (pure, so it can be tested on
 * its own). Nothing personal is kept: email addresses and long numbers
 * are taken out of page addresses and labels, query strings are dropped
 * (apart from the utm_ tags the script reads), and the referrer is cut
 * down to its site name.
 */

/** Today's date in the UK. Visitor codes and daily totals use UK days. */
export function ukDay(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export const SITE_ID = /^site_[0-9a-f]{16}$/;

export const KINDS = ["pageview", "engage", "scroll", "click", "goal", "form_start", "form_submit", "vital", "notfound"] as const;
export type Kind = (typeof KINDS)[number];

export interface Hit {
  kind: Kind;
  path: string;
  ref_host: string | null;
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  device: string;
  browser: string;
  country: string | null;
  label: string | null;
  value: number | null;
}

const EMAIL = /[^\s/@?#&=]+@[^\s/@?#&=]+\.[a-z]{2,}/gi;
const LONG_NUMBER = /\+?\d[\d\s-]{6,}\d/g;

/** Takes anything personal out of a bit of text. */
export function scrub(v: string): string {
  return v.replace(EMAIL, "(email)").replace(LONG_NUMBER, "(number)");
}

/** A page address with nothing personal in it: just the path. */
export function cleanPath(p: unknown): string {
  if (typeof p !== "string" || !p) return "/";
  let path = p.split(/[?#]/)[0] || "/";
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep it as sent */
  }
  path = scrub(path).replace(/\s+/g, " ");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return path.slice(0, 300);
}

function cleanLabel(v: unknown, max = 120): string | null {
  if (typeof v !== "string") return null;
  const t = scrub(v).replace(/\s+/g, " ").trim().slice(0, max);
  return t || null;
}

function cleanUtm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = scrub(v).trim().toLowerCase().slice(0, 100);
  return t || null;
}

/** Just the site name of where the visitor came from (without "www."). */
export function refHost(r: unknown, siteHost: string | null): string | null {
  if (typeof r !== "string" || !r) return null;
  try {
    const u = new URL(r);
    if (!/^https?:$/.test(u.protocol)) {
      return /^android-app:/.test(r) ? r.replace(/^android-app:\/\//, "").split("/")[0].slice(0, 255) : null;
    }
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    const own = (siteHost ?? "").toLowerCase().split(":")[0].replace(/^www\./, "");
    if (own && h === own) return null;
    return h.slice(0, 255) || null;
  } catch {
    return null;
  }
}

const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|t\.co|twitter\.com|x\.com|linkedin\.com|lnkd\.in|tiktok\.com|pinterest\.[a-z.]+|pin\.it|youtube\.com|youtu\.be|reddit\.com|snapchat\.com|threads\.net|whatsapp\.com|wa\.me|com\.instagram\.android|com\.facebook\.katana|com\.zhiliaoapp\.musically)$/;
const SOCIAL_WORD = /^(fb|facebook|ig|instagram|meta|tiktok|tt|twitter|x|linkedin|pinterest|youtube|snapchat|threads|whatsapp|social)$/;
const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|ecosia\.org|baidu\.com|yandex\.[a-z.]+|search\.brave\.com|startpage\.com|qwant\.com|com\.google\.android\.googlequicksearchbox)$/;
const SEARCH_WORD = /^(google|bing|duckduckgo|yahoo|ecosia|search)$/;
const PAID = /^(paid|cpc|ppc|cpm|ads?|paid[_-]?social|paidsocial|social[_-]?paid|paid[_-]?search|display|banner|retargeting)$/;

/** Where a visit came from, in plain words. */
export function channel(a: { ref: string | null; utmSource: string | null; utmMedium: string | null; ua: string }): string {
  const src = (a.utmSource ?? "").toLowerCase();
  const med = (a.utmMedium ?? "").toLowerCase();
  const ref = a.ref ?? "";
  const social = SOCIAL.test(ref) || SOCIAL_WORD.test(src) || /social/.test(med) || /Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok|Snapchat|LinkedInApp/.test(a.ua);
  const search = SEARCH.test(ref) || SEARCH_WORD.test(src);
  if (PAID.test(med)) return search && !social ? "Paid search" : "Paid social";
  if (/e-?mail|newsletter/.test(med) || /e-?mail|newsletter|mailchimp|klaviyo/.test(src)) return "Email";
  if (social) return "Social";
  if (search) return "Search";
  if (ref || src) return "Referral";
  return "Direct";
}

/** The browser, including the apps people open links in. */
export function browserOf(ua: string): string {
  if (/Instagram/.test(ua)) return "Instagram app";
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return "Facebook app";
  if (/musical_ly|TikTok|BytedanceWebview/.test(ua)) return "TikTok app";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser/.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS/.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS/.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

/** Phone, tablet or computer, from the screen width (or the browser when that's missing). */
export function deviceOf(width: unknown, ua: string): string {
  const w = typeof width === "number" && Number.isFinite(width) ? width : 0;
  if (w > 0) return w < 768 ? "Mobile" : w < 1100 ? "Tablet" : "Desktop";
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "Mobile";
  return "Desktop";
}

function num(v: unknown, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.max(n, 0), max);
}

type Raw = Record<string, unknown>;

/**
 * Turns what the script sent into rows for track_hits(). Also accepts
 * the first version of the script ({ s, e: "pageview", p, r }), which
 * browsers may still have cached for an hour.
 */
export function cleanBatch(body: unknown, ctx: { ua: string; country: string | null; siteHost: string | null }): { siteId: string; hits: Hit[] } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Raw;
  const siteId = typeof b.s === "string" ? b.s : "";
  if (!SITE_ID.test(siteId)) return null;
  const list: Raw[] = Array.isArray(b.ev) ? (b.ev as unknown[]).filter((x): x is Raw => !!x && typeof x === "object").slice(0, 25) : b.e === "pageview" ? [{ e: "pageview", p: b.p, r: b.r }] : [];
  if (!list.length) return null;

  const device = deviceOf(b.w, ctx.ua);
  const browser = browserOf(ctx.ua);
  const country = typeof ctx.country === "string" && /^[A-Za-z]{2}$/.test(ctx.country) ? ctx.country.toUpperCase() : null;
  const hits: Hit[] = [];
  for (const e of list) {
    const kind = e.e as Kind;
    if (!KINDS.includes(kind)) continue;
    const hit: Hit = { kind, path: cleanPath(e.p), ref_host: null, source: null, utm_source: null, utm_medium: null, utm_campaign: null, device, browser, country, label: null, value: null };
    if (kind === "pageview") {
      hit.ref_host = refHost(e.r, ctx.siteHost);
      hit.utm_source = cleanUtm(e.source);
      hit.utm_medium = cleanUtm(e.medium);
      hit.utm_campaign = cleanUtm(e.campaign);
      // Only a visit's first page says where it came from; later pages in a single-page app don't.
      if ("r" in e || hit.utm_source || hit.utm_medium) hit.source = channel({ ref: hit.ref_host, utmSource: hit.utm_source, utmMedium: hit.utm_medium, ua: ctx.ua });
    } else if (kind === "engage") {
      hit.value = num(e.v, 1_800_000);
      if (!hit.value) continue;
    } else if (kind === "scroll") {
      const v = num(e.v, 100);
      if (v === null || ![25, 50, 75, 100].includes(v)) continue;
      hit.value = v;
    } else if (kind === "vital") {
      const l = typeof e.l === "string" ? e.l.toUpperCase() : "";
      if (!["LCP", "INP", "CLS"].includes(l)) continue;
      hit.label = l;
      hit.value = num(e.v, l === "CLS" ? 10 : 60_000);
      if (hit.value === null) continue;
    } else if (kind === "click" || kind === "goal" || kind === "form_start" || kind === "form_submit") {
      hit.label = cleanLabel(e.l, kind === "click" ? 80 : 60);
    }
    hits.push(hit);
  }
  return hits.length ? { siteId, hits } : null;
}
