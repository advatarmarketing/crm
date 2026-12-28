/** Finds what a spoken name could mean. Speech-to-text mishears, so a letter or two out still counts. */
const SKIP = new Set(["the", "a", "an", "video", "videos", "reel", "post", "shoot", "shoots", "filming", "call", "calls", "meeting", "meetings", "one", "client", "lead", "called", "their", "his", "her", "our", "my", "for", "with", "of", "to", "step", "todo", "task", "and", "at", "on", "ltd", "limited", "s", "that", "this", "about", "todos", "appointment", "event", "day"]);
const TIMES = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|today|tomorrow|yesterday|next|last|week|weeks|month|january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|\d+(st|nd|rd|th|am|pm)?)$/;

export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’']s\b/g, "").replace(/[’']/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
export const words = (s: string, times = false) => plain(s).split(" ").filter((w) => w && !SKIP.has(w) && (times || !TIMES.test(w)));

function far(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const like = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.replace(/(ies|es|s)$/, "") === b.replace(/(ies|es|s)$/, "") || far(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : 1)));

/** Everything the words fit. One result means it's clear. An exact name beats a longer one that contains it. */
export function fits<T>(said: string | null | undefined, list: T[], nameOf: (x: T) => (string | null | undefined)[]): T[] {
  const want = words(said ?? "");
  if (!want.length) return [];
  const names = list.map((x) => ({ x, names: nameOf(x).filter((n): n is string => Boolean(n)) }));
  const exact = names.filter((r) => r.names.some((n) => plain(n) === plain(said!)));
  if (exact.length) return exact.map((r) => r.x);
  const all = names.filter((r) => r.names.some((n) => { const have = plain(n).split(" "); return want.every((w) => have.some((h) => like(w, h))); }));
  if (all.length < 2) return all.map((r) => r.x);
  // "Bright Smiles" said as "bright smile": every word of one name was said, and only that one.
  const whole = all.filter((r) => r.names.some((n) => plain(n).split(" ").filter((w) => !/^(the|a|an|and|of|ltd|limited)$/.test(w)).length === want.length));
  return (whole.length === 1 ? whole : all).map((r) => r.x);
}
