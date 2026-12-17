/**
 * Reading what matters for search out of a page's HTML, without a full
 * HTML parser. Pure, so it can be tested on its own.
 */

export interface PageRead {
  title: string | null;
  description: string | null;
  h1: number;
  images: number;
  imagesNoAlt: number;
  canonical: string | null;
  noindex: boolean;
  viewport: boolean;
  words: number;
  links: string[];
  og: { title: boolean; description: boolean; image: boolean };
  twitter: boolean;
  jsonld: { types: string[]; invalid: number; phones: string[]; sameAs: string[]; hasAddress: boolean };
  phones: string[];
  gbp: boolean;
  hasAddress: boolean;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", pound: "£", rsquo: "’", lsquo: "‘", hellip: "…" };
export function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16))))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}

const clean = (s: string) => decode(s).replace(/\s+/g, " ").trim();

/** Attributes of one tag, lower-case names. */
export function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = tag.replace(/^<\s*[a-z0-9:-]+/i, "").replace(/\/?>$/, "");
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const name = m[1].toLowerCase();
    if (!(name in out)) out[name] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

const tags = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];

/** UK numbers as 0…, others as +…, digits only, so the same number written two ways matches. */
export function normalPhone(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = `+${d.slice(2)}`;
  if (d.startsWith("+44")) d = `0${d.slice(3).replace(/^0/, "")}`;
  d = d.replace(/(?!^)\+/g, "");
  const digits = d.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? d : null;
}

const GBP = /(?:^|\/\/)(?:www\.)?(?:g\.page|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|business\.google\.com|google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i;
export const isGbpLink = (href: string) => GBP.test(href);
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/;

function walkLd(node: unknown, out: PageRead["jsonld"]) {
  if (Array.isArray(node)) return node.forEach((n) => walkLd(n, out));
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  const t = o["@type"];
  for (const x of Array.isArray(t) ? t : t ? [t] : []) if (typeof x === "string") out.types.push(x);
  if (typeof o.telephone === "string") {
    const p = normalPhone(o.telephone);
    if (p) out.phones.push(p);
  }
  if (o.address) out.hasAddress = true;
  const same = o.sameAs;
  for (const s of Array.isArray(same) ? same : same ? [same] : []) if (typeof s === "string") out.sameAs.push(s);
  if (o["@graph"]) walkLd(o["@graph"], out);
}

export function readPage(htmlIn: string, pageUrl: string): PageRead {
  const html = htmlIn.replace(/<!--[\s\S]*?-->/g, "");
  const head = (html.match(/<head\b[\s\S]*?<\/head>/i) ?? [html])[0];
  const titleM = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) ?? html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const metas = tags(html, "meta").map(attrs);
  const meta = (k: string) => metas.find((m) => (m.name ?? m.property ?? "").toLowerCase() === k);
  const description = meta("description")?.content;
  const robots = metas.filter((m) => ["robots", "googlebot"].includes((m.name ?? "").toLowerCase())).map((m) => (m.content ?? "").toLowerCase());
  const links = tags(html, "link").map(attrs);
  const canonical = links.find((l) => (l.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"))?.href ?? null;
  const visible = html.replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, " ");
  const imgs = tags(visible, "img").map(attrs);
  const hrefs: string[] = [];
  const phones: string[] = [];
  let gbp = false;
  for (const a of tags(visible, "a").map(attrs)) {
    const h = (a.href ?? "").trim();
    if (!h) continue;
    if (/^tel:/i.test(h)) {
      const p = normalPhone(h.slice(4));
      if (p) phones.push(p);
      continue;
    }
    if (isGbpLink(h)) gbp = true;
    if (/^(mailto:|javascript:|#|data:|sms:|whatsapp:)/i.test(h)) continue;
    try {
      const u = new URL(h, pageUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      u.hash = "";
      hrefs.push(u.toString());
    } catch {
      /* not an address */
    }
  }
  const jsonld: PageRead["jsonld"] = { types: [], invalid: 0, phones: [], sameAs: [], hasAddress: false };
  const ldRe = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = ldRe.exec(html))) {
    try {
      walkLd(JSON.parse(m[1].trim()), jsonld);
    } catch {
      jsonld.invalid++;
    }
  }
  if (jsonld.sameAs.some(isGbpLink)) gbp = true;
  const body = ((html.match(/<body\b[\s\S]*<\/body>/i) ?? [html])[0]).replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ");
  const text = clean(body.replace(/<[^>]+>/g, " "));
  const words = text ? text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
  return {
    title: titleM ? clean(titleM[1]) || null : null,
    description: description !== undefined ? clean(description) || null : null,
    h1: (body.match(/<h1\b/gi) ?? []).length,
    images: imgs.length,
    imagesNoAlt: imgs.filter((i) => !("alt" in i) && !/presentation|none/i.test(i.role ?? "") && i["aria-hidden"] !== "true").length,
    canonical: canonical ? (() => { try { return new URL(canonical, pageUrl).toString(); } catch { return canonical; } })() : null,
    noindex: robots.some((r) => /noindex|none/.test(r)),
    viewport: !!meta("viewport")?.content && /width\s*=\s*device-width/i.test(meta("viewport")!.content),
    words,
    links: [...new Set(hrefs)],
    og: { title: !!meta("og:title")?.content, description: !!meta("og:description")?.content, image: !!meta("og:image")?.content },
    twitter: !!meta("twitter:card")?.content,
    jsonld,
    phones: [...new Set([...phones, ...jsonld.phones])],
    gbp,
    hasAddress: jsonld.hasAddress || POSTCODE.test(text),
  };
}

/** Sitemap addresses (<loc>), and whether it is an index of other sitemaps. */
export function readSitemap(xml: string): { index: boolean; urls: string[] } {
  const index = /<sitemapindex\b/i.test(xml);
  const urls = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi)].map((x) => decode(x[1].trim())).filter(Boolean);
  return { index, urls };
}

/** robots.txt: the sitemaps it lists, and whether it shuts out every search engine. */
export function readRobots(txt: string): { sitemaps: string[]; blocksAll: boolean } {
  const sitemaps: string[] = [];
  let agents: string[] = [];
  let lastWasAgent = false;
  let blocksAll = false;
  for (const line of txt.split(/\r?\n/)) {
    const l = line.replace(/#.*/, "").trim();
    const mm = l.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!mm) continue;
    const k = mm[1].toLowerCase();
    const v = mm[2].trim();
    if (k === "sitemap" && v) sitemaps.push(v);
    if (k === "user-agent") {
      agents = lastWasAgent ? [...agents, v.toLowerCase()] : [v.toLowerCase()];
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (k === "disallow" && v === "/" && (agents.includes("*") || agents.includes("googlebot"))) blocksAll = true;
  }
  return { sitemaps, blocksAll };
}
