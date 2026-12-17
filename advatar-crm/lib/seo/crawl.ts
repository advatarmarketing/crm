import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { readPage, readRobots, readSitemap } from "@/lib/seo/html";

/**
 * Advatar's own check of a client site: robots.txt, the sitemap, and up
 * to 50 pages, plus every link on them. Only public web addresses are
 * fetched (never this server's own network), and every redirect is
 * checked again before it is followed.
 */

export const MAX_PAGES = 50;
const UA = "AdvatarSEO/1.0 (+https://advatar.co.uk)";

export interface PageFacts {
  url: string;
  status: number | null;
  finalUrl: string | null;
  hops: number;
  error: string | null;
  bytes: number;
  title: string | null;
  description: string | null;
  h1: number;
  images: number;
  imagesNoAlt: number;
  canonical: string | null;
  noindex: boolean;
  viewport: boolean;
  words: number;
  internalLinks: number;
  og: { title: boolean; description: boolean; image: boolean };
  twitter: boolean;
  jsonld: { types: string[]; invalid: number };
  phones: string[];
  gbp: boolean;
  hasAddress: boolean;
  /** Links on this page that don't work, and ones that bounce through two or more redirects. */
  broken: { url: string; status: number | null }[];
  chains: { url: string; hops: number }[];
}

export interface SiteFacts {
  start: string;
  origin: string;
  at: string;
  https: boolean;
  /** Does the plain http:// address send people to https://? null when not checked. */
  httpToHttps: boolean | null;
  robots: { found: boolean; blocksAll: boolean; listsSitemap: boolean };
  sitemap: { found: boolean; url: string | null; urls: number; error: string | null };
  pages: PageFacts[];
  linksChecked: number;
}

const allowLocal = () => process.env.NODE_ENV !== "production" || process.env.SEO_ALLOW_LOCAL === "1";

function privateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const l = ip.toLowerCase();
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168.");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** May this address be fetched from the server? */
export async function publicAddress(raw: string): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  if (allowLocal()) return true;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || /\.(local|internal|localhost)$/i.test(host)) return false;
  if (isIP(host)) return !privateIp(host);
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !privateIp(a.address));
  } catch {
    return false;
  }
}

export interface Fetched {
  status: number | null;
  finalUrl: string;
  hops: number;
  headers: Headers | null;
  body: string;
  bytes: number;
  error: string | null;
}

