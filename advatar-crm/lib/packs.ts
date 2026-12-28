import "server-only";
import { loadAssets } from "@/lib/uploads";
import { loadNamesById } from "@/lib/people";
import { firstName } from "@/lib/names";
import { GUIDE_STAGES, guideHref, samePillar } from "@/lib/guides";
import { targetDate } from "@/lib/deadlines";
import { ASPECTS, prettyDay, todayKey, videoLabel } from "@/lib/videos";
import { loadVariety, type VarietyWarning } from "@/lib/variety";
import { hasNeed, type NeedAnswers } from "@/lib/welcome/needs";
import type { Check } from "@/components/packs/CheckList";

/**
 * The shoot pack and the editor pack (0093): everything for one shoot, or one
 * video, on one page. Read as the person asking. If something's missing it
 * says what, and who to ask.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface Person {
  id: string;
  name: string;
  child: boolean;
  ok_by: string | null;
  ok_at: string | null;
}
export interface PackVideo {
  id: string;
  label: string;
  publish: string | null;
  pillar: string | null;
  hook: string | null;
  body: string | null;
  cta: string | null;
  scenery: string | null;
  description: string | null;
  shots: string | null;
  people: string[];
  place: string | null;
  filmed: string | null;
  first: boolean;
}
interface Shared {
  clientId: string;
  clientName: string;
  /** What we must never show, say or use. */
  never: string[];
  neverKnown: boolean;
  people: Person[];
  lead: string | null;
  videographer: string | null;
}

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const PACK = "video_id, shoot_id, shots, place, people, filmed_on, footage_url, music, music_note, first";

export async function loadShared(supabase: Db, clientId: string): Promise<(Shared & { kit: Db; needs: NeedAnswers; needsRow: Db }) | null> {
  const [client, kit, needs, people, sys, names, kickoff] = await Promise.all([
    supabase.from("clients").select("id, name, contact_name, contact_phone").eq("id", clientId).maybeSingle(),
    supabase.from("client_brand_kits").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.from("client_needs").select("answers").eq("client_id", clientId).maybeSingle(),
    supabase.from("camera_people").select("id, name, child, ok_by, ok_at").eq("client_id", clientId).order("created_at"),
    supabase.from("client_systems").select("lead_id, videographer_id").eq("client_id", clientId).maybeSingle(),
    loadNamesById(supabase).catch(() => new Map<string, string | null>()),
    supabase.from("sales_calls").select("answers").eq("client_id", clientId).order("started_at", { ascending: false }).limit(6),
  ]);
  if (!client.data || people.error) return null;
  const a = (needs.data?.answers ?? {}) as NeedAnswers;
  // The brand kit, their own list, and what they said on a call, without saying the same thing twice.
  const said = ((kickoff.data ?? []) as { answers: Record<string, { field: string | null; a: string }> }[]).flatMap((c) => Object.values(c.answers ?? {}).filter((x) => x.field === "limits").map((x) => x.a));
  const never = [...new Set([text(kit.data?.donts), text(a.never?.text), ...said.map(text)].filter((x): x is string => Boolean(x)))];
  const person = (id?: string | null) => (id && names.get(id) ? firstName(names.get(id)) : null);
  return {
    clientId,
    clientName: client.data.name?.trim() || "This client",
    never: never.filter((n) => !never.some((m) => m !== n && m.includes(n))),
    neverKnown: never.length > 0 || hasNeed("never", a),
    people: (people.data ?? []) as Person[],
    lead: person(sys.data?.lead_id),
    videographer: person(sys.data?.videographer_id),
    kit: kit.data,
    needs: a,
    needsRow: client.data,
  };
}

const toVideo = (v: Db, p: Db): PackVideo => ({
  id: v.id,
  label: videoLabel(v),
  publish: v.publish_on,
  pillar: text(v.pillar),
  hook: text(v.hook),
  body: text(v.body),
  cta: text(v.cta),
  scenery: text(v.scenery),
  description: text(v.description),
  shots: text(p?.shots),
  people: p?.people ?? [],
  place: text(p?.place),
  filmed: p?.filmed_on ?? null,
  first: Boolean(p?.first),
});

