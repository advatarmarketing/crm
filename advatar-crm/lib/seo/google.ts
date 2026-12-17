import "server-only";
import { createSign } from "node:crypto";

/**
 * Google Search Console, read-only, through one Google Cloud service
 * account. Its JSON key lives in Vercel as GOOGLE_SC_KEY (the whole file,
 * or the same text base64-encoded) and never leaves the server. Each
 * client adds the service account's email to their Search Console
 * property as a Restricted user; nothing else is needed.
 *
 * GOOGLE_TOKEN_URL and GOOGLE_SC_API_BASE point the calls elsewhere for
 * tests.
 */

export interface ServiceKey {
  email: string;
  privateKey: string;
}

export function serviceKey(): { key: ServiceKey | null; problem: string | null } {
  const raw = process.env.GOOGLE_SC_KEY?.trim();
  if (!raw) return { key: null, problem: null };
  let text = raw;
  if (!text.startsWith("{")) {
    try {
      text = Buffer.from(text, "base64").toString("utf8");
    } catch {
      return { key: null, problem: "GOOGLE_SC_KEY isn't a Google key file." };
    }
  }
  try {
    const j = JSON.parse(text) as { client_email?: string; private_key?: string; type?: string };
    if (!j.client_email || !j.private_key) return { key: null, problem: "GOOGLE_SC_KEY is missing its email or private key. Paste the whole key file." };
    return { key: { email: j.client_email, privateKey: j.private_key.replace(/\\n/g, "\n") }, problem: null };
  } catch {
    return { key: null, problem: "GOOGLE_SC_KEY isn't a Google key file. Paste the whole JSON file you downloaded." };
  }
}

/** The service account's email, which is safe to show (it is not a secret). */
export function serviceEmail(): string | null {
  return serviceKey().key?.email ?? null;
}

const tokenUrl = () => process.env.GOOGLE_TOKEN_URL?.trim() || "https://oauth2.googleapis.com/token";
const apiBase = () => (process.env.GOOGLE_SC_API_BASE?.trim() || "https://searchconsole.googleapis.com").replace(/\/$/, "");
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

let cached: { token: string; until: number; email: string } | null = null;

export class GoogleError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

