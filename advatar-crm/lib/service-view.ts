/**
 * "Your service" (0080): what a client sees about everything we
 * deliver for them. No prices in the list itself: not per line, not
 * per area. Since 0084 the page can end with what they pay, worked out
 * on the server (`ServicePrice`), only when the team switches it on.
 *
 * It's one small JSON document (`Deliverables`), made from a proposal
 * or a template (the package they're on, plus any extras), or typed in
 * by the team, and editable line by line. The same view is shown to
 * the client and, as a preview, to the team.
 *
 * Pure functions only, safe for the browser.
 */

import { GROUPS, ICONS, PACKAGE_IDS, type Choice, type IconName, type Media, type PackageId, type Point, type ProposalContent } from "./proposals/content";
import { cleanChoice, clampQty, emptyAddOn, enabledPackages, extraKey, money, pct, slidesFor, totals } from "./proposals/pricing";

export type ItemTag = "extra" | "one-off" | null;

export interface ServiceItem {
  id: string;
  /** What it is, e.g. "Video editing". */
  label: string;
  /** How much, in words: "16 hours a month · we expect 20–25 videos". */
  detail: string;
  tag: ItemTag;
}

export interface ServiceSection {
  id: string;
  /** The heading it sits under, e.g. "High Quality Visuals". */
  group: string;
  title: string;
  icon: IconName;
  items: ServiceItem[];
  note: string;
  /**
   * Pictures or videos for this area, added by the team (0084). When
   * empty, the area uses the pictures from the proposal it came from,
   * or icon artwork.
   */
  media?: Media[];
}

export interface Deliverables {
  v: 1;
  /** The package name, e.g. "Growth". */
  name: string;
  tagline: string;
  /** YYYY-MM-DD, or "" when not known. */
  startedOn: string;
  sections: ServiceSection[];
  /** A line under everything, e.g. what isn't included. */
  note: string;
}

export const GROUP_LABELS: string[] = [...GROUPS.map((g) => g.label), "Other"];

export const LIMITS = { name: 80, tagline: 200, title: 100, group: 60, label: 120, detail: 200, note: 600, sections: 30, items: 30, media: 6, url: 600, caption: 100 };

