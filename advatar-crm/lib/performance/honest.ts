import type { ReportContent } from "./read";
import { compact } from "./index";

/** The plain truth about a month: what we promised against what went out, and whether it was up or down. */
export function honestLines(c: Pick<ReportContent, "month" | "summary">): { down: boolean; lines: string[] } {
  const m = c.month;
  if (!m) return { down: false, lines: [] };
  const lines: string[] = [];
  let down = false;
  if (m.promised) {
    const short = m.promised - m.posted;
    if (short > 0) down = true;
    lines.push(short > 0 ? `We promised ${m.promised} videos and posted ${m.posted}. That's ${short} short.` : m.posted > m.promised ? `We promised ${m.promised} videos and posted ${m.posted}.` : `We posted all ${m.promised} videos we promised.`);
  }
  const now = c.summary.totals.views;
  if (m.last && m.last.views > 0) {
    const p = Math.round(((now - m.last.views) / m.last.views) * 100);
    if (p <= -5) down = true;
    lines.push(Math.abs(p) < 5 ? `Views were about the same as last month: ${compact(now)} against ${compact(m.last.views)}.` : `Views were ${p > 0 ? "up" : "down"} ${Math.abs(p)}% on last month: ${compact(now)} against ${compact(m.last.views)}.`);
  }
  return { down, lines };
}