export interface ShootPack extends Shared {
  id: string;
  title: string;
  starts: string;
  ends: string | null;
  allDay: boolean;
  day: string;
  address: string | null;
  bookingNotes: string | null;
  contacts: string | null;
  notes: string | null;
  contact: { name: string | null; phone: string | null; shootPhone: string | null };
  videos: PackVideo[];
  /** Videos still to film that aren't on a shoot yet. */
  spare: { id: string; label: string; publish: string | null; scripted: boolean }[];
  kit: Check[];
  rules: Check[];
  ticked: string[];
  variety: VarietyWarning[];
}

const VIDEO = "id, title, pillar, publish_on, description, hook, body, cta, scenery, posted_at, submission_id, aspect, caption";

/** "off": 0093 hasn't been run. null: not theirs, or not there. */
export async function loadShootPack(supabase: Db, eventId: string): Promise<ShootPack | "off" | "calendar" | null> {
  const { data: e } = await supabase.from("schedule_events").select("id, title, starts_at, ends_at, all_day, location, notes, client_id").eq("id", eventId).maybeSingle();
  if (!e) return null;
  if (!e.client_id) return "calendar";
  const [shared, pack, packs, videos, checks, ticks, variety] = await Promise.all([
    loadShared(supabase, e.client_id),
    supabase.from("shoot_packs").select("contacts, notes").eq("event_id", eventId).maybeSingle(),
    supabase.from("video_packs").select(PACK).eq("client_id", e.client_id),
    supabase.from("content_videos").select(VIDEO).eq("client_id", e.client_id).is("posted_at", null).order("publish_on", { nullsFirst: false }).limit(200),
    supabase.from("system_checks").select("id, list, text, hint").in("list", ["kit", "shoot"]).eq("active", true).order("position"),
    supabase.from("check_ticks").select("item_id").eq("subject_id", eventId),
    loadVariety(supabase, e.client_id, todayKey()).catch(() => []),
  ]);
  if (pack.error) return "off";
  if (!shared) return null;
  const by = new Map((packs.data ?? []).map((p: Db) => [p.video_id, p]));
  const open = (videos.data ?? []) as Db[];
  // A video already posted stays on the pack it was filmed on.
  const missing = (packs.data ?? []).filter((p: Db) => p.shoot_id === eventId && !open.some((v) => v.id === p.video_id)).map((p: Db) => p.video_id);
  const { data: gone } = missing.length ? await supabase.from("content_videos").select(VIDEO).in("id", missing) : { data: [] };
  const here = [...open, ...((gone ?? []) as Db[])].filter((v) => (by.get(v.id) as Db)?.shoot_id === eventId);
  const { kit: _kit, needs, needsRow, ...rest } = shared;
  void _kit;
  return {
    ...rest,
    id: e.id,
    title: e.title,
    starts: e.starts_at,
    ends: e.ends_at,
    allDay: e.all_day,
    day: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(e.starts_at)),
    address: text(e.location),
    bookingNotes: text(e.notes),
    contacts: text(pack.data?.contacts),
    notes: text(pack.data?.notes),
    contact: { name: text(needsRow.contact_name), phone: text(needsRow.contact_phone), shootPhone: text(needs.people?.phone) },
    // A live moment first, then in the order they go out.
    videos: here.map((v) => toVideo(v, by.get(v.id))).sort((a, b) => Number(b.first) - Number(a.first) || (a.publish ?? "9").localeCompare(b.publish ?? "9")),
    spare: open.filter((v) => !(by.get(v.id) as Db)?.shoot_id && !v.submission_id).map((v) => ({ id: v.id, label: videoLabel(v), publish: v.publish_on, scripted: Boolean(text(v.hook) || text(v.body)) })),
    kit: (checks.data ?? []).filter((c: Db) => c.list === "kit"),
    rules: (checks.data ?? []).filter((c: Db) => c.list === "shoot"),
    ticked: (ticks.data ?? []).map((t: Db) => t.item_id),
    variety,
  };
}