/** GET (or HEAD) following up to 6 redirects by hand, each one checked. */
export async function fetchSafe(url: string, opts: { method?: "GET" | "HEAD"; timeout?: number; maxBytes?: number } = {}): Promise<Fetched> {
  let current = url;
  for (let hops = 0; hops <= 6; hops++) {
    if (!(await publicAddress(current))) return { status: null, finalUrl: current, hops, headers: null, body: "", bytes: 0, error: "That address can't be checked from here." };
    let res: Response;
    try {
      res = await fetch(current, {
        method: opts.method ?? "GET",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(opts.timeout ?? 12_000),
        headers: { "user-agent": UA, accept: opts.method === "HEAD" ? "*/*" : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5" },
      });
    } catch (e) {
      const timeout = e instanceof Error && /timeout|abort/i.test(e.name + e.message);
      return { status: null, finalUrl: current, hops, headers: null, body: "", bytes: 0, error: timeout ? "It didn't answer in time." : "It couldn't be reached." };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      try {
        current = new URL(res.headers.get("location")!, current).toString();
      } catch {
        return { status: res.status, finalUrl: current, hops, headers: res.headers, body: "", bytes: 0, error: "It redirects to a broken address." };
      }
      res.body?.cancel().catch(() => {});
      continue;
    }
    let body = "";
    let bytes = 0;
    if (opts.method !== "HEAD") {
      const buf = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
      bytes = buf.length;
      body = buf.subarray(0, opts.maxBytes ?? 3_000_000).toString("utf8");
    }
    return { status: res.status, finalUrl: current, hops, headers: res.headers, body, bytes, error: null };
  }
  return { status: null, finalUrl: current, hops: 7, headers: null, body: "", bytes: 0, error: "It redirects too many times." };
}

/** Runs fn over items, n at a time. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

const sameSite = (a: string, origin: string) => {
  try {
    const u = new URL(a);
    const o = new URL(origin);
    return u.hostname.replace(/^www\./, "") === o.hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
};
const SKIP = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|mp4|mov|mp3|docx?|xlsx?|pptx?|css|js|json|xml|txt)(\?|$)/i;
const norm = (u: string) => {
  try {
    const x = new URL(u);
    x.hash = "";
    return x.toString();
  } catch {
    return u;
  }
};

/** Reads one page (no link checks). */
export async function crawlPage(url: string): Promise<{ facts: PageFacts; links: string[] }> {
  const f = await fetchSafe(url);
  const base: PageFacts = {
    url,
    status: f.status,
    finalUrl: f.finalUrl,
    hops: f.hops,
    error: f.error,
    bytes: f.bytes,
    title: null,
    description: null,
    h1: 0,
    images: 0,
    imagesNoAlt: 0,
    canonical: null,
    noindex: false,
    viewport: false,
    words: 0,
    internalLinks: 0,
    og: { title: false, description: false, image: false },
    twitter: false,
    jsonld: { types: [], invalid: 0 },
    phones: [],
    gbp: false,
    hasAddress: false,
    broken: [],
    chains: [],
  };
  const type = f.headers?.get("content-type") ?? "";
  if (f.error || !f.status || f.status >= 400 || (type && !/html/i.test(type))) return { facts: base, links: [] };
  const r = readPage(f.body, f.finalUrl);
  const xRobots = (f.headers?.get("x-robots-tag") ?? "").toLowerCase();
  const internal = r.links.filter((l) => sameSite(l, f.finalUrl));
  return {
    facts: {
      ...base,
      title: r.title,
      description: r.description,
      h1: r.h1,
      images: r.images,
      imagesNoAlt: r.imagesNoAlt,
      canonical: r.canonical,
      noindex: r.noindex || /noindex|none/.test(xRobots),
      viewport: r.viewport,
      words: r.words,
      internalLinks: new Set(internal.map(norm).filter((l) => norm(l) !== norm(f.finalUrl))).size,
      og: r.og,
      twitter: r.twitter,
      jsonld: { types: [...new Set(r.jsonld.types)].slice(0, 20), invalid: r.jsonld.invalid },
      phones: r.phones.slice(0, 10),
      gbp: r.gbp,
      hasAddress: r.hasAddress,
    },
    links: r.links,
  };
}

/** Checks a set of links; returns each one's status and how many redirects it went through. */
export async function checkLinks(urls: string[], known: Map<string, { status: number | null; hops: number }>, deadline: number): Promise<Map<string, { status: number | null; hops: number }>> {
  const todo = urls.filter((u) => !known.has(u));
  await pool(todo, 6, async (u) => {
    if (Date.now() > deadline) return;
    let f = await fetchSafe(u, { method: "HEAD", timeout: 8_000 });
    // Plenty of sites don't answer HEAD properly: try a normal visit.
    if (f.status === null || f.status === 405 || f.status === 403 || f.status === 404 || f.status === 501) f = await fetchSafe(u, { timeout: 10_000, maxBytes: 1000 });
    if (f.error === "That address can't be checked from here.") return;
    known.set(u, { status: f.status, hops: f.hops });
  });
  return known;
}

/** Adds the broken links and redirect chains found on each page. */
export function attachLinks(page: PageFacts, links: string[], results: Map<string, { status: number | null; hops: number }>) {
  page.broken = [];
  page.chains = [];
  for (const l of links) {
    const r = results.get(norm(l));
    if (!r) continue;
    if (r.status === null || r.status >= 400) {
      // Social sites often turn robots away (999, 429, 403): not counted as broken.
      if (r.status !== null && [401, 403, 429, 999].includes(r.status) && !sameSite(l, page.url)) continue;
      page.broken.push({ url: l, status: r.status });
    } else if (r.hops >= 2) page.chains.push({ url: l, hops: r.hops });
  }
  page.broken = page.broken.slice(0, 20);
  page.chains = page.chains.slice(0, 20);
}

/** The whole check. Stops adding pages when the time runs short. */
export async function crawlSite(startUrl: string, opts: { deadline?: number; maxPages?: number } = {}): Promise<SiteFacts> {
  const deadline = opts.deadline ?? Date.now() + 120_000;
  const max = Math.min(MAX_PAGES, opts.maxPages ?? MAX_PAGES);
  const home = await fetchSafe(startUrl, { maxBytes: 10 });
  const startFinal = home.finalUrl || startUrl;
  const origin = new URL(startFinal).origin;
  const facts: SiteFacts = {
    start: startUrl,
    origin,
    at: new Date().toISOString(),
    https: startFinal.startsWith("https://"),
    httpToHttps: null,
    robots: { found: false, blocksAll: false, listsSitemap: false },
    sitemap: { found: false, url: null, urls: 0, error: null },
    pages: [],
    linksChecked: 0,
  };
  if (facts.https) {
    const plain = await fetchSafe(origin.replace(/^https:/, "http:") + "/", { maxBytes: 10, timeout: 8_000 });
    facts.httpToHttps = plain.status === null ? null : plain.finalUrl.startsWith("https://");
  }

  // robots.txt and the sitemap
  const robots = await fetchSafe(`${origin}/robots.txt`, { maxBytes: 200_000 });
  let sitemapUrls: string[] = [];
  if (robots.status && robots.status < 400 && !/<html/i.test(robots.body.slice(0, 500))) {
    const r = readRobots(robots.body);
    facts.robots = { found: true, blocksAll: r.blocksAll, listsSitemap: r.sitemaps.length > 0 };
    sitemapUrls = r.sitemaps;
  }
  if (!sitemapUrls.length) sitemapUrls = [`${origin}/sitemap.xml`];
  const pageUrls: string[] = [];
  const seenMaps = new Set<string>();
  const queue = [...sitemapUrls.slice(0, 5)];
  while (queue.length && seenMaps.size < 8 && pageUrls.length < 500) {
    const sm = queue.shift()!;
    if (seenMaps.has(sm)) continue;
    seenMaps.add(sm);
    const res = await fetchSafe(sm, { maxBytes: 5_000_000 });
    if (!res.status || res.status >= 400 || !/<(urlset|sitemapindex)\b/i.test(res.body)) {
      if (!facts.sitemap.found) facts.sitemap.error = res.status && res.status >= 400 ? `${sm.replace(origin, "")} answered with error ${res.status}.` : `${sm.replace(origin, "")} isn't a sitemap.`;
      continue;
    }
    const parsed = readSitemap(res.body);
    if (!facts.sitemap.found) facts.sitemap = { found: true, url: sm, urls: 0, error: null };
    if (parsed.index) queue.push(...parsed.urls.slice(0, 5));
    else pageUrls.push(...parsed.urls);
  }
  facts.sitemap.urls = pageUrls.length;

  // Pages: the home page first, then the sitemap, then links found on the way.
  const wanted: string[] = [];
  const add = (u: string) => {
    const n = norm(u);
    if (wanted.length < max && sameSite(n, origin) && !SKIP.test(n) && !wanted.includes(n)) wanted.push(n);
  };
  add(startFinal);
  pageUrls.forEach(add);
  const pageLinks = new Map<string, string[]>();
  let i = 0;
  while (i < wanted.length && Date.now() < deadline) {
    const batch = wanted.slice(i, i + 5);
    i += batch.length;
    const done = await Promise.all(batch.map((u) => crawlPage(u)));
    for (const d of done) {
      facts.pages.push(d.facts);
      pageLinks.set(d.facts.url, d.links);
      if (facts.sitemap.urls === 0) d.links.forEach(add);
    }
  }

  // Every link on those pages: the pages already read count as checked.
  const known = new Map<string, { status: number | null; hops: number }>();
  for (const p of facts.pages) known.set(norm(p.url), { status: p.status, hops: p.hops });
  const all = [...new Set([...pageLinks.values()].flat().map(norm))];
  const internal = all.filter((l) => sameSite(l, origin)).slice(0, 150);
  const external = all.filter((l) => !sameSite(l, origin)).slice(0, 60);
  await checkLinks([...internal, ...external], known, deadline);
  facts.linksChecked = known.size;
  for (const p of facts.pages) attachLinks(p, pageLinks.get(p.url) ?? [], known);
  return facts;
}

/** Re-reads some pages (after "Mark fixed") with their links. */
export async function recrawlPages(urls: string[], deadline = Date.now() + 60_000): Promise<PageFacts[]> {
  const done = await pool(urls.slice(0, 15), 5, (u) => crawlPage(u));
  const known = new Map<string, { status: number | null; hops: number }>();
  const links = [...new Set(done.flatMap((d) => d.links.map(norm)))].slice(0, 150);
  await checkLinks(links, known, deadline);
  for (const d of done) attachLinks(d.facts, d.links, known);
  return done.map((d) => d.facts);
}
