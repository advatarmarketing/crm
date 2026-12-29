import "server-only";
import { mondayOf, type Health } from "@/lib/deadlines";
import { loadClientMeters, type ClientMeterRow } from "@/lib/client-work";
import { addDays, todayKey, videoLabel } from "@/lib/videos";
import { GUIDE_STAGES, guideHref, samePillar } from "@/lib/guides";
import { youtubeId } from "@/lib/performance/youtube";
import { loadChoices, shows } from "./choices";
import type { PackagePreset, PackageSettings } from "@/lib/packages";
import { pointsFor, videosAMonth, RECORDING_COLUMNS, REF_COLUMNS, STYLE_COLUMNS, type PageKey, type Recording, type Section, type Style, type StyleRef } from "./types";

/**
 * The videographer guide (0094), read as the person asking: the database
 * leaves out anything they shouldn't see. Everything is safe before 0094.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface StyleCard {
  id: string;
  key: string;
  title: string;
  used_for: string | null;
  active: boolean;
  position: number;
  example_url: string | null;
}

export async function loadStyles(db: Db): Promise<{ available: boolean; styles: StyleCard[] }> {
  const [{ data, error }, choices] = await Promise.all([db.from("styles").select("id, key, title, used_for, active, position, example_url").order("position").order("title"), loadChoices(db)]);
  return { available: !error, styles: ((data ?? []) as StyleCard[]).map((s) => (shows(s.example_url, choices) ? s : { ...s, example_url: null })) };
}

export interface RunVideo {
  id: string;
  label: string;
  client: string;
  clientId: string;
  pillar: string | null;
}
export interface StyleView {
  /** example_url is empty unless it's been kept. */
  style: Style;
  /** Only the ones that have been kept. */
  refs: StyleRef[];
  /** This style's YouTube videos nobody has kept or removed yet. */
  undecided: number;
  recordings: Recording[];
  dead: string[];
  /** Videos still being made, for "which video is this for?". */
  videos: RunVideo[];
  run: { id: string; video_id: string; done_items: string[] } | null;
  video: RunVideo | null;
  /** The client's own guide for this content type, if they have one. */
  pillarGuides: { label: string; href: string }[];
}

export async function loadStyle(db: Db, key: string, videoId: string | null): Promise<StyleView | null> {
  const { data: style } = await db.from("styles").select(STYLE_COLUMNS).eq("key", key).maybeSingle();
  if (!style) return null;
  const [allRefs, recs, dead, videos, clients, choices] = await Promise.all([
    db.from("style_refs").select(REF_COLUMNS).eq("style_id", style.id).neq("status", "rejected").order("position").order("found_at"),
    db.from("recordings").select(RECORDING_COLUMNS).eq("style_id", style.id).eq("hidden", false).order("position").order("created_at"),
    db.from("guide_dead").select("youtube_id"),
    db.from("content_videos").select("id, client_id, title, pillar, publish_on").is("posted_at", null).order("publish_on", { nullsFirst: false }).limit(400),
    db.from("clients").select("id, name, stage, internal_kind"),
    loadChoices(db),
  ]);
  const all = (allRefs.data ?? []) as StyleRef[];
  const mainId = youtubeId(style.example_url ?? "");
  const undecided = new Set([mainId, ...all.map((r) => r.youtube_id)].filter((id) => id && !choices.by.has(id))).size;
  if (!shows(style.example_url, choices)) style.example_url = style.example_title = style.example_channel = null;
  const names = new Map(((clients.data ?? []) as Db[]).filter((c) => c.stage === "active" || c.internal_kind).map((c) => [c.id, c.name?.trim() || "Untitled client"]));
  const toRun = (v: Db): RunVideo => ({ id: v.id, label: videoLabel(v), client: names.get(v.client_id) as string, clientId: v.client_id, pillar: v.pillar?.trim() || null });
  const list = ((videos.data ?? []) as Db[]).filter((v) => names.has(v.client_id)).map(toRun);
  let video = videoId ? list.find((v) => v.id === videoId) ?? null : null;
  if (videoId && !video && /^[0-9a-f-]{36}$/i.test(videoId)) {
    // One that's posted already still opens its own checklist.
    const { data: one } = await db.from("content_videos").select("id, client_id, title, pillar, publish_on").eq("id", videoId).maybeSingle();
    if (one && names.has(one.client_id)) {
      video = toRun(one);
      list.unshift(video);
    }
  }
  const [run, guides] = video
    ? await Promise.all([
        db.from("style_runs").select("id, video_id, done_items").eq("style_id", style.id).eq("video_id", video.id).maybeSingle(),
        video.pillar ? db.from("pillar_guides").select("pillar, stage, steps").eq("client_id", video.clientId) : { data: [] },
      ])
    : [{ data: null }, { data: [] }];
  return {
    style: style as Style,
    // The main video is already at the top, so it isn't listed twice.
    refs: all.filter((r) => r.status === "approved" && choices.by.get(r.youtube_id) === "keep" && r.youtube_id !== mainId),
    undecided,
    recordings: (recs.data ?? []) as Recording[],
    dead: ((dead.data ?? []) as { youtube_id: string }[]).map((d) => d.youtube_id),
    videos: list,
    run: run.data ?? null,
    video,
    pillarGuides: video?.pillar
      ? GUIDE_STAGES.filter((g) => ((guides.data ?? []) as Db[]).some((x) => x.stage === g.id && samePillar(x.pillar, video!.pillar) && (x.steps ?? []).length)).map((g) => ({
          label: `How to ${g.verb} “${video!.pillar}”`,
          href: guideHref(video!.clientId, video!.pillar!, g.id, video!.id),
        }))
      : [],
  };
}

