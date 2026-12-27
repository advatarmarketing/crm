/**
 * Proposals (0057): which slides a package shows, and what it costs.
 *
 * The same functions run in the browser (to show the numbers as the
 * client ticks extras) and on the server (to charge them). The server
 * never trusts a number sent from the page: it recalculates from the
 * saved proposal and the client's choice.
 */

import { GROUPS, NO_APPROVAL_TEXT, PACKAGE_IDS, type Choice, type Extra, type Group, type Line, type PackageId, type ProposalContent, type Slide } from "./content";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function linePrice(line: Pick<Line, "mode" | "unit">, qty: number, rate: number): number {
  if (!(qty > 0)) return 0;
  return round2(line.mode === "hours" ? qty * line.unit * rate : qty * line.unit);
}

/** Is this priced slide part of the package? An add-on page (the Website) is offered in every one. */
function pricedIn(slide: Slide, pkg: PackageId): boolean {
  return slide.enabled && slide.kind === "priced" && (Boolean(slide.addOn) || slide.lines.some((l) => (l.qty[pkg] ?? 0) > 0));
}

/** An add-on page with nothing added: shown to choose from, not part of the plan. */
export function emptyAddOn(slide: Slide, pkg: PackageId, extras: Record<string, number>): boolean {
  return (
    Boolean(slide.addOn) &&
    !slide.lines.some((l) => (l.qty[pkg] ?? 0) > 0) &&
    !slide.extras.some((x) => clampQty(extras[extraKey(slide, x)], x.max) > 0)
  );
}

/**
 * The slides this package shows, in order. Topic slides show when
 * anything they introduce does (the High Quality Visuals one always).
 */
export function slidesFor(content: ProposalContent, pkg: PackageId): Slide[] {
  return content.slides.filter((s) => {
    if (!s.enabled) return false;
    if (s.kind === "priced") return pricedIn(s, pkg);
    if (s.group === "visuals") return true;
    return content.slides.some((o) => o.group === s.group && pricedIn(o, pkg));
  });
}

export function enabledPackages(content: ProposalContent) {
  const on = content.packages.filter((p) => p.enabled && PACKAGE_IDS.includes(p.id));
  return on.length ? on : content.packages.slice(0, 1);
}

export function extraKey(slide: Slide, extra: Extra) {
  return `${slide.id}:${extra.id}`;
}

export interface PricedLine {
  label: string;
  /** e.g. "8 videos x 2 hrs x £35" */
  sum: string;
  price: number;
  extra: boolean;
  /** Charged once, with the first payment, not monthly. */
  oneOff: boolean;
  /** What we expect to make from it, e.g. "20–25 videos". */
  expect?: string;
}

/** "16 hrs × £40, expect 20–25 videos": the sum with what it should make, for text. */
export function lineSumText(l: Pick<PricedLine, "sum" | "expect">): string {
  return l.expect ? `${l.sum}, expect ${l.expect}` : l.sum;
}

export interface SlidePrice {
  slide: Slide;
  lines: PricedLine[];
  /** A month (one-off lines not included). */
  subtotal: number;
  /** Charged once, with the first payment. */
  oneOff: number;
  budget: number | null;
}

export interface Totals {
  slides: SlidePrice[];
  groups: { id: Group; label: string; subtotal: number; oneOff: number; slides: SlidePrice[] }[];
  /**
   * Every month, after any discount and commission reduction: what's
   * charged. With a first month tester, the price from month 2.
   */
  monthly: number;
  /**
   * First month tester: the discounted first month, and how much it saves
   * against a normal month. Null when it isn't a tester (or there's no
   * discount to give).
   */
  tester: { firstMonth: number; saving: number; note: string | null } | null;
  /** A month before any discount or commission (the lines added up). */
  listMonthly: number;
  /** The final-price discount: % off (one decimal) and £ a month. 0 when none. */
  discountPct: number;
  discountAmount: number;
  /**
   * Commission partnership: % off the price, £ a month off, and % of each
   * sale. Null when off. With a tester, `amount` is the first month's and
   * `ongoing` the amount from month 2.
   */
  commission: { pricePct: number; amount: number; ongoing: number; salePct: number; note: string | null } | null;
  /** Charged once, with the first payment (a website build, say). Never discounted. */
  oneOff: number;
  upfront: number;
  upfrontSaving: number;
  /** What's charged now for the chosen plan: the (first) month or 3 months upfront, plus any one-off. */
  dueNow: number;
  budgetTotal: number;
}

