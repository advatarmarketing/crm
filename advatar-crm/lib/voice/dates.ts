/**
 * Works out the day someone meant, in UK time. Normal code, not the AI: "next Friday" always
 * comes out the same way, and when it could mean two days it says so instead of picking one.
 */
import { addDays } from "@/lib/videos";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, "a couple of": 2 };
const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, "twenty first": 21, "twenty second": 22, "twenty third": 23, "twenty fourth": 24, "twenty fifth": 25, "twenty sixth": 26, "twenty seventh": 27, "twenty eighth": 28, "twenty ninth": 29, thirtieth: 30, "thirty first": 31 };

export type When = { date: string } | { either: string[] } | null;

/** 1 is Monday, 7 is Sunday. */
export const weekday = (key: string) => ((new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const monday = (key: string) => addDays(key, 1 - weekday(key));
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const wordOf = (list: string[]) => list.map((w) => `${w}|${w.slice(0, 3)}${w === "september" ? "|sept" : w === "tuesday" ? "|tues" : w === "thursday" ? "|thurs|thur" : ""}`).join("|");
const indexOf = (list: string[], w: string) => list.findIndex((x) => x.startsWith(w.slice(0, 3)));

/** Today in the UK. */
export const ukDay = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);
export const ukTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** A UK day and time as a moment, right in summer and winter. */
export function ukMoment(day: string, time: string): string {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const shown = Date.parse(`${ukDay(new Date(guess))}T${ukTime(new Date(guess).toISOString())}:00Z`);
  return new Date(guess - (shown - guess)).toISOString();
}

export function whenFrom(said: string | null | undefined, today: string): When {
  const t = ` ${(said ?? "").toLowerCase().replace(/[’']/g, "").replace(/[.,!?]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim()} `;
  if (!t.trim()) return null;
  const has = (r: RegExp) => t.match(r);
  if (has(/ the day after tomorrow | day after tomorrow /)) return { date: addDays(today, 2) };
  let m = has(/ (?:a|one) week (?:from )?(?:on )?(today|tomorrow) /) ?? has(/ (today|tomorrow) week /);
  if (m) return { date: addDays(today, m[1] === "today" ? 7 : 8) };
  if (has(/ (today|tonight|this (morning|afternoon|evening)) /)) return { date: today };
  if (has(/ tomorrow /)) return { date: addDays(today, 1) };
  if (has(/ yesterday /)) return { date: addDays(today, -1) };
  m = has(/ in (\d{1,2}|a couple of|a|an|one|two|three|four|five|six|seven|eight|nine|ten) (day|week)s?(?: time)? /);
  if (m) return { date: addDays(today, (NUMBER[m[1]] ?? Number(m[1])) * (m[2] === "week" ? 7 : 1)) };
  if (has(/ end of (?:the|this) month /)) {
    const [y, mo] = today.split("-").map(Number);
    return { date: new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10) };
  }

  // Days with a name of their own. "Good Friday" isn't this Friday.
  const y0 = Number(today.slice(0, 4));
  const named = (at: (y: number) => string) => { const c = [y0, y0 + 1].map(at).find((x) => x >= today); return c ? { date: c } : null; };
  const easter = (y: number) => [...bankHolidays(y)].find(([, v]) => v === "Good Friday")![0];
  if (has(/ good friday /)) return named(easter);
  if (has(/ easter sunday /)) return named((y) => addDays(easter(y), 2));
  if (has(/ easter monday /)) return named((y) => addDays(easter(y), 3));
  if (has(/ christmas eve /)) return named((y) => ymd(y, 12, 24));
  if (has(/ christmas( day)? /)) return named((y) => ymd(y, 12, 25));
  if (has(/ boxing day /)) return named((y) => ymd(y, 12, 26));
  if (has(/ new years eve /)) return named((y) => ymd(y, 12, 31));
  if (has(/ new years( day)? /)) return named((y) => ymd(y, 1, 1));

  const dayName = has(new RegExp(` (${wordOf(DAYS)}) `));
  const n = dayName ? indexOf(DAYS, dayName[1]) + 1 : 0;

  // A number: the 7th, 7 January, January 7th, 7/1, 7/1/2027.
  let by: string | null = null;
  const words = Object.keys(ORDINAL).sort((a, b) => b.length - a.length).join("|");
  const month = has(new RegExp(` (${wordOf(MONTHS)}) `));
  const slash = has(/ (\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))? /);
  const num = slash ?? has(new RegExp(` (?:the )?(\\d{1,2})(?:st|nd|rd|th) `)) ?? (month ? has(/ (\d{1,2}) /) : null);
  const word = num ? null : has(new RegExp(` (?:the )?(${words}) `));
  const d = num ? Number(num[1]) : word ? ORDINAL[word[1]] : 0;
  // "may" and "first" are ordinary words too, so a month needs a number beside it.
  if (d >= 1 && d <= 31) {
    const mo = slash ? Number(slash[2]) : month ? indexOf(MONTHS, month[1]) + 1 : 0;
    const year = slash?.[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : Number(has(/ (20\d\d) /)?.[1] ?? 0);
    const [ty, tm] = today.split("-").map(Number);
    if (mo > 12) return null;
    for (let i = 0; i < 14 && !by; i++) {
      const y = year || (mo ? ty + i : ty + Math.floor((tm - 1 + i) / 12));
      const c = ymd(y, mo || ((tm - 1 + i) % 12) + 1, d);
      if (isDay(c) && (c >= today || year)) by = c;
      if (year && mo) break;
    }
    if (!by) return null;
    if (n && weekday(by) !== n) {
      // "Friday the 7th" when the 7th is a Thursday.
      const near = [1, 2, 3, 4, 5, 6].flatMap((k) => [addDays(by!, k), addDays(by!, -k)]).filter((x) => x >= today && weekday(x) === n);
      return { either: [by, ...near.slice(0, 1)].sort() };
    }
    return { date: by };
  }

  if (!n) {
    if (has(/ end of (?:the|this) week /)) return { date: addDays(monday(today), weekday(today) > 5 ? 11 : 4) };
    return null;
  }
  const inWeek = (weeks: number) => addDays(monday(today), weeks * 7 + n - 1);
  const coming = addDays(today, (n - weekday(today) + 7) % 7 || 7);
  if (has(/ week after next /)) return { date: inWeek(2) };
  if (has(/ next week /)) return { date: inWeek(1) };
  if (has(/ last | past /)) return { date: addDays(coming, -7 - (weekday(today) === n ? 7 : 0)) };
  if (has(/ (a|one) week (on|from|after) /) || has(new RegExp(` (${wordOf(DAYS)}) week `))) return { date: addDays(coming, 7) };
  if (has(/ next /)) {
    // Said on a Thursday, "next Friday" is tomorrow to some people and in 8 days to others.
    return inWeek(0) > today ? { either: [inWeek(0), inWeek(1)] } : { date: inWeek(1) };
  }
  if (weekday(today) === n) return { either: [today, coming] };
  return { date: coming };
}

