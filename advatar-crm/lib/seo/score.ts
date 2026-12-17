/**
 * The Advatar SEO score (0–100) and the ways to raise it. Pure: it only
 * reads what the audit found, so the same facts always give the same
 * score, and one re-checked page can be scored again on its own.
 *
 * Parts and their weight:
 *   Technical 30 · On-page 25 · Speed & Core Web Vitals 20 ·
 *   Search visibility (Search Console) 15 · Content & local 10
 * A part that can't be measured yet (no PageSpeed key, Search Console not
 * connected) is left out and the rest is scaled to 100.
 */

import type { PageFacts, SiteFacts } from "@/lib/seo/crawl";
import type { PsiResult } from "@/lib/seo/psi";

export type PartId = "technical" | "onpage" | "speed" | "visibility" | "content";
export const PARTS: { id: PartId; label: string; weight: number }[] = [
  { id: "technical", label: "Technical", weight: 30 },
  { id: "onpage", label: "On-page", weight: 25 },
  { id: "speed", label: "Speed & Core Web Vitals", weight: 20 },
  { id: "visibility", label: "Search visibility", weight: 15 },
  { id: "content", label: "Content & local", weight: 10 },
];

export type Effort = "quick" | "medium" | "big";
export const EFFORT_LABEL: Record<Effort, string> = { quick: "Quick", medium: "Medium", big: "Big job" };
const EFFORT_COST: Record<Effort, number> = { quick: 1, medium: 2.5, big: 5 };

/** How "Mark fixed" re-checks it: the pages, the site's basics, PageSpeed, or not at all (it follows Google's data). */
export type Recheck = "pages" | "site" | "speed" | "none";

export interface Check {
  id: string;
  part: PartId;
  title: string;
  points: number;
  earned: number;
  measured: boolean;
  effort: Effort;
  why: string;
  fix: string;
  detail: string;
  pages: string[];
  recheck: Recheck;
}

export type Level = "Needs work" | "Fair" | "Good" | "Excellent";
export function levelOf(score: number): Level {
  return score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Fair" : "Needs work";
}

export interface PartScore {
  id: PartId;
  label: string;
  weight: number;
  earned: number;
  max: number;
  measured: boolean;
}

export interface ScoreResult {
  score: number | null;
  level: Level | null;
  parts: PartScore[];
  checks: Check[];
}

/** What Search Console says, for the visibility part. */
export interface Visibility {
  clicksNow: number;
  clicksBefore: number;
  imprNow: number;
  imprBefore: number;
  position: number | null;
  sitemapsSubmitted: number | null;
  sitemapErrors: number;
  keyPages: { url: string; indexed: boolean }[];
}

export interface ScoreInput {
  site: SiteFacts | null;
  psi: PsiResult | null;
  visibility: Visibility | null;
}

export interface Action extends Check {
  gain: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const path = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname + x.search || "/";
  } catch {
    return u;
  }
};

const BUSINESS = /^(NGO|Organization|Corporation|LocalBusiness|Store|ProfessionalService|MedicalBusiness|Dentist|Physician|Restaurant|FoodEstablishment|HealthAndBeautyBusiness|HomeAndConstructionBusiness|LegalService|FinancialService|RealEstateAgent|EducationalOrganization|SportsActivityLocation|AutomotiveBusiness|LodgingBusiness|EntertainmentBusiness)$|(Store|Business|Organization|Service|Shop|Clinic|Agency|Office|Club|School|Charity)$/;