export function money(n: number): string {
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return "£" + n.toLocaleString("en-GB", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

function plural(word: string, n: number) {
  if (n === 1) return word;
  return /s$/.test(word) ? word : word + "s";
}

function sumText(mode: "hours" | "fixed", qty: number, unit: number, unitLabel: string, rate: number): string {
  if (mode === "fixed") return `${qty} ${plural(unitLabel, qty)} × ${money(unit)}`;
  if (unitLabel === "hour" && unit === 1) return `${qty} ${plural("hr", qty)} × ${money(rate)}`;
  return `${qty} ${plural(unitLabel, qty)} × ${unit} ${plural("hr", unit)} × ${money(rate)}`;
}

/** The price of one slide for a package, with any extras ticked. */
export function priceSlide(content: ProposalContent, slide: Slide, pkg: PackageId, extras: Record<string, number>): SlidePrice {
  const lines: PricedLine[] = [];
  for (const l of slide.lines) {
    const qty = l.qty[pkg] ?? 0;
    const expect = l.expect?.[pkg]?.trim() || undefined;
    if (qty > 0) lines.push({ label: l.label, sum: sumText(l.mode, qty, l.unit, l.unitLabel, content.rate), price: linePrice(l, qty, content.rate), extra: false, oneOff: Boolean(l.oneOff), expect });
  }
  for (const x of slide.extras) {
    const qty = clampQty(extras[extraKey(slide, x)], x.max);
    if (qty > 0) lines.push({ label: x.label, sum: sumText(x.mode, qty, x.unit, x.unitLabel, content.rate), price: linePrice(x, qty, content.rate), extra: true, oneOff: Boolean(x.oneOff) });
  }
  return {
    slide,
    lines,
    subtotal: round2(lines.filter((l) => !l.oneOff).reduce((a, l) => a + l.price, 0)),
    oneOff: round2(lines.filter((l) => l.oneOff).reduce((a, l) => a + l.price, 0)),
    budget: slide.budget ? slide.budget[pkg] || null : null,
  };
}

export function clampQty(v: unknown, max: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, Math.max(0, max));
}

/** A package's monthly price from its lines alone (no extras, no discount). */
export function listPrice(content: ProposalContent, pkg: PackageId): number {
  return round2(
    slidesFor(content, pkg)
      .filter((s) => s.kind === "priced")
      .reduce((a, s) => a + priceSlide(content, s, pkg, {}).subtotal, 0)
  );
}

/** final ÷ list for the package, when a lower final price is set; 1 otherwise. */
export function discountFactor(content: ProposalContent, pkg: PackageId): number {
  const final = content.finalPrice?.[pkg];
  if (final == null || !(final >= 0)) return 1;
  const list = listPrice(content, pkg);
  if (!(list > 0) || final >= list) return 1;
  return final / list;
}

export function totals(content: ProposalContent, choice: Choice): Totals {
  // An add-on page the client added nothing from isn't part of the plan.
  const slides = slidesFor(content, choice.package)
    .filter((s) => s.kind === "priced" && !emptyAddOn(s, choice.package, choice.extras))
    .map((s) => priceSlide(content, s, choice.package, choice.extras));
  const listMonthly = round2(slides.reduce((a, s) => a + s.subtotal, 0));
  const oneOff = round2(slides.reduce((a, s) => a + s.oneOff, 0));
  // The final price set for this package, as a fraction of its list
  // price, comes off the whole month (extras included); then any
  // commission partnership reduction.
  const factor = discountFactor(content, choice.package);
  const discountAmount = round2(listMonthly * (1 - factor));
  const afterDiscount = round2(listMonthly - discountAmount);
  const com = content.commission?.enabled ? content.commission : null;
  const comPct = com ? Math.min(Math.max(com.pricePct, 0), 90) : 0;
  const commissionAmount = round2((afterDiscount * comPct) / 100);
  const discounted = round2(afterDiscount - commissionAmount);
  // A first month tester gets the discount for month 1 only; from month
  // 2 it's the list price (less any commission reduction).
  const testerOn = Boolean(content.tester?.enabled) && discountAmount > 0;
  const ongoingCommission = testerOn ? round2((listMonthly * comPct) / 100) : commissionAmount;
  const monthly = testerOn ? round2(listMonthly - ongoingCommission) : discounted;
  const discount = Math.min(Math.max(content.discountPct, 0), 90) / 100;
  const upfront = Math.round(monthly * 3 * (1 - discount) * 100) / 100;
  return {
    slides,
    groups: GROUPS.map((g) => {
      const mine = slides.filter((s) => s.slide.group === g.id);
      return { id: g.id, label: g.label, slides: mine, subtotal: round2(mine.reduce((a, s) => a + s.subtotal, 0)), oneOff: round2(mine.reduce((a, s) => a + s.oneOff, 0)) };
    }),
    monthly,
    tester: testerOn ? { firstMonth: discounted, saving: round2(monthly - discounted), note: content.tester?.note?.trim() || null } : null,
    listMonthly,
    discountPct: Math.round((1 - factor) * 1000) / 10,
    discountAmount,
    commission: com ? { pricePct: comPct, amount: commissionAmount, ongoing: ongoingCommission, salePct: Math.min(Math.max(com.salePct, 0), 100), note: com.note?.trim() || null } : null,
    oneOff,
    upfront,
    upfrontSaving: round2(monthly * 3 - upfront),
    dueNow: round2((choice.plan === "upfront" && !testerOn ? upfront : testerOn ? discounted : monthly) + oneOff),
    budgetTotal: adSpendFor(content, choice.package) ?? slides.reduce((a, s) => a + (s.budget ?? 0), 0),
  };
}

/**
 * The ad spend shown at the end for a package. 0 when the setting is
 * switched off (nothing shown at the end). Null only for proposals made
 * before the setting existed: those still add up the ads pages' budgets.
 */
export function adSpendFor(content: ProposalContent, pkg: PackageId): number | null {
  if (!content.adSpend) return null;
  if (!content.adSpend.enabled) return 0;
  const n = Number(content.adSpend.amount?.[pkg] ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Only the extras that exist on slides this package shows, within their limits. */
export function cleanChoice(content: ProposalContent, raw: Partial<Choice> | null | undefined): Choice {
  const pkgs = enabledPackages(content).map((p) => p.id);
  const pkg = raw?.package && pkgs.includes(raw.package) ? raw.package : pkgs.includes(content.defaultPackage) ? content.defaultPackage : pkgs[0];
  const extras: Record<string, number> = {};
  for (const s of slidesFor(content, pkg)) {
    for (const x of s.extras) {
      const k = extraKey(s, x);
      const n = clampQty(raw?.extras?.[k], x.max);
      if (n > 0) extras[k] = n;
    }
  }
  // A first month tester pays monthly: no 3 months upfront.
  return { package: pkg, plan: raw?.plan === "upfront" && !content.tester?.enabled ? "upfront" : "monthly", extras };
}

/** The breakdown as plain text, for the contract and emails. */
export function breakdownText(t: Totals): string {
  return t.slides
    .map(
      (s) =>
        `- ${s.slide.title}: ${slideTotalText(s)}\n${s.lines.map((l) => `    ${l.label} (${lineSumText(l)}) ${money(l.price)}${l.oneOff ? " one-off" : ""}`).join("\n")}`
    )
    .join("\n");
}

/** "£300 a month", "£1,200 one-off", or both. */
export function slideTotalText(s: Pick<SlidePrice, "subtotal" | "oneOff">): string {
  const parts = [];
  if (s.subtotal > 0 || s.oneOff === 0) parts.push(`${money(s.subtotal)} a month`);
  if (s.oneOff > 0) parts.push(`${money(s.oneOff)} one-off`);
  return parts.join(" + ");
}

/** The one-off part of the plan, as a sentence; empty when there isn't one. */
export function oneOffText(t: Totals): string {
  if (!(t.oneOff > 0)) return "";
  const what = t.slides.filter((s) => s.oneOff > 0).map((s) => s.slide.short || s.slide.title).join(", ");
  return `Plus a one-off ${money(t.oneOff)}${what ? ` (${what})` : ""}, paid with the first payment.`;
}

/** The discount and commission, as sentences; empty when neither. */
export function adjustText(t: Totals): string {
  const out: string[] = [];
  if (t.tester)
    out.push(
      `First month tester: ${pct(t.discountPct)} off the first month only (${money(t.discountAmount)} off the list price of ${money(t.listMonthly)}).${t.tester.note ? ` ${t.tester.note}` : ""}`
    );
  else if (t.discountAmount > 0) out.push(`Includes a ${pct(t.discountPct)} discount: ${money(t.discountAmount)} a month off the list price of ${money(t.listMonthly)} a month.`);
  if (t.commission)
    out.push(
      `Commission partnership: the monthly price is reduced by ${pct(t.commission.pricePct)} (${money(t.commission.ongoing)} a month). In return Advatar receives ${pct(t.commission.salePct)} of the value of each sale from leads Advatar brings in directly.${t.commission.note ? ` ${t.commission.note}` : ""}`
    );
  return out.join(" ");
}

export const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

export function planText(content: ProposalContent, t: Totals, plan: Choice["plan"]): string {
  const adjust = adjustText(t);
  const base0 =
    plan === "upfront"
      ? `Paid upfront for 3 months: ${money(t.upfront)} (${content.discountPct}% off ${money(t.monthly * 3)}). After 3 months it continues at ${money(t.monthly)} a month unless either side gives notice.`
      : t.tester
        ? `Paid monthly: ${money(t.tester.firstMonth)} for the first month (first month tester), then ${money(t.monthly)} a month.`
        : `Paid monthly: ${money(t.monthly)} a month.`;
  const base = adjust ? `${base0} ${adjust}` : base0;
  const once = oneOffText(t);
  return once ? `${base} ${once} First payment: ${money(t.dueNow)}.` : base;
}

/** Fills {{placeholders}}. Unknown ones are left as they are. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (k in values ? values[k] : m));
}

/** The agreement's APPROVALS heading and the words under it, up to the next empty line. */
export const APPROVALS = /^((?:\d+\.\s*)?APPROVALS?)[ \t]*\r?\n(?:(?!\r?\n[ \t]*\r?\n)[\s\S])*/im;

export function contractText(
  content: ProposalContent,
  choice: Choice,
  who: { business: string; contact: string | null; email: string | null },
  when = new Date()
): string {
  const t = totals(content, choice);
  const pkg = content.packages.find((p) => p.id === choice.package)?.name ?? choice.package;
  // The APPROVALS paragraph follows what they're buying (0090).
  const contract =
    content.approvals?.[choice.package] === false ? content.contract.replace(APPROVALS, (_, head: string) => `${head}\n${NO_APPROVAL_TEXT}`) : content.contract;
  return fill(contract, {
    business: who.business,
    contact: who.contact || who.business,
    email: who.email || "email to be confirmed",
    date: when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    package: pkg,
    breakdown: breakdownText(t),
    monthly: money(t.monthly),
    total: money(t.dueNow),
    plan: planText(content, t, choice.plan),
  });
}
