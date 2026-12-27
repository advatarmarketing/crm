import "server-only";
import { z } from "zod";
import { findQuote, tidyWords, type SaidLine } from "@/lib/sales/ground";
import type { Point } from "./types";

/**
 * The 10-point call score (0091): the same for a practice call and a real
 * one. A point only counts when there's a line in the call that shows it.
 */

export const PointsSchema = z.array(z.object({ n: z.number().describe("The point's number."), got: z.boolean(), why: z.string(), quote: z.string().nullable().describe("The line that shows it, copied word for word.") }));

export const POINTS_RULES = `- points: one entry for every numbered point in <points>. got is true only when a line in the call clearly shows it, and quote is that line, copied word for word. If you're not sure, it's false. why is one short sentence.
- Mark what happened, not how charming it was. Doing it in different words counts. Never give a point because it was asked for.`;

export const pointsText = (points: { title: string; learn: string | null }[]) => `<points>\n${points.map((p, i) => `${i + 1}. ${p.title}${p.learn ? `: ${p.learn}` : ""}`).join("\n")}\n</points>`;

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9£ ]+/g, " ").split(/\s+/).filter(Boolean);
/** The words, or very nearly: a dropped "um" shouldn't cost somebody a point. */
function nearly(quote: string | null, said: SaidLine[]): string | null {
  const exact = findQuote(quote, said);
  if (exact) return exact.quote;
  const q = words(quote ?? "");
  if (q.length < 4) return null;
  for (const l of said) {
    const have = new Set(words(l.text));
    if (q.filter((w) => have.has(w)).length / q.length >= 0.85) return l.text.length > 300 ? `${l.text.slice(0, 300)}…` : l.text;
  }
  return null;
}

/** Talking share is counted, not judged. `share` is null when we can't tell who spoke. */
export function checkPoints(items: { key: string | null; title: string }[], read: z.infer<typeof PointsSchema>, said: SaidLine[], share: number | null): { points: Point[]; score: number } {
  const points = items.map((item, i): Point => {
    if (item.key === "point-8")
      return { t: item.title, got: share !== null && share < 50, why: share === null ? "We can't tell who spoke from a summary." : `You talked for ${share}% of the call.`, quote: null };
    const r = read.find((x) => x.n === i + 1);
    const quote = r?.got ? nearly(r.quote, said) : null;
    return { t: item.title, got: Boolean(quote), why: r ? (r.got && !quote ? "We couldn't find the words for this one in the call." : tidyWords(r.why, 240)) : "This wasn't looked at.", quote };
  });
  return { points, score: points.filter((p) => p.got).length };
}
