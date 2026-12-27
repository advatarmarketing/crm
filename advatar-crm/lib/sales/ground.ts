/**
 * Keeping the AI to what was actually said (0090). These checks are done
 * by us after it answers, not left to it: a line it can't point to in the
 * call is dropped, and so is any number, price or promise nobody made.
 */

export interface SaidLine {
  text: string;
  /** Who it came from, for the person checking. */
  who: "them" | "us" | "call" | "answers" | "notes";
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9£$%']+/g, " ")
    .trim();

/** The line it came from, or null when nobody said it. */
export function findQuote(quote: string | null | undefined, said: SaidLine[]): { quote: string; who: SaidLine["who"] } | null {
  const q = plain(quote ?? "");
  // One short word proves nothing.
  if (q.length < 6 || !q.includes(" ")) return null;
  const has = (l: SaidLine) => ` ${plain(l.text)} `.includes(` ${q} `);
  // Their own words first.
  const hit = said.find((l) => l.who === "them" && has(l)) ?? said.find((l) => l.who === "answers" && has(l)) ?? said.find(has);
  return hit ? { quote: quote!.trim().replace(/\s+/g, " ").slice(0, 400), who: hit.who } : null;
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** Every number in some words: "3,000", "3k" and "three" all count. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(k|m|thousand|million)?\b/gi)) {
    const by = /^(k|thousand)$/i.test(m[1] ?? "") ? 1000 : /^(m|million)$/i.test(m[1] ?? "") ? 1000000 : 1;
    out.add(parseFloat(m[0].replace(/,/g, "")) * by);
  }
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) if (WORDS.indexOf(w) >= 2) out.add(WORDS.indexOf(w));
  return out;
}

const PROMISE = /\b(guarantee\w*|promise\w*|discount\w*|free of charge|for free|cheaper|\d+\s*% off|half price|money back)\b/i;
const PRICE = /[£$€]|\b(pounds|quid|gbp)\b/i;

/**
 * Whether words can go in front of the client: no price, no promise, and
 * no number that wasn't said. `small` lets an idea say "3 things to know".
 */
export function safeWords(text: string, allowed: Set<number>, small = false): boolean {
  if (!text.trim() || PROMISE.test(text) || PRICE.test(text) || /\{\{|\}\}/.test(text)) return false;
  return [...numbersIn(text)].every((n) => allowed.has(n) || (small && n <= 10));
}

/** Our writing never uses long dashes. */
export const tidyWords = (s: string, max: number) => {
  const t = s.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max).replace(/\s+\S*$/, "").replace(/[,;:]$/, "");
};
