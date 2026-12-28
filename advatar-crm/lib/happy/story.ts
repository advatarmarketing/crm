import { compact, loadPerformance, platformLabel, summarise } from "@/lib/performance";
import { followerSpan, loadGrowth } from "@/lib/performance/growth";
import { answersByField, type Answers } from "@/lib/sales/types";
import { numbersIn } from "@/lib/sales/ground";
import type { StoryContent, StoryFact } from "./types";

/**
 * The numbers behind a client's story (0095): where they started, what we
 * did and what's changed. Every one is read from the CRM. Anything we don't
 * have is left out, never guessed.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const day = (k: string) => new Date(`${k.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;

export interface StoryFacts {
  name: string;
  contact: string | null;
  facts: StoryFact[];
  draft: StoryContent;
  /** Their own words from calls and scores, to quote. */
  said: string[];
}

export async function loadStoryFacts(db: Db, clientId: string, now = Date.now()): Promise<StoryFacts | null> {
  const { data: c } = await db.from("clients").select("name, contact_name").eq("id", clientId).maybeSingle();
  if (!c) return null;
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const [sys, calls, perf, shoots, scores] = await Promise.all([
    db.from("client_systems").select("signed_on").eq("client_id", clientId).maybeSingle(),
    db.from("sales_calls").select("answers, call").eq("client_id", clientId).in("call", ["discovery", "meeting", "kickoff"]).order("started_at", { ascending: false }).limit(6),
    loadPerformance(db, clientId),
    db.from("schedule_events").select("starts_at, event_categories!inner(name)").eq("client_id", clientId).ilike("event_categories.name", "%shoot%").lt("starts_at", new Date(now).toISOString()).limit(500),
    db.from("client_scores").select("score, words, asked_on").eq("client_id", clientId).order("asked_on", { ascending: false }).limit(12),
  ]);
  const from = (sys.data?.signed_on as string | null) ?? null;
  const since = (d: string | null | undefined) => Boolean(d) && (!from || d!.slice(0, 10) >= from);
  const said = answersByField((calls.data ?? []) as { answers: Answers }[]);
  const growth = await loadGrowth(db, clientId, perf.videos);
  const span = followerSpan(growth.points, from, null, "all", today);
  const { data: posted } = await db.from("content_videos").select("posted_at").eq("client_id", clientId).not("posted_at", "is", null).limit(2000);
  const videos = ((posted ?? []) as { posted_at: string }[]).filter((v) => since(v.posted_at)).length;
  const filmed = ((shoots.data ?? []) as { starts_at: string }[]).filter((e) => since(e.starts_at)).length;
  const sum = summarise(perf.videos, from, null);
  const best = sum.ranked[0];

  const facts: StoryFact[] = [];
  if (from) facts.push({ label: "Working together since", value: day(from) });
  if (videos) facts.push({ label: "Videos posted", value: videos.toLocaleString("en-GB") });
  if (filmed) facts.push({ label: "Shoots", value: String(filmed) });
  if (sum.totals.views) facts.push({ label: "Views on those videos", value: sum.totals.views.toLocaleString("en-GB") });
  for (const r of span.rows) facts.push({ label: `${platformLabel(r.platform)} followers`, value: `${r.start.toLocaleString("en-GB")} to ${r.end.toLocaleString("en-GB")}` });
  if (best?.views) facts.push({ label: "Most watched video", value: `${best.title ?? best.name}: ${best.views.toLocaleString("en-GB")} views` });

  const did = [videos ? `posted ${many(videos, "video")}` : "", filmed ? `filmed ${many(filmed, "shoot")}` : ""].filter(Boolean).join(" and ");
  const up = span.rows.filter((r) => r.end > r.start).map((r) => `${platformLabel(r.platform)} went from ${r.start.toLocaleString("en-GB")} to ${r.end.toLocaleString("en-GB")} followers`);
  const start = [said.problem && tidy(said.problem), said.goal && `They wanted ${lower(said.goal)}.`].filter(Boolean).join(" ");
  return {
    name: c.name?.trim() || "This client",
    contact: c.contact_name?.trim() || null,
    facts,
    draft: {
      title: "",
      start,
      did: did ? `We ${did}.` : "",
      changed: [sum.totals.views ? `Those videos have been watched ${sum.totals.views.toLocaleString("en-GB")} times.` : "", up.length ? `${up.join(", and ")}.` : "", best?.views ? `The most watched was "${best.title ?? best.name}" with ${compact(best.views)} views.` : ""].filter(Boolean).join(" "),
      next: "",
      facts,
    },
    said: ((scores.data ?? []) as { score: number; words: string | null }[]).filter((s) => s.score >= 8 && s.words?.trim()).map((s) => s.words!.trim()),
  };
}

const tidy = (s: string) => `${s.trim().replace(/[.!]+$/, "")}.`;
const lower = (s: string) => {
  const t = s.trim().replace(/[.!]+$/, "");
  return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
};

/** Every number we can stand behind, including the short way of writing it ("12.4K"). */
export function knownNumbers(facts: StoryFact[]): Set<number> {
  const out = new Set<number>();
  for (const f of facts)
    for (const n of numbersIn(f.value)) {
      out.add(n);
      for (const s of numbersIn(compact(n))) out.add(s);
    }
  return out;
}