export interface Missing {
  what: string;
  ask: string;
}
export interface VideoPack extends Shared {
  video: PackVideo;
  caption: string | null;
  shape: string;
  size: string;
  platforms: string[];
  posted: boolean;
  footage: string | null;
  music: "yes" | "no" | null;
  musicNote: string | null;
  shootId: string | null;
  shoots: { id: string; label: string }[];
  edit: string | null;
  send: string | null;
  brand: { colours: string[]; fonts: string[]; tone: string | null; dos: string | null; logos: { title: string; url: string }[] };
  guides: { label: string; href: string; ready: boolean }[];
  examples: { id: string; title: string; url: string; same: boolean }[];
  changes: { text: string; video: string; at: string }[];
  missing: Missing[];
  variety: VarietyWarning[];
  videoHref: string;
}

const SIZES: Record<string, string> = { "9:16": "1080 x 1920", "4:5": "1080 x 1350", "1:1": "1080 x 1080", "16:9": "1920 x 1080" };

export async function loadVideoPack(supabase: Db, videoId: string, role: string): Promise<VideoPack | "off" | null> {
  const { data: v } = await supabase.from("content_videos").select(`${VIDEO}, client_id`).eq("id", videoId).maybeSingle();
  if (!v) return null;
  const clientId = v.client_id as string;
  const [shared, pack, tasks, guides, subs, shoots, assets, variety] = await Promise.all([
    loadShared(supabase, clientId),
    supabase.from("video_packs").select(PACK).eq("video_id", videoId).maybeSingle(),
    supabase.from("tasks").select("step, due_date").eq("video_id", videoId),
    supabase.from("pillar_guides").select("pillar, stage, steps").eq("client_id", clientId),
    supabase.from("submissions").select("id, title, status, client_decision, current_version, kind").eq("client_id", clientId).order("created_at", { ascending: false }).limit(60),
    supabase.from("schedule_events").select("id, starts_at, event_categories!inner(name)").eq("client_id", clientId).ilike("event_categories.name", "%shoot%").gte("starts_at", new Date(Date.now() - 120 * 86400000).toISOString()).order("starts_at", { ascending: false }).limit(30),
    loadAssets(supabase, { clientId }).catch(() => ({ assets: [] })),
    loadVariety(supabase, clientId, todayKey()).catch(() => []),
  ]);
  if (pack.error) return "off";
  if (!shared) return null;
  const p = pack.data;
  const { kit, needs, needsRow, ...rest } = shared;
  void needs;
  void needsRow;

  const uploads = ((subs.data ?? []) as Db[]).filter((s) => (s.kind ?? "video") === "video");
  const liked = uploads.filter((s) => s.id !== v.submission_id && s.current_version > 0 && (s.client_decision === "approved" || s.status === "approved"));
  const ids = uploads.map((s) => s.id);
  const [versions, linked, asked] = await Promise.all([
    liked.length ? supabase.from("submission_versions").select("submission_id, version, url").in("submission_id", liked.slice(0, 40).map((s) => s.id)) : { data: [] },
    liked.length ? supabase.from("content_videos").select("submission_id, pillar, title").in("submission_id", liked.slice(0, 40).map((s) => s.id)) : { data: [] },
    ids.length ? supabase.from("submission_checklist").select("text, submission_id, created_at").eq("source", "client").in("submission_id", ids).order("created_at", { ascending: false }).limit(8) : { data: [] },
  ]);
  const titleOf = new Map(uploads.map((s) => [s.id, s.title as string]));
  const examples = liked
    .map((s) => {
      const url = ((versions.data ?? []) as Db[]).find((x) => x.submission_id === s.id && x.version === s.current_version)?.url;
      const row = ((linked.data ?? []) as Db[]).find((x) => x.submission_id === s.id);
      // One the client said yes to beats one only we approved, and the same content type beats both.
      return { id: s.id, title: text(row?.title) ?? s.title, url: /^https?:\/\//i.test(url ?? "") ? url : null, same: samePillar(row?.pillar, v.pillar) && Boolean(text(v.pillar)), yes: s.client_decision === "approved" };
    })
    .filter((x) => x.url)
    .sort((a, b) => Number(b.same) - Number(a.same) || Number(b.yes) - Number(a.yes))
    .slice(0, 3)
    .map(({ yes: _yes, ...x }) => (void _yes, x));

  const pillar = text(v.pillar);
  const styles = GUIDE_STAGES.map((g) => ({
    label: `How to ${g.verb} this`,
    href: pillar ? guideHref(clientId, pillar, g.id, v.id) : "",
    ready: ((guides.data ?? []) as Db[]).some((x) => x.stage === g.id && samePillar(x.pillar, pillar) && (x.steps ?? []).length > 0),
  }));
  const colours = (kit?.colours ?? []) as string[];
  const fonts = (kit?.fonts ?? []) as string[];
  const logos = (assets.assets as { title: string; notes?: string | null; fileUrl?: string | null; url?: string | null }[])
    .filter((a) => /logo/i.test(`${a.title} ${a.notes ?? ""}`))
    .map((a) => ({ title: a.title, url: a.fileUrl ?? a.url ?? "" }))
    .filter((a) => a.url);
  for (const url of (kit?.logo_urls ?? []) as string[]) if (/^https?:\/\//i.test(url) && !logos.some((l) => l.url === url)) logos.push({ title: "Logo", url });

  const video = toVideo(v, p);
  const lead = shared.lead ?? "the client lead";
  const filmer = shared.videographer ?? "the videographer";
  const waiting = video.people.filter((n) => !shared.people.find((x) => x.name.trim().toLowerCase() === n.trim().toLowerCase())?.ok_at);
  const missing: Missing[] = [
    !text(p?.footage_url) && { what: "The footage link", ask: filmer },
    !(video.hook || video.body) && { what: "The script", ask: lead },
    !pillar && { what: "What kind of video it is, so you can open its style guide", ask: lead },
    pillar && !styles.some((s) => s.ready) && { what: `The style guide for "${pillar}"`, ask: lead },
    !colours.length && !logos.length && { what: "Their logo and colours", ask: lead },
    !shared.neverKnown && { what: "What we must never show, say or use", ask: lead },
    !p?.music && { what: "Music: yes or no", ask: lead },
    !v.publish_on && { what: "The day it goes out", ask: lead },
    !video.people.length && { what: "Who's in it", ask: filmer },
    waiting.length > 0 && { what: `Permission from ${waiting.join(" and ")}`, ask: filmer },
  ].filter((x): x is Missing => Boolean(x));

  const due = (step: string) => ((tasks.data ?? []) as Db[]).find((t) => t.step === step)?.due_date ?? null;
  const shape = v.aspect ?? "9:16";
  return {
    ...rest,
    video,
    caption: text(v.caption),
    shape: ASPECTS.find((a) => a.id === shape)?.label ?? shape,
    size: SIZES[shape] ?? "",
    platforms: (kit?.platforms ?? []) as string[],
    posted: Boolean(v.posted_at),
    footage: text(p?.footage_url),
    music: p?.music ?? null,
    musicNote: text(p?.music_note),
    shootId: p?.shoot_id ?? null,
    shoots: ((shoots.data ?? []) as Db[]).map((s) => ({ id: s.id, label: prettyDay(String(s.starts_at).slice(0, 10)) })),
    edit: due("edit"),
    send: due("submit") ?? (v.publish_on ? targetDate(v.publish_on) : null),
    brand: { colours, fonts, tone: text(kit?.tone_of_voice), dos: text(kit?.dos), logos },
    guides: styles,
    examples,
    changes: ((asked.data ?? []) as Db[]).map((c) => ({ text: c.text, video: titleOf.get(c.submission_id) ?? "A video", at: c.created_at })),
    missing,
    variety: variety.filter((w) => w.ids.includes(v.id)),
    videoHref: role === "videographer" ? `/app/my-clients/${clientId}?video=${v.id}` : `/app/clients/${clientId}?tab=videos&video=${v.id}`,
  };
}