/** The bank holidays in England and Wales for a year. One-off extra ones aren't known here. */
export function bankHolidays(year: number): Map<string, string> {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), dy = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = ymd(year, mo, dy);
  const out = new Map<string, string>();
  const first = (month: number) => addDays(ymd(year, month, 1), (8 - weekday(ymd(year, month, 1))) % 7);
  const lastMonday = (month: number) => monday(new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10));
  const shifted = (key: string, name: string) => {
    let x = key;
    while (weekday(x) > 5 || out.has(x)) x = addDays(x, 1);
    out.set(x, name);
  };
  shifted(ymd(year, 1, 1), "New Year's Day");
  out.set(addDays(easter, -2), "Good Friday");
  out.set(addDays(easter, 1), "Easter Monday");
  out.set(first(5), "a bank holiday");
  out.set(lastMonday(5), "a bank holiday");
  out.set(lastMonday(8), "a bank holiday");
  // Christmas on a Sunday: Boxing Day keeps the Monday and Christmas takes the Tuesday.
  if (weekday(ymd(year, 12, 25)) === 7) {
    out.set(ymd(year, 12, 26), "Boxing Day");
    out.set(ymd(year, 12, 27), "Christmas Day's bank holiday");
  } else {
    shifted(ymd(year, 12, 25), "Christmas Day");
    shifted(ymd(year, 12, 26), "Boxing Day");
  }
  return out;
}

/** "Tue 5 Jan", with the year when it isn't this one. */
export function dayWords(key: string, today: string): string {
  const s = new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
  return s.replace(",", "").replace("Sept", "Sep");
}
/** "10am", "2.30pm". */
export function timeWords(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `.${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}