/** A picture or video link the client's browser may load: https only. */
export const MEDIA_URL = /^https:\/\/[^\s"'<>`]+$/i;

export function emptyDeliverables(): Deliverables {
  return { v: 1, name: "", tagline: "", startedOn: "", sections: [], note: "" };
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function plural(word: string, n: number) {
  if (n === 1) return word;
  return /s$/.test(word) ? word : word + "s";
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** "16 hours", "8 videos (2 hours each)", "2 half-day shoots". Never a price. */
export function amountText(mode: "hours" | "fixed", qty: number, unit: number, unitLabel: string): string {
  const label = (unitLabel || "").trim() || (mode === "hours" ? "hour" : "item");
  if (mode === "hours" && label === "hour" && unit === 1) return `${num(qty)} ${plural("hour", qty)}`;
  if (mode === "hours") return `${num(qty)} ${plural(label, qty)} (${num(unit)} ${plural("hour", unit)} each)`;
  return `${num(qty)} ${plural(label, qty)}`;
}

/** Anything that looks like money, so a price can't slip through to the client. */
export const MONEY = /[£$€]\s?\d|\d\s?(?:gbp|usd|eur)\b/i;

/** The packages a proposal or template offers, for choosing which one the client is on. */
export function packagesOf(content: ProposalContent): { id: PackageId; name: string }[] {
  return enabledPackages(content).map((p) => ({ id: p.id, name: p.name }));
}

/**
 * The deliverables for one package of a proposal or template, with the
 * extras the client chose. Topic slides give the headings; priced
 * slides give the sections, one line per item. Ad budgets and every
 * price are left out.
 */
export function fromProposal(content: ProposalContent, raw: Partial<Choice> | null | undefined, startedOn = ""): Deliverables {
  const choice = cleanChoice(content, raw);
  const pkg = content.packages.find((p) => p.id === choice.package);
  const groupLabel = (g: string) => GROUPS.find((x) => x.id === g)?.label ?? "Other";
  const sections: ServiceSection[] = [];
  for (const s of slidesFor(content, choice.package)) {
    if (s.kind !== "priced" || emptyAddOn(s, choice.package, choice.extras)) continue;
    const items: ServiceItem[] = [];
    for (const l of s.lines) {
      const qty = l.qty[choice.package] ?? 0;
      if (!(qty > 0)) continue;
      const expect = l.expect?.[choice.package]?.trim();
      const amount = amountText(l.mode, qty, l.unit, l.unitLabel) + (l.oneOff ? "" : " a month");
      items.push({ id: l.id || newId(), label: l.label, detail: expect ? `${amount} · we expect ${expect}` : amount, tag: l.oneOff ? "one-off" : null });
    }
    for (const x of s.extras) {
      const qty = clampQty(choice.extras[extraKey(s, x)], x.max);
      if (!(qty > 0)) continue;
      items.push({ id: `x-${x.id || newId()}`, label: x.label, detail: amountText(x.mode, qty, x.unit, x.unitLabel) + (x.oneOff ? "" : " a month"), tag: x.oneOff ? "one-off" : "extra" });
    }
    if (!items.length) continue;
    const note = (s.note ?? "").trim();
    sections.push({
      id: s.id || newId(),
      group: groupLabel(s.group),
      title: (s.title || s.short || "").trim().slice(0, LIMITS.title) || groupLabel(s.group),
      icon: s.points.find((p) => ICONS.includes(p.icon))?.icon ?? "check",
      items: items.map(cut),
      note: MONEY.test(note) ? "" : note.slice(0, LIMITS.note),
    });
  }
  return {
    v: 1,
    name: (pkg?.name ?? choice.package).slice(0, LIMITS.name),
    tagline: (pkg?.tagline ?? "").trim().slice(0, LIMITS.tagline),
    startedOn: /^\d{4}-\d{2}-\d{2}$/.test(startedOn) ? startedOn : "",
    sections,
    note: "",
  };
}

function cut(i: ServiceItem): ServiceItem {
  return { ...i, label: i.label.slice(0, LIMITS.label), detail: i.detail.slice(0, LIMITS.detail) };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * Checks what the team saved (or what's stored) and returns a tidy
 * copy, or a plain-words problem. Empty lines and sections are dropped.
 * A price typed into any field is refused, because the client must
 * never see one here.
 */
export function cleanDeliverables(raw: unknown): { ok: true; value: Deliverables } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Nothing to save." };
  const r = raw as Record<string, unknown>;
  const name = str(r.name);
  if (!name) return { ok: false, error: "Give the package a name (e.g. Growth, or Social media management)." };
  if (name.length > LIMITS.name) return { ok: false, error: `Keep the name under ${LIMITS.name} characters.` };
  const tagline = str(r.tagline);
  if (tagline.length > LIMITS.tagline) return { ok: false, error: `Keep the line under the name under ${LIMITS.tagline} characters.` };
  const startedOn = str(r.startedOn);
  if (startedOn && !/^\d{4}-\d{2}-\d{2}$/.test(startedOn)) return { ok: false, error: "The start date doesn't look right." };
  const note = str(r.note);
  if (note.length > LIMITS.note) return { ok: false, error: `Keep the note at the bottom under ${LIMITS.note} characters.` };

  const rawSections = Array.isArray(r.sections) ? r.sections : [];
  const sections: ServiceSection[] = [];
  for (const rs of rawSections) {
    if (!rs || typeof rs !== "object") continue;
    const s = rs as Record<string, unknown>;
    const items: ServiceItem[] = [];
    for (const ri of Array.isArray(s.items) ? s.items : []) {
      if (!ri || typeof ri !== "object") continue;
      const i = ri as Record<string, unknown>;
      const label = str(i.label);
      const detail = str(i.detail);
      if (!label && !detail) continue;
      if (!label) return { ok: false, error: `A line in "${str(s.title) || "a section"}" has an amount but no name.` };
      if (label.length > LIMITS.label || detail.length > LIMITS.detail) return { ok: false, error: `"${label.slice(0, 40)}" is too long. Keep names under ${LIMITS.label} and amounts under ${LIMITS.detail} characters.` };
      const tag: ItemTag = i.tag === "extra" || i.tag === "one-off" ? i.tag : null;
      items.push({ id: str(i.id).slice(0, 40) || newId(), label, detail, tag });
    }
    const title = str(s.title);
    if (!title && !items.length) continue;
    if (!title) return { ok: false, error: "Every section needs a heading." };
    if (!items.length) return { ok: false, error: `"${title}" has nothing in it. Add a line or remove the section.` };
    if (title.length > LIMITS.title) return { ok: false, error: `Keep the heading "${title.slice(0, 40)}…" under ${LIMITS.title} characters.` };
    if (items.length > LIMITS.items) return { ok: false, error: `"${title}" has more than ${LIMITS.items} lines.` };
    const group = str(s.group).slice(0, LIMITS.group) || "Other";
    const sNote = str(s.note);
    if (sNote.length > LIMITS.note) return { ok: false, error: `Keep the note under "${title}" under ${LIMITS.note} characters.` };
    const icon = ICONS.includes(s.icon as IconName) ? (s.icon as IconName) : "check";
    const media: Media[] = [];
    for (const rm of Array.isArray(s.media) ? s.media : []) {
      if (!rm || typeof rm !== "object") continue;
      const m = rm as Record<string, unknown>;
      const url = str(m.url);
      const caption = str(m.caption);
      if (!url) continue;
      if (url.length > LIMITS.url || !MEDIA_URL.test(url)) return { ok: false, error: `A picture or video link under "${title}" doesn't look right. Paste the full link, starting with https://` };
      if (caption.length > LIMITS.caption) return { ok: false, error: `Keep picture captions under ${LIMITS.caption} characters.` };
      media.push({ url, caption });
    }
    if (media.length > LIMITS.media) return { ok: false, error: `Keep it to ${LIMITS.media} pictures or videos under "${title}".` };
    const sec: ServiceSection = { id: str(s.id).slice(0, 40) || newId(), group, title, icon, items, note: sNote };
    if (media.length) sec.media = media;
    sections.push(sec);
  }
  if (!sections.length) return { ok: false, error: "Add at least one section with something in it." };
  if (sections.length > LIMITS.sections) return { ok: false, error: `Keep it to ${LIMITS.sections} sections or fewer.` };

  const texts = [name, tagline, note, ...sections.flatMap((s) => [s.title, s.group, s.note, ...s.items.flatMap((i) => [i.label, i.detail]), ...(s.media ?? []).map((m) => m.caption)])];
  const priced = texts.find((t) => MONEY.test(t));
  if (priced) return { ok: false, error: `Prices aren't shown on this page. Take the price out of "${priced.slice(0, 60)}".` };

  return { ok: true, value: { v: 1, name, tagline, startedOn, sections, note } };
}

/** Reads a stored document without throwing: null when it isn't usable. */
export function readDeliverables(raw: unknown): Deliverables | null {
  const r = cleanDeliverables(raw);
  return r.ok ? r.value : null;
}

/** Sections under their headings, in the order they first appear. */
export function grouped(d: Deliverables): { group: string; sections: ServiceSection[] }[] {
  const out: { group: string; sections: ServiceSection[] }[] = [];
  for (const s of d.sections) {
    const g = out.find((x) => x.group === s.group);
    if (g) g.sections.push(s);
    else out.push({ group: s.group, sections: [s] });
  }
  return out;
}

export function itemCount(d: Deliverables): number {
  return d.sections.reduce((a, s) => a + s.items.length, 0);
}

/** "12 May 2026" from YYYY-MM-DD. */
export function prettyDate(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function isPackageId(v: unknown): v is PackageId {
  return typeof v === "string" && (PACKAGE_IDS as string[]).includes(v);
}

// ---------------------------------------------------------------------
// The proposal look (0084)
// ---------------------------------------------------------------------

/** The proposal's own words and pictures for one area. */
export interface StoryPart {
  kicker: string;
  headlines: string[];
  points: Point[];
  media: Media[];
}

/** The proposal's opening page for a heading ("High Quality Visuals"). */
export interface StoryChapter extends StoryPart {
  title: string;
}

export interface ServiceStory {
  /** By section id (the proposal's page id). */
  parts: Record<string, StoryPart>;
  /** By heading, as the sections name it. */
  chapters: Record<string, StoryChapter>;
}

export function emptyStory(): ServiceStory {
  return { parts: {}, chapters: {} };
}

/** Text the client may read here: never anything that looks like a price. */
const safeText = (t: unknown, max: number) => (typeof t === "string" && !MONEY.test(t) ? t.trim().slice(0, max) : "");

function safeMedia(list: unknown): Media[] {
  if (!Array.isArray(list)) return [];
  const out: Media[] = [];
  for (const m of list) {
    const url = typeof m?.url === "string" ? m.url.trim() : "";
    if (!url || url.length > LIMITS.url || !MEDIA_URL.test(url)) continue;
    out.push({ url, caption: safeText(m.caption, LIMITS.caption) });
  }
  return out.slice(0, LIMITS.media);
}

function safePoints(list: unknown): Point[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p) => p && ICONS.includes(p.icon) && safeText(p.label, 80))
    .map((p) => ({ icon: p.icon as IconName, label: safeText(p.label, 80) }))
    .slice(0, 8);
}

function safeLines(list: unknown, n: number): string[] {
  return (Array.isArray(list) ? list : []).map((h) => safeText(h, 240)).filter(Boolean).slice(0, n);
}

/**
 * The words, tiles and pictures of the proposal (or template) the
 * service came from, matched to each area by its page id, plus the
 * opening page of each heading. Prices, empty picture boxes and any
 * link that isn't https are left out. A typed-in service, or an area
 * the team added, has no match and is drawn with icon artwork instead.
 */
export function storyFrom(content: ProposalContent | null | undefined, d: Deliverables): ServiceStory {
  const out = emptyStory();
  if (!content || !Array.isArray(content.slides)) return out;
  const byId = new Map(content.slides.filter((s) => s && s.id).map((s) => [s.id, s]));
  for (const sec of d.sections) {
    const sl = byId.get(sec.id);
    if (!sl || sl.kind !== "priced") continue;
    out.parts[sec.id] = { kicker: safeText(sl.kicker, 80), headlines: safeLines(sl.headlines, 4), points: safePoints(sl.points), media: safeMedia(sl.media) };
  }
  const here = new Set(d.sections.map((s) => s.group));
  for (const sl of content.slides) {
    if (!sl?.enabled || sl.kind !== "topic") continue;
    const label = GROUPS.find((g) => g.id === sl.group)?.label;
    if (!label || !here.has(label) || out.chapters[label]) continue;
    out.chapters[label] = {
      kicker: safeText(sl.kicker, 80),
      title: safeText(sl.title, 140),
      headlines: safeLines(sl.headlines, 4),
      points: safePoints(sl.points),
      media: safeMedia(sl.media),
    };
  }
  return out;
}

/** The headline amount of an area for its card: "20–25 videos a month". */
export function areaLine(s: ServiceSection): string {
  const first = s.items.find((i) => i.detail.trim());
  if (!first) return `${s.items.length} ${s.items.length === 1 ? "thing" : "things"}`;
  const made = first.detail.match(/we expect (.+)$/i);
  const amount = first.detail.split(" · ")[0];
  return (made ? `${made[1]}${/ a month$/.test(amount) ? " a month" : ""}` : amount).slice(0, 60);
}

/** One row of the price at the end. */
export interface PriceLine {
  label: string;
  value: string;
  /** "was": crossed out. "off": money off. */
  tone?: "was" | "off";
}

/**
 * What the client pays, for the end of "Your service" (0084). Worked
 * out on the server; only sent to the client's page when the team has
 * switched it on.
 */
export interface ServicePrice {
  from: "proposal" | "agreement";
  label: string;
  amount: string;
  /** "a month", "every 3 months", "one-off"; "" when not known. */
  per: string;
  lines: PriceLine[];
  notes: string[];
}

/** From the proposal they paid: their package, extras, plan, discount, tester month and one-offs. */
export function priceFromProposal(content: ProposalContent, raw: Partial<Choice> | null | undefined): ServicePrice | null {
  let choice: Choice;
  let t: ReturnType<typeof totals>;
  try {
    choice = cleanChoice(content, raw);
    t = totals(content, choice);
  } catch {
    return null;
  }
  if (!(t.monthly > 0) && !(t.oneOff > 0)) return null;
  const lines: PriceLine[] = [];
  const notes: string[] = [];
  const monthlyOn = t.monthly > 0;
  if (monthlyOn) {
    if ((!t.tester && t.discountAmount > 0) || t.commission) lines.push({ label: "Before any discount", value: `${money(t.listMonthly)} a month`, tone: "was" });
    if (!t.tester && t.discountAmount > 0) lines.push({ label: `Your discount (${pct(t.discountPct)} off)`, value: `−${money(t.discountAmount)} a month`, tone: "off" });
    if (t.commission) {
      lines.push({ label: `Commission partnership (${pct(t.commission.pricePct)} off)`, value: `−${money(t.commission.ongoing)} a month`, tone: "off" });
      notes.push(`In return, we take ${pct(t.commission.salePct)} of each sale from the leads we bring you directly.${t.commission.note ? ` ${t.commission.note}` : ""}`);
    }
    if (t.tester) lines.push({ label: `Your first month (tester, ${pct(t.discountPct)} off)`, value: money(t.tester.firstMonth) });
    if (choice.plan === "upfront" && !t.tester) {
      lines.push({ label: "Paid 3 months upfront", value: money(t.upfront) });
      notes.push(`Paying upfront saved ${money(t.upfrontSaving)}. After the 3 months it's ${money(t.monthly)} a month.`);
    }
  }
  if (t.oneOff > 0 && monthlyOn) {
    const what = t.slides.filter((s) => s.oneOff > 0).map((s) => s.slide.short || s.slide.title).filter(Boolean).join(", ");
    lines.push({ label: `One-off${what ? `: ${what}` : ""}`, value: money(t.oneOff) });
    notes.push("The one-off is paid once, with the first payment.");
  }
  if (t.budgetTotal > 0) {
    const note = content.adSpend?.enabled ? content.adSpend.note?.trim() : "";
    notes.push(`Suggested ad spend: ${money(t.budgetTotal)} a month. ${note || "Paid by you directly to the platforms (Meta, TikTok, Google), not part of our price."}`);
  }
  return {
    from: "proposal",
    label: monthlyOn ? (t.tester ? "Your monthly price, from month 2" : "Your monthly price") : "Your price",
    amount: money(monthlyOn ? t.monthly : t.oneOff),
    per: monthlyOn ? "a month" : "one-off",
    lines,
    notes,
  };
}

const PER: Record<string, string> = { monthly: "a month", quarterly: "every 3 months", annual: "a year", per_project: "for the project", one_off: "one-off" };

/** From the Payment agreement on the client's Info tab. */
export function priceFromAgreement(amount: unknown, frequency: unknown): ServicePrice | null {
  const n = typeof amount === "number" ? amount : typeof amount === "string" && amount.trim() ? Number(amount) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const per = typeof frequency === "string" ? PER[frequency] ?? "" : "";
  return { from: "agreement", label: "What you pay", amount: money(n), per, lines: [], notes: [] };
}

/** "Video editing, Shoots and 2 more": the areas, for a short line. */
export function areaNames(d: Deliverables, max = 3): string {
  const names = d.sections.map((s) => s.title);
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}