export async function loadPage(db: Db, key: PageKey): Promise<Section[]> {
  const { data } = await db.from("guide_pages").select("sections").eq("key", key).maybeSingle();
  return (data?.sections ?? []) as Section[];
}

/** Our own packages with their load, for the table under the file's one. No prices, so anyone on the team may see it. */
export async function loadPackagePoints(admin: Db): Promise<{ name: string; videos: number; points: number }[]> {
  const { data } = await admin.from("package_presets").select("*").order("created_at");
  return ((data ?? []) as PackagePreset[]).map((p) => ({ name: p.name, videos: Math.round(videosAMonth(p)), points: pointsFor(videosAMonth(p)) }));
}

// ---------------------------------------------------------------- how much somebody is carrying

export interface LoadRow {
  clientId: string;
  name: string;
  /** null: nobody has set this client's package. */
  points: number | null;
}
export interface PersonLoad {
  id: string;
  rows: LoadRow[];
  total: number;
  /** The most for their level. null: no limit at their level, or no level. */
  max: number | null;
  level: string | null;
}

export async function loadLoads(db: Db, ids: string[]): Promise<Map<string, PersonLoad>> {
  const out = new Map<string, PersonLoad>();
  if (!ids.length) return out;
  const [staff, packs, clients, members, levels] = await Promise.all([
    db.from("client_staff").select("staff_id, client_id").in("staff_id", ids),
    db.from("client_packages").select("*"),
    db.from("clients").select("id, name, stage, internal_kind"),
    db.from("journey_members").select("profile_id, level_id").in("profile_id", ids),
    db.from("journey_levels").select("*"),
  ]);
  const real = new Map(((clients.data ?? []) as Db[]).filter((c) => c.stage === "active" && !c.internal_kind).map((c) => [c.id, c.name?.trim() || "Untitled client"]));
  const pack = new Map(((packs.data ?? []) as (PackageSettings & { client_id: string })[]).map((p) => [p.client_id, p]));
  const level = new Map(((levels.data ?? []) as Db[]).map((l) => [l.id, l]));
  for (const id of ids) {
    const mine = [...new Set(((staff.data ?? []) as Db[]).filter((s) => s.staff_id === id && real.has(s.client_id)).map((s) => s.client_id as string))];
    const rows = mine.map((c) => ({ clientId: c, name: real.get(c) as string, points: pack.has(c) ? pointsFor(videosAMonth(pack.get(c)!)) : null })).sort((a, b) => a.name.localeCompare(b.name));
    const l = level.get(((members.data ?? []) as Db[]).find((m) => m.profile_id === id)?.level_id);
    out.set(id, { id, rows, total: rows.reduce((n, r) => n + (r.points ?? 0), 0), max: l?.load_max ?? null, level: l?.title ?? null });
  }
  return out;
}

// ---------------------------------------------------------------- the Monday check, and "ready for another client"