/** An access token for the service account (cached for most of its hour). */
export async function accessToken(): Promise<string> {
  const { key, problem } = serviceKey();
  if (!key) throw new GoogleError(0, problem ?? "GOOGLE_SC_KEY isn't set in Vercel.");
  if (cached && cached.email === key.email && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: key.email, scope: SCOPE, aud: tokenUrl(), iat: now, exp: now + 3600 }));
  let sig: string;
  try {
    sig = b64url(createSign("RSA-SHA256").update(`${head}.${body}`).sign(key.privateKey));
  } catch {
    throw new GoogleError(0, "GOOGLE_SC_KEY's private key couldn't be read. Paste the whole key file again.");
  }
  const res = await fetch(tokenUrl(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${body}.${sig}` }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res) throw new GoogleError(0, "Couldn't reach Google. Try again in a moment.");
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !j.access_token) throw new GoogleError(res.status, "Google refused the key. Check GOOGLE_SC_KEY is the current key file of the service account.");
  cached = { token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000, email: key.email };
  return j.access_token;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${apiBase()}${path}`, {
    method: init.method ?? "GET",
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res) throw new GoogleError(0, "Couldn't reach Google. Try again in a moment.");
  if (res.status === 403 || res.status === 401) throw new GoogleError(res.status, "No access to this site in Search Console yet.");
  if (!res.ok) throw new GoogleError(res.status, `Google answered with error ${res.status}.`);
  return (await res.json().catch(() => ({}))) as T;
}

const enc = (property: string) => encodeURIComponent(property);

/** Every Search Console property the service account has been added to. */
export async function listProperties(): Promise<{ siteUrl: string; permissionLevel: string }[]> {
  const j = await call<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("/webmasters/v3/sites");
  return (j.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
}

/**
 * Which property is this site's: a Domain property (sc-domain:host)
 * wins, then an address property for the exact start of the address.
 */
export function matchProperty(siteUrl: string, properties: string[]): string | null {
  let host: string;
  let origin: string;
  try {
    const u = new URL(siteUrl);
    host = u.hostname.toLowerCase();
    origin = `${u.protocol}//${u.host}/`.toLowerCase();
  } catch {
    return null;
  }
  const bare = host.replace(/^www\./, "");
  const lower = properties.map((p) => [p, p.toLowerCase()] as const);
  const domain = lower.find(([, p]) => p === `sc-domain:${bare}` || p === `sc-domain:${host}`) ?? lower.find(([, p]) => p.startsWith("sc-domain:") && bare.endsWith(`.${p.slice(10)}`));
  if (domain) return domain[0];
  const variants = [origin, origin.replace("://www.", "://"), origin.replace("://", "://www."), origin.replace("https://", "http://"), origin.replace("http://", "https://")];
  const prefix = lower.find(([, p]) => variants.includes(p));
  return prefix ? prefix[0] : null;
}

export type SearchRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** Search numbers for a date range, split by the given dimensions. Pages through up to 50,000 rows. */
export async function searchAnalytics(property: string, q: { startDate: string; endDate: string; dimensions: string[]; rowLimit?: number }): Promise<SearchRow[]> {
  const out: SearchRow[] = [];
  const limit = Math.min(25_000, q.rowLimit ?? 25_000);
  for (let start = 0; start < 50_000; start += limit) {
    const j = await call<{ rows?: SearchRow[] }>(`/webmasters/v3/sites/${enc(property)}/searchAnalytics/query`, {
      method: "POST",
      body: { startDate: q.startDate, endDate: q.endDate, dimensions: q.dimensions, rowLimit: limit, startRow: start, dataState: "all" },
    });
    out.push(...(j.rows ?? []));
    if ((j.rows ?? []).length < limit) break;
  }
  return out;
}

export interface SitemapInfo {
  path: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  errors: number;
  warnings: number;
  submitted: number | null;
  indexed: number | null;
}

export async function sitemaps(property: string): Promise<SitemapInfo[]> {
  const j = await call<{ sitemap?: { path: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string | number; warnings?: string | number; contents?: { submitted?: string | number; indexed?: string | number }[] }[] }>(
    `/webmasters/v3/sites/${enc(property)}/sitemaps`
  );
  return (j.sitemap ?? []).slice(0, 20).map((s) => {
    const sum = (k: "submitted" | "indexed") => (s.contents?.length ? s.contents.reduce((a, c) => a + Number(c[k] ?? 0), 0) : null);
    return {
      path: s.path,
      lastSubmitted: s.lastSubmitted ?? null,
      lastDownloaded: s.lastDownloaded ?? null,
      isPending: !!s.isPending,
      errors: Number(s.errors ?? 0),
      warnings: Number(s.warnings ?? 0),
      submitted: sum("submitted"),
      indexed: sum("indexed"),
    };
  });
}

export interface IndexStatus {
  url: string;
  verdict: string;
  coverage: string | null;
  lastCrawl: string | null;
  fetchState: string | null;
}

/** Is this page in Google's index? (URL Inspection; Google allows about 2,000 a day per site.) */
export async function inspectUrl(property: string, url: string): Promise<IndexStatus> {
  const j = await call<{ inspectionResult?: { indexStatusResult?: { verdict?: string; coverageState?: string; lastCrawlTime?: string; pageFetchState?: string } } }>("/v1/urlInspection/index:inspect", {
    method: "POST",
    body: { inspectionUrl: url, siteUrl: property, languageCode: "en-GB" },
  });
  const r = j.inspectionResult?.indexStatusResult ?? {};
  return { url, verdict: r.verdict ?? "VERDICT_UNSPECIFIED", coverage: r.coverageState ?? null, lastCrawl: r.lastCrawlTime ?? null, fetchState: r.pageFetchState ?? null };
}