export function score(input: ScoreInput): ScoreResult {
  const checks: Check[] = [];
  const site = input.site;
  const ok = site ? site.pages.filter((p) => p.status !== null && p.status < 400 && !p.error) : [];
  const n = ok.length;
  const crawled = !!site && n > 0;
  const frac = (pass: (p: PageFacts) => boolean) => (n ? ok.filter(pass).length / n : 0);
  const failing = (pass: (p: PageFacts) => boolean) => ok.filter((p) => !pass(p)).map((p) => p.url);

  const add = (c: Omit<Check, "earned" | "measured"> & { score: number | null }) => {
    const { score: s, ...rest } = c;
    checks.push({ ...rest, measured: s !== null, earned: s === null ? 0 : r1(Math.max(0, Math.min(1, s)) * c.points), pages: rest.pages.slice(0, 15) });
  };
  const pagesList = (urls: string[]) => (urls.length ? `\n\nPages:\n${urls.slice(0, 15).map((u) => `- ${u}`).join("\n")}` : "");

  // ---------------- Technical (30)
  const https = site ? (site.https ? (site.httpToHttps === false ? 0.6 : 1) : 0) : null;
  add({
    id: "https",
    part: "technical",
    title: site?.https && site.httpToHttps === false ? "Send http:// visitors to https://" : "Use a secure (https) address",
    points: 5,
    score: crawled ? https : null,
    effort: "quick",
    why: "Google ranks secure sites higher, and browsers warn people away from sites without https.",
    fix: "Make the whole site use https, and redirect every http:// address to its https:// version with a permanent (301) redirect.",
    detail: site ? (site.https ? (site.httpToHttps === false ? "The site is on https, but the http:// address doesn't redirect to it." : "Secure everywhere.") : "The site isn't on https.") : "",
    pages: [],
    recheck: "site",
  });
  add({
    id: "sitemap",
    part: "technical",
    title: "Add a sitemap",
    points: 3,
    score: crawled ? (site!.sitemap.found && site!.sitemap.urls > 0 ? 1 : 0) : null,
    effort: "quick",
    why: "A sitemap lists every page so Google finds new and changed pages quickly.",
    fix: "Add /sitemap.xml listing every public page with its full https address (in Next.js, app/sitemap.ts). Keep it up to date automatically.",
    detail: site ? (site.sitemap.found ? `${site.sitemap.urls} pages listed.` : site.sitemap.error ?? "No sitemap found.") : "",
    pages: [],
    recheck: "site",
  });
  add({
    id: "robots",
    part: "technical",
    title: site?.robots.blocksAll ? "Stop robots.txt blocking Google" : "Fix robots.txt",
    points: 2,
    score: crawled ? (site!.robots.blocksAll ? 0 : site!.robots.found ? (site!.robots.listsSitemap ? 1 : 0.5) : 0) : null,
    effort: "quick",
    why: "robots.txt tells search engines what they may read. A wrong one can hide the whole site from Google.",
    fix: "Add /robots.txt that allows all search engines (User-agent: * / Allow: /) and points to the sitemap with a 'Sitemap: https://…/sitemap.xml' line. Don't block any public pages.",
    detail: site ? (site.robots.blocksAll ? "robots.txt blocks every search engine from the whole site." : site.robots.found ? (site.robots.listsSitemap ? "Fine." : "It doesn't point to the sitemap.") : "There's no robots.txt.") : "",
    pages: [],
    recheck: "site",
  });
  const noindexPages = ok.filter((p) => p.noindex).map((p) => p.url);
  add({
    id: "noindex",
    part: "technical",
    title: "Let Google show every page",
    points: 5,
    score: crawled ? 1 - noindexPages.length / n : null,
    effort: "quick",
    why: "These pages tell Google not to show them in search results, so nobody can find them.",
    fix: "Remove the noindex instruction (the robots meta tag or X-Robots-Tag header) from these public pages, unless a page really should be hidden." + pagesList(noindexPages),
    detail: noindexPages.length ? `${noindexPages.length} of ${n} pages are hidden from Google.` : "None hidden.",
    pages: noindexPages,
    recheck: "pages",
  });
  const badCanonical = (p: PageFacts) => {
    if (!p.canonical) return true;
    try {
      return new URL(p.canonical).hostname.replace(/^www\./, "") !== new URL(p.finalUrl ?? p.url).hostname.replace(/^www\./, "");
    } catch {
      return true;
    }
  };
  add({
    id: "canonical",
    part: "technical",
    title: "Add canonical tags",
    points: 4,
    score: crawled ? frac((p) => !badCanonical(p)) : null,
    effort: "quick",
    why: "A canonical tag tells Google which address is the real one, so the same page isn't counted twice.",
    fix: "Give every page a <link rel=\"canonical\"> with its own full https address on this site's domain (in Next.js, alternates.canonical in the page metadata)." + pagesList(failing((p) => !badCanonical(p))),
    detail: `${ok.filter(badCanonical).length} of ${n} pages are missing one or point elsewhere.`,
    pages: failing((p) => !badCanonical(p)),
    recheck: "pages",
  });
  const brokenCount = ok.reduce((a, p) => a + p.broken.length, 0) + (site ? site.pages.filter((p) => p.status === null || p.status >= 400).length : 0);
  const brokenPages = [...ok.filter((p) => p.broken.length).map((p) => p.url), ...(site ? site.pages.filter((p) => p.status === null || p.status >= 400).map((p) => p.url) : [])];
  const brokenList = ok.flatMap((p) => p.broken.map((b) => `${b.url} (on ${path(p.url)}${b.status ? `, error ${b.status}` : ", no answer"})`));
  add({
    id: "broken",
    part: "technical",
    title: "Fix broken links",
    points: 5,
    score: crawled ? (brokenCount === 0 ? 1 : brokenCount === 1 ? 0.8 : brokenCount <= 3 ? 0.6 : brokenCount <= 6 ? 0.4 : brokenCount <= 10 ? 0.2 : 0) : null,
    effort: "medium",
    why: "Links that go nowhere frustrate visitors and waste Google's time on the site.",
    fix: `Fix or remove these broken links (and any pages in the sitemap that don't open):\n${[...brokenList, ...(site ? site.pages.filter((p) => p.status === null || p.status >= 400).map((p) => `${p.url} (page doesn't open${p.status ? `: error ${p.status}` : ""})`) : [])].slice(0, 30).map((x) => `- ${x}`).join("\n")}`,
    detail: brokenCount ? `${brokenCount} broken.` : "None found.",
    pages: brokenPages,
    recheck: "pages",
  });
  const chainCount = ok.reduce((a, p) => a + p.chains.length, 0) + ok.filter((p) => p.hops >= 2).length;
  add({
    id: "chains",
    part: "technical",
    title: "Shorten redirect chains",
    points: 2,
    score: crawled ? (chainCount === 0 ? 1 : chainCount <= 3 ? 0.5 : 0) : null,
    effort: "quick",
    why: "Links that bounce through several redirects slow pages down and lose search value.",
    fix: `Point these links straight at their final address:\n${ok.flatMap((p) => [...p.chains.map((c) => `- ${c.url} (on ${path(p.url)}, ${c.hops} redirects)`), ...(p.hops >= 2 ? [`- ${p.url} (${p.hops} redirects)`] : [])]).slice(0, 30).join("\n")}`,
    detail: chainCount ? `${chainCount} found.` : "None found.",
    pages: ok.filter((p) => p.chains.length || p.hops >= 2).map((p) => p.url),
    recheck: "pages",
  });
  add({
    id: "viewport",
    part: "technical",
    title: "Make pages fit phones",
    points: 4,
    score: crawled ? frac((p) => p.viewport) : null,
    effort: "quick",
    why: "Google ranks sites by how they work on phones. Without the mobile viewport tag pages look tiny on a phone.",
    fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to every page (Next.js adds it by default unless it was removed).' + pagesList(failing((p) => p.viewport)),
    detail: `${ok.filter((p) => !p.viewport).length} of ${n} pages are missing it.`,
    pages: failing((p) => p.viewport),
    recheck: "pages",
  });

  // ---------------- On-page (25)
  const counts = (key: (p: PageFacts) => string | null) => {
    const m = new Map<string, number>();
    for (const p of ok) {
      const k = key(p)?.toLowerCase();
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const titles = counts((p) => p.title);
  const descs = counts((p) => p.description);
  const titleOk = (p: PageFacts) => !!p.title && p.title.length >= 30 && p.title.length <= 65;
  const descOk = (p: PageFacts) => !!p.description && p.description.length >= 70 && p.description.length <= 160;
  // Pages with none are counted by the "add one" checks, not here.
  const uniqueTitle = (p: PageFacts) => !p.title || (titles.get(p.title.toLowerCase()) ?? 0) < 2;
  const uniqueDesc = (p: PageFacts) => !p.description || (descs.get(p.description.toLowerCase()) ?? 0) < 2;
  add({
    id: "title",
    part: "onpage",
    title: "Give every page a title",
    points: 5,
    score: crawled ? frac((p) => !!p.title) : null,
    effort: "quick",
    why: "The page title is the blue headline in Google's results. Without one Google makes something up.",
    fix: "Give each of these pages a page title (<title>) that says what the page is about and includes the business name." + pagesList(failing((p) => !!p.title)),
    detail: `${ok.filter((p) => !p.title).length} of ${n} pages have no title.`,
    pages: failing((p) => !!p.title),
    recheck: "pages",
  });
  add({
    id: "title-length",
    part: "onpage",
    title: "Make page titles the right length",
    points: 3,
    score: crawled ? frac(titleOk) : null,
    effort: "quick",
    why: "Titles between 30 and 65 characters show in full in Google and say enough to get the click.",
    fix: "Rewrite these page titles to be 30–65 characters: what the page offers, then the business name. Keep the meaning the same." + pagesList(failing(titleOk)),
    detail: `${ok.filter((p) => !titleOk(p)).length} of ${n} are too short, too long or missing.`,
    pages: failing(titleOk),
    recheck: "pages",
  });
  add({
    id: "title-unique",
    part: "onpage",
    title: "Make page titles different from each other",
    points: 3,
    score: crawled ? frac(uniqueTitle) : null,
    effort: "quick",
    why: "When several pages share a title, Google can't tell which one to show.",
    fix: "Give each of these pages its own page title that describes that page." + pagesList(failing(uniqueTitle)),
    detail: `${ok.filter((p) => !uniqueTitle(p)).length} pages share a title with another page.`,
    pages: failing(uniqueTitle),
    recheck: "pages",
  });
  add({
    id: "description",
    part: "onpage",
    title: "Add meta descriptions",
    points: 4,
    score: crawled ? frac((p) => !!p.description) : null,
    effort: "quick",
    why: "The description is the text under the headline in Google. A good one gets more people to click.",
    fix: "Add a meta description to each of these pages: one or two sentences on what the page offers and why to visit." + pagesList(failing((p) => !!p.description)),
    detail: `${ok.filter((p) => !p.description).length} of ${n} pages have none.`,
    pages: failing((p) => !!p.description),
    recheck: "pages",
  });
  add({
    id: "description-length",
    part: "onpage",
    title: "Make meta descriptions the right length",
    points: 2,
    score: crawled ? frac(descOk) : null,
    effort: "quick",
    why: "Descriptions between 70 and 160 characters show in full and aren't cut off.",
    fix: "Rewrite these meta descriptions to be 70–160 characters." + pagesList(failing(descOk)),
    detail: `${ok.filter((p) => !descOk(p)).length} of ${n} are too short, too long or missing.`,
    pages: failing(descOk),
    recheck: "pages",
  });
  add({
    id: "description-unique",
    part: "onpage",
    title: "Make meta descriptions different from each other",
    points: 2,
    score: crawled ? frac(uniqueDesc) : null,
    effort: "quick",
    why: "Copied descriptions make pages look the same to Google.",
    fix: "Give each of these pages its own meta description." + pagesList(failing(uniqueDesc)),
    detail: `${ok.filter((p) => !uniqueDesc(p)).length} pages share a description.`,
    pages: failing(uniqueDesc),
    recheck: "pages",
  });
  add({
    id: "h1",
    part: "onpage",
    title: "One main heading per page",
    points: 3,
    score: crawled ? frac((p) => p.h1 === 1) : null,
    effort: "quick",
    why: "The main heading (H1) tells Google what the page is about. None, or several, muddles it.",
    fix: "Make sure each of these pages has exactly one <h1> main heading (turn extra ones into <h2>). Don't change the wording visitors see." + pagesList(failing((p) => p.h1 === 1)),
    detail: `${ok.filter((p) => p.h1 === 0).length} have none, ${ok.filter((p) => p.h1 > 1).length} have more than one.`,
    pages: failing((p) => p.h1 === 1),
    recheck: "pages",
  });
  const imgs = ok.reduce((a, p) => a + p.images, 0);
  const noAlt = ok.reduce((a, p) => a + p.imagesNoAlt, 0);
  add({
    id: "alt",
    part: "onpage",
    title: "Describe images (alt text)",
    points: 3,
    score: crawled ? (imgs ? 1 - noAlt / imgs : 1) : null,
    effort: "medium",
    why: "Alt text lets Google understand images and shows them in image search. It also helps people who can't see them.",
    fix: 'Add short, accurate alt text to every image on these pages (alt="" only for purely decorative images).' + pagesList(failing((p) => p.imagesNoAlt === 0)),
    detail: noAlt ? `${noAlt} of ${imgs} images have no alt text.` : "All images described.",
    pages: failing((p) => p.imagesNoAlt === 0),
    recheck: "pages",
  });

  // ---------------- Speed (20)
  const psi = input.psi;
  const mob = psi?.mobile.ok ? psi.mobile : null;
  const desk = psi?.desktop.ok ? psi.desktop : null;
  add({
    id: "speed-mobile",
    part: "speed",
    title: "Speed up the site on phones",
    points: 8,
    score: mob && typeof mob.scores.performance === "number" ? mob.scores.performance / 100 : null,
    effort: "big",
    why: "Most visitors are on phones, and Google ranks slow sites lower. Every extra second loses visitors.",
    fix: "Make the home page load faster on phones: compress and resize images (next/image, WebP/AVIF, correct sizes, lazy-load below the fold), load fonts with font-display: swap, remove unused JavaScript and CSS, defer third-party scripts, and avoid layout shifts. Re-test with PageSpeed Insights on mobile.",
    detail: mob ? `PageSpeed on a phone: ${mob.scores.performance ?? "—"} / 100.` : "",
    pages: psi ? [psi.url] : [],
    recheck: "speed",
  });
  add({
    id: "speed-desktop",
    part: "speed",
    title: "Speed up the site on computers",
    points: 3,
    score: desk && typeof desk.scores.performance === "number" ? desk.scores.performance / 100 : null,
    effort: "medium",
    why: "Slow pages on a computer lose visitors too.",
    fix: "Make the home page load faster on desktop: compress images, remove unused JavaScript and CSS, and defer third-party scripts.",
    detail: desk ? `PageSpeed on a computer: ${desk.scores.performance ?? "—"} / 100.` : "",
    pages: psi ? [psi.url] : [],
    recheck: "speed",
  });
  const band = (v: number | null, good: number, ok2: number) => (v === null ? null : v <= good ? 1 : v <= ok2 ? 0.5 : 0);
  let cwv: number | null = null;
  let cwvDetail = "";
  if (mob?.field) {
    const parts = [band(mob.field.lcp, 2500, 4000), band(mob.field.inp, 200, 500), band(mob.field.cls, 0.1, 0.25)].filter((x): x is number => x !== null);
    cwv = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
    cwvDetail = "From real visitors (Chrome users, last 28 days).";
  }
  if (cwv === null && mob) {
    const parts = [band(mob.lab.lcp, 2500, 4000), band(mob.lab.tbt, 200, 600), band(mob.lab.cls, 0.1, 0.25)].filter((x): x is number => x !== null);
    cwv = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
    cwvDetail = "Not enough visitors yet for Google's real-visitor numbers, so this uses the lab test.";
  }
  add({
    id: "cwv",
    part: "speed",
    title: "Pass Core Web Vitals",
    points: 5,
    score: cwv,
    effort: "big",
    why: "Core Web Vitals are Google's own measure of how fast and steady a page feels. They count towards ranking.",
    fix: "Improve Core Web Vitals on the home page: show the main content faster (LCP under 2.5s: preload the hero image, server-render it), respond to taps quickly (INP under 200ms: less JavaScript on load), and stop the page jumping (CLS under 0.1: set image sizes, reserve space for embeds and banners).",
    detail: cwvDetail,
    pages: psi ? [psi.url] : [],
    recheck: "speed",
  });
  const q = mob ? (["seo", "accessibility", "best-practices"] as const).map((k) => mob.scores[k]).filter((x): x is number => typeof x === "number") : [];
  add({
    id: "lighthouse",
    part: "speed",
    title: "Fix Google's page quality warnings",
    points: 2,
    score: q.length ? q.reduce((a, b) => a + b, 0) / q.length / 100 : null,
    effort: "medium",
    why: "Google's own test also scores search basics, accessibility and best practice.",
    fix: "Run PageSpeed Insights on the home page and fix the items listed under SEO, Accessibility and Best Practices.",
    detail: mob ? `SEO ${mob.scores.seo ?? "—"}, accessibility ${mob.scores.accessibility ?? "—"}, best practices ${mob.scores["best-practices"] ?? "—"}.` : "",
    pages: psi ? [psi.url] : [],
    recheck: "speed",
  });
  const bytes = mob?.lab.bytes ?? null;
  const heavy = ok.filter((p) => p.bytes > 300_000).map((p) => p.url);
  add({
    id: "weight",
    part: "speed",
    title: "Make pages lighter",
    points: 2,
    score: bytes !== null ? (bytes <= 1_600_000 ? 1 : bytes <= 3_000_000 ? 0.5 : 0) : crawled ? 1 - heavy.length / n : null,
    effort: "medium",
    why: "Heavy pages take longer to load, especially on phone data.",
    fix: "Reduce the page weight: compress and resize images, use modern formats (WebP/AVIF), lazy-load images below the fold and remove unused scripts." + pagesList(heavy),
    detail: bytes !== null ? `The home page downloads ${(bytes / 1_000_000).toFixed(1)} MB.` : heavy.length ? `${heavy.length} pages have over 300 KB of HTML.` : "Fine.",
    pages: bytes !== null && psi ? [psi.url] : heavy,
    recheck: bytes !== null ? "speed" : "pages",
  });

  // ---------------- Visibility (15)
  const v = input.visibility;
  const trend = (now: number, before: number) => (before === 0 ? (now > 0 ? 1 : 0) : now >= before * 1.1 ? 1 : now >= before * 0.9 ? 0.8 : now >= before * 0.7 ? 0.5 : 0.2);
  add({
    id: "clicks",
    part: "visibility",
    title: v && v.clicksNow < v.clicksBefore ? "Win back clicks from Google" : "Get more clicks from Google",
    points: 5,
    score: v ? trend(v.clicksNow, v.clicksBefore) : null,
    effort: "big",
    why: "Clicks from Google are free visitors. This compares the last 28 days with the 28 before.",
    fix: "Grow clicks from Google: write or improve pages for the 'almost there' search terms on the Search & SEO tab, make page titles and descriptions more tempting, and add fresh, useful content regularly.",
    detail: v ? `${v.clicksNow} clicks in the last 28 days, ${v.clicksBefore} in the 28 before.` : "",
    pages: [],
    recheck: "none",
  });
  add({
    id: "impressions",
    part: "visibility",
    title: "Show up in more searches",
    points: 4,
    score: v ? trend(v.imprNow, v.imprBefore) : null,
    effort: "big",
    why: "Impressions are how often the site appears in Google at all. Growing them comes first.",
    fix: "Show up in more searches: add pages for each service and area the business covers, answer the questions customers ask, and get listed on local directories that link back.",
    detail: v ? `${v.imprNow} times in the last 28 days, ${v.imprBefore} in the 28 before.` : "",
    pages: [],
    recheck: "none",
  });
  add({
    id: "position",
    part: "visibility",
    title: "Climb higher in Google",
    points: 3,
    score: v ? (v.position === null ? 0 : v.position <= 10 ? 1 : v.position <= 20 ? 0.6 : v.position <= 40 ? 0.3 : 0.1) : null,
    effort: "big",
    why: "Almost all clicks go to the first page of results (positions 1–10).",
    fix: "Improve the pages that rank 8–20 (the 'almost there' list): make them more complete than competitors' pages, link to them from other pages on the site, and use the search term in the title and main heading.",
    detail: v ? (v.position === null ? "No searches yet." : `Average position ${v.position.toFixed(1)}.`) : "",
    pages: [],
    recheck: "none",
  });
  const notIndexed = v ? v.keyPages.filter((k) => !k.indexed).map((k) => k.url) : [];
  let idx: number | null = null;
  if (v) {
    const parts: number[] = [];
    if (v.keyPages.length) parts.push(1 - notIndexed.length / v.keyPages.length);
    parts.push(v.sitemapsSubmitted ? (v.sitemapErrors ? 0.5 : 1) : 0.5);
    idx = parts.reduce((a, b) => a + b, 0) / parts.length;
  }
  add({
    id: "index",
    part: "visibility",
    title: v && !v.sitemapsSubmitted ? "Submit the sitemap to Google" : "Get key pages into Google",
    points: 3,
    score: idx,
    effort: "quick",
    why: "A page that isn't in Google's index can't appear in search at all.",
    fix: `In Search Console, submit the sitemap (Sitemaps → add sitemap.xml) and use URL Inspection → Request indexing for pages that aren't indexed. If a page still isn't indexed, make sure it isn't blocked, has a canonical tag pointing to itself and is linked from other pages.${pagesList(notIndexed)}`,
    detail: v ? `${v.sitemapsSubmitted ? `${v.sitemapsSubmitted} sitemap(s) submitted${v.sitemapErrors ? `, ${v.sitemapErrors} with errors` : ""}` : "No sitemap submitted to Google"}. ${v.keyPages.length ? `${v.keyPages.length - notIndexed.length} of ${v.keyPages.length} key pages indexed.` : ""}`.trim() : "",
    pages: notIndexed,
    recheck: "none",
  });

  // ---------------- Content & local (10)
  add({
    id: "thin",
    part: "content",
    title: "Add more words to thin pages",
    points: 2,
    score: crawled ? frac((p) => p.words >= 250) : null,
    effort: "big",
    why: "Pages with very little text rarely rank. Google wants pages that properly answer what people search for.",
    fix: "Expand these pages to at least 250–300 useful words each: what's offered, who it's for, prices or how it works, and common questions. Keep the existing wording and tone." + pagesList(failing((p) => p.words >= 250)),
    detail: `${ok.filter((p) => p.words < 250).length} of ${n} pages have under 250 words.`,
    pages: failing((p) => p.words >= 250),
    recheck: "pages",
  });
  add({
    id: "internal-links",
    part: "content",
    title: "Link pages to each other",
    points: 1,
    score: crawled ? frac((p) => p.internalLinks >= 3) : null,
    effort: "medium",
    why: "Links between pages help Google find them and understand which matter most.",
    fix: "Add helpful links from these pages to at least three other relevant pages on the site (in the text, not only the menu)." + pagesList(failing((p) => p.internalLinks >= 3)),
    detail: `${ok.filter((p) => p.internalLinks < 3).length} of ${n} pages link to fewer than three others.`,
    pages: failing((p) => p.internalLinks >= 3),
    recheck: "pages",
  });
  const ogScore = (p: PageFacts) => (Number(p.og.title) + Number(p.og.description) + Number(p.og.image)) / 3;
  add({
    id: "social-tags",
    part: "content",
    title: "Add social sharing tags",
    points: 2,
    score: crawled ? ok.reduce((a, p) => a + ogScore(p), 0) / n : null,
    effort: "quick",
    why: "Open Graph tags control the picture and text shown when someone shares the site on social media or WhatsApp.",
    fix: "Add Open Graph tags (og:title, og:description, og:image with a 1200×630 image) and twitter:card to every page (in Next.js, the openGraph and twitter page metadata)." + pagesList(failing((p) => ogScore(p) === 1)),
    detail: `${ok.filter((p) => ogScore(p) < 1).length} of ${n} pages are missing some.`,
    pages: failing((p) => ogScore(p) === 1),
    recheck: "pages",
  });
  const types = [...new Set(ok.flatMap((p) => p.jsonld.types))];
  const invalid = ok.filter((p) => p.jsonld.invalid > 0).map((p) => p.url);
  const rightType = types.some((t) => BUSINESS.test(t));
  add({
    id: "schema",
    part: "content",
    title: invalid.length ? "Fix broken structured data" : "Add business structured data",
    points: 2,
    score: crawled ? (rightType ? (invalid.length ? 0.5 : 1) : types.length ? 0.5 : 0) * 1 : null,
    effort: "quick",
    why: "Structured data (JSON-LD) tells Google the business's name, type, address, phone and opening hours, which helps it show in local results.",
    fix: "Add valid JSON-LD structured data to the home page describing the business with the most specific type that fits (e.g. JewelryStore, LocalBusiness or NGO), including name, url, logo, telephone, address, opening hours and sameAs links to its social profiles and Google Business Profile." + (invalid.length ? `\n\nThese pages have JSON-LD that isn't valid JSON:${pagesList(invalid)}` : ""),
    detail: types.length ? `Found: ${types.slice(0, 6).join(", ")}${invalid.length ? `; ${invalid.length} page(s) with broken JSON-LD` : ""}.` : "None found.",
    pages: invalid,
    recheck: invalid.length ? "pages" : "site",
  });
  const phones = [...new Set(ok.flatMap((p) => p.phones))];
  const address = ok.some((p) => p.hasAddress);
  add({
    id: "nap",
    part: "content",
    title: phones.length > 1 ? "Use one phone number everywhere" : "Show the business's phone and address",
    points: 2,
    score: crawled ? (phones.length === 1 ? 0.5 : phones.length > 1 ? 0.25 : 0) + (address ? 0.5 : 0) : null,
    effort: "quick",
    why: "Google checks that the business name, address and phone match everywhere. Mismatches make it trust the listing less.",
    fix: `Show the business name, full address and one phone number (as a tap-to-call tel: link) in the footer of every page, written exactly the same as on the Google Business Profile, and use the same details in the JSON-LD.${phones.length > 1 ? `\n\nNumbers found: ${phones.join(", ")}` : ""}`,
    detail: `${phones.length ? `${phones.length} phone number${phones.length === 1 ? "" : "s"}` : "No phone number"} found; ${address ? "address found" : "no address found"}.`,
    pages: [],
    recheck: "site",
  });
  add({
    id: "gbp",
    part: "content",
    title: "Link to the Google Business Profile",
    points: 1,
    score: crawled ? (ok.some((p) => p.gbp) ? 1 : 0) : null,
    effort: "quick",
    why: "Linking the site and the Google Business Profile together helps both appear in local search and on Google Maps.",
    fix: "Add a link to the business's Google Business Profile (its Google Maps 'Share' link) in the footer or contact page, and add it to the JSON-LD sameAs list. Ask me for the link if you don't have it.",
    detail: ok.some((p) => p.gbp) ? "Linked." : "No link found.",
    pages: [],
    recheck: "site",
  });

  // ---------------- Totals
  const parts: PartScore[] = PARTS.map((p) => {
    const mine = checks.filter((c) => c.part === p.id && c.measured);
    return { ...p, earned: r1(mine.reduce((a, c) => a + c.earned, 0)), max: mine.reduce((a, c) => a + c.points, 0), measured: mine.length > 0 };
  });
  const max = parts.reduce((a, p) => a + p.max, 0);
  const got = parts.reduce((a, p) => a + p.earned, 0);
  const total = max > 0 ? Math.round((got / max) * 100) : null;
  return { score: total, level: total === null ? null : levelOf(total), parts, checks };
}

/** Every check that lost points, with the score it would add, best value first. */
export function actions(result: Pick<ScoreResult, "checks">): Action[] {
  const max = result.checks.filter((c) => c.measured).reduce((a, c) => a + c.points, 0) || 100;
  return result.checks
    .filter((c) => c.measured && c.points - c.earned >= 0.05)
    .map((c) => ({ ...c, gain: r1(((c.points - c.earned) * 100) / max) }))
    .sort((a, b) => b.gain / EFFORT_COST[b.effort] - a.gain / EFFORT_COST[a.effort] || b.gain - a.gain);
}