export type ReadyState = "yes" | "no" | "collecting" | "skip";
export interface ReadyCheck {
  id: "green" | "first" | "dates" | "hours" | "load";
  text: string;
  state: ReadyState;
  detail: string;
  fix: { label: string; href: string }[];
}
export interface MondayClient {
  id: string;
  name: string;
  weeks: number | null;
  health: Health | null;
  stages: string;
  stuck: string | null;
  next: string | null;
  heard: string | null;
  done: boolean;
}
export interface Several {
  week: string;
  load: PersonLoad;
  clients: MondayClient[];
  ready: ReadyCheck[];
  hours: boolean;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const DAYS = 28;

/** Everything about running several clients for one person. null before 0094, or with no clients. */
export async function loadSeveral(db: Db, me: { id: string; role: string }, meters?: ClientMeterRow[], today = todayKey()): Promise<Several | null> {
  const week = mondayOf(today);
  const [loads, ticks, all] = await Promise.all([
    loadLoads(db, [me.id]),
    db.from("week_ticks").select("item").eq("profile_id", me.id).eq("week", week),
    meters ?? loadClientMeters(db, today).catch(() => [] as ClientMeterRow[]),
  ]);
  if (ticks.error) return null;
  const load = loads.get(me.id)!;
  const ids = load.rows.map((r) => r.clientId);
  if (!ids.length) return null;
  const month = addDays(today, -30);
  const [videos, subs, days, sent, threads, preset] = await Promise.all([
    db.from("content_videos").select("id, client_id, title, pillar, publish_on, posted_at, submission_id, hook, body").in("client_id", ids).or(`posted_at.is.null,publish_on.gte.${month}`).order("publish_on", { nullsFirst: false }).limit(600),
    db.from("submissions").select("id, client_id, title, kind, status, client_decision, current_version, visibility, created_by, created_at, client_decided_at, updated_at").in("client_id", ids).order("created_at", { ascending: false }).limit(400),
    db.from("client_health_days").select("client_id, day, health").in("client_id", ids).gte("day", addDays(today, -(DAYS - 1))),
    db.from("client_messages").select("client_id, sent_at").in("client_id", ids).order("sent_at", { ascending: false }).limit(200),
    db.from("message_threads").select("id, client_id").in("client_id", ids),
    db.from("client_packages").select("*").in("client_id", ids),
  ]);
  const vids = (videos.data ?? []) as Db[];
  const ups = ((subs.data ?? []) as Db[]).filter((s) => (s.kind ?? "video") === "video");
  const upOf = new Map(ups.map((s) => [s.id, s]));
  const done = new Set(((ticks.data ?? []) as { item: string }[]).map((t) => t.item));

  // The last time anyone on the team wrote to them, in the app or from the message library.
  const lastTo = new Map<string, string>();
  const keep = (c: string, at: string) => {
    if (!lastTo.has(c) || lastTo.get(c)! < at) lastTo.set(c, at);
  };
  for (const m of (sent.data ?? []) as Db[]) keep(m.client_id, m.sent_at);
  const thread = new Map(((threads.data ?? []) as Db[]).map((t) => [t.id, t.client_id]));
  if (thread.size) {
    const { data } = await db.from("messages").select("thread_id, created_at").in("thread_id", [...thread.keys()]).or("sender_role.is.null,sender_role.neq.client").order("created_at", { ascending: false }).limit(200);
    for (const m of (data ?? []) as Db[]) keep(thread.get(m.thread_id)!, m.created_at);
  }

  const clients: MondayClient[] = load.rows.map((r) => {
    const m = all.find((x) => x.clientId === r.clientId)?.meter ?? null;
    const open = vids.filter((v) => v.client_id === r.clientId && !v.posted_at);
    const count = { "to script": 0, "to film": 0, "being made": 0, "being checked": 0, "with the client": 0, approved: 0 };
    let stuck: string | null = null;
    for (const v of open) {
      const s = v.submission_id ? upOf.get(v.submission_id) : null;
      if (s?.client_decision === "approved" || s?.status === "approved") count.approved++;
      else if (s && s.current_version > 0) {
        if (s.status === "changes_requested" || s.client_decision === "changes_requested") {
          count["being made"]++;
          stuck ??= `Changes to make on ${videoLabel(v)}`;
        } else count[s.visibility === "team_and_client" ? "with the client" : "being checked"]++;
      } else if (v.hook?.trim() || v.body?.trim()) count["to film"]++;
      else count["to script"]++;
    }
    const late = open.find((v) => v.publish_on && v.publish_on < today);
    if (late) stuck = `${videoLabel(late)} was due out ${day(late.publish_on)}`;
    return {
      id: r.clientId,
      name: r.name,
      weeks: m?.weeksAhead ?? null,
      health: m?.health ?? null,
      stages: Object.entries(count).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ") || "No videos on their plan",
      stuck,
      next: m?.next ? `Send the ${day(m.next.publish)} video by ${day(today > m.next.target ? m.next.latest : m.next.target)}` : null,
      heard: lastTo.has(r.clientId) ? day(lastTo.get(r.clientId)!) : null,
      done: done.has(`mon:${r.clientId}`),
    };
  });
  const rank: Record<string, number> = { late: 0, behind: 1, "on-target": 2, ahead: 3 };
  clients.sort((a, b) => (rank[a.health ?? ""] ?? 1.5) - (rank[b.health ?? ""] ?? 1.5) || a.name.localeCompare(b.name));

  // --- ready for another client
  const saved = (days.data ?? []) as { client_id: string; day: string; health: Health }[];
  const fewest = Math.min(...ids.map((id) => saved.filter((d) => d.client_id === id).length));
  // The morning job can miss the odd day, so 4 weeks is 25 of the 28.
  const notGreen = new Set(saved.filter((d) => d.health !== "ahead").map((d) => d.client_id));
  const names = new Map(load.rows.map((r) => [r.clientId, r.name]));
  const green: ReadyCheck = {
    id: "green",
    text: "Every client green (2 weeks ahead) for 4 weeks",
    state: notGreen.size ? "no" : fewest >= DAYS - 3 ? "yes" : "collecting",
    detail: notGreen.size ? `Not green the whole time: ${[...notGreen].map((c) => names.get(c)).join(", ")}` : fewest >= DAYS - 3 ? "Green all 4 weeks" : `Still collecting: ${plural(fewest, "day")} of ${DAYS} so far`,
    fix: [
      { label: "What comes first", href: "/app/tools/several#priority" },
      { label: "Your week", href: "/app/tools/several#week" },
    ],
  };

  const mine = ups
    .filter((s) => s.created_by === me.id && (s.client_decision === "approved" || s.status === "approved"))
    .sort((a, b) => String(b.client_decided_at ?? b.updated_at).localeCompare(String(a.client_decided_at ?? a.updated_at)))
    .slice(0, 10);
  const clean = mine.filter((s) => s.current_version <= 1).length;
  const missedTen = mine.length - clean > 3;
  const first: ReadyCheck = {
    id: "first",
    text: "At least 7 of your last 10 approved on the first draft",
    state: clean >= 7 ? "yes" : mine.length < 10 && !missedTen ? "collecting" : "no",
    detail: mine.length < 10 ? `${clean} of ${plural(mine.length, "approved video")} so far${clean >= 7 || missedTen ? "" : ". Still collecting"}` : `${clean} of your last 10`,
    fix: [
      { label: "The style guides", href: "/app/tools?stage=styles" },
      { label: "The quality check", href: "/app/tools/basics#quality" },
    ],
  };

  const due = vids.filter((v) => v.publish_on && v.publish_on >= month && v.publish_on < today);
  const london = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(iso));
  const missed = due.filter((v) => !v.posted_at || london(v.posted_at) > v.publish_on);
  const dates: ReadyCheck = {
    id: "dates",
    text: "Nothing went out late in the last month",
    state: missed.length ? "no" : due.length ? "yes" : "collecting",
    detail: missed.length ? `${plural(missed.length, "video")} went out late or didn't go out` : due.length ? `${plural(due.length, "video")}, all on time` : "Nothing was due in the last month yet",
    fix: [
      { label: "The Monday check", href: "/app/tools/several#check" },
      { label: "How far ahead to be", href: "/app/tools/several#backlog" },
    ],
  };

