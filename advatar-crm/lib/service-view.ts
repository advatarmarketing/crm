/**
 * "Your service" (0080): what a client sees about everything we
 * deliver for them. No prices, ever: not per line, not a total.
 *
 * It's one small JSON document (`Deliverables`), made from a proposal
 * or a template (the package they're on, plus any extras), or typed in
 * by the team, and editable line by line. The same view is shown to
 * the client and, as a preview, to the team.
 *
 * Pure functions only, safe for the browser.
 */

import { GROUPS, ICONS, PACKAGE_IDS, type Choice, type IconName, type PackageId, type ProposalContent } from "./proposals/content";
import { cleanChoice, clampQty, emptyAddOn, enabledPackages, extraKey, slidesFor } from "./proposals/pricing";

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

export const LIMITS = { name: 80, tagline: 200, title: 100, group: 60, label: 120, detail: 200, note: 600, sections: 30, items: 30 };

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
    sections.push({ id: str(s.id).slice(0, 40) || newId(), group, title, icon, items, note: sNote });
  }
  if (!sections.length) return { ok: false, error: "Add at least one section with something in it." };
  if (sections.length > LIMITS.sections) return { ok: false, error: `Keep it to ${LIMITS.sections} sections or fewer.` };

  const texts = [name, tagline, note, ...sections.flatMap((s) => [s.title, s.group, s.note, ...s.items.flatMap((i) => [i.label, i.detail])])];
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