  const inHours = done.has("hours");
  const hours: ReadyCheck = {
    id: "hours",
    text: "You got each week done in your hours",
    state: inHours ? "yes" : "no",
    detail: inHours ? "You said yes this week" : "Tick it if you did this week",
    fix: [
      { label: "Signs you have too much on", href: "/app/tools/several#overloaded" },
      { label: "What to do about it", href: "/app/tools/several#fix" },
    ],
  };

  const sizes = ((preset.data ?? []) as PackageSettings[]).map((p) => pointsFor(videosAMonth(p)));
  const usual = sizes.length ? Math.min(...sizes) : 1;
  const unset = load.rows.filter((r) => r.points === null).length;
  const room = load.max === null ? null : load.max - load.total;
  const fits: ReadyCheck = {
    id: "load",
    text: "Another client keeps you within your level's load points",
    state: load.max === null ? "skip" : unset ? "collecting" : room! + 1e-9 >= usual ? "yes" : "no",
    detail:
      load.max === null
        ? load.level
          ? "No limit at your level"
          : "Your level hasn't been set yet"
        : unset
          ? `${plural(unset, "client")} with no package set, so we can't add it up yet`
          : `Room for ${Math.max(0, Math.round(room! * 10) / 10)} more. Your smallest client is ${Math.round(usual * 10) / 10}`,
    fix: [
      { label: "How much one person can carry", href: "/app/tools/several#load" },
      { label: "Your next level", href: "/app/journey" },
    ],
  };
  return { week, load, clients, ready: [green, first, dates, hours, fits], hours: inHours };
}
