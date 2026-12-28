"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { packageFromRow } from "@/lib/packages";
import { ASPECTS, cycleDates, daysBetween, pillarSequence, type ContentVideo, type VideoCycle } from "@/lib/videos";
import { linkFromPaste } from "@/lib/video-links";

/**
 * Writes to the video schedule (0042). As everywhere else, the
 * caller's own session does the writing, so RLS decides: management on
 * their clients and assigned staff can change a schedule; videographers
 * and clients cannot, and get an error rather than a silent nothing.
 */

export interface VideoResult {
  error: string | null;
}

const TEXT_LIMITS: Record<string, number> = {
  title: 200,
  pillar: 80,
  video_type: 60,
  description: 4000,
  hook: 2000,
  body: 8000,
  cta: 2000,
  wms: 200,
  scenery: 200,
  video_set: 80,
};

export type VideoTextField = keyof typeof TEXT_LIMITS;

function friendly(message: string, code?: string): string {
  if (code === "42P01" || code === "PGRST205" || (/content_videos/.test(message) && /does not exist|could not find/i.test(message))) {
    return "The video schedule isn’t switched on yet — database update 0042 still needs running.";
  }
  if (/Only the CEO or operations can approve/i.test(message)) return "Only the CEO or operations can approve a video for the client.";
  if (/row-level security|violates row-level/i.test(message)) {
    return "You can’t change this client’s schedule.";
  }
  return plain({ message, code });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function refresh(clientId?: string) {
  if (clientId) revalidatePath(`/app/clients/${clientId}`);
  revalidatePath("/app/calendar");
  revalidatePath("/app/dashboard");
  revalidatePath("/app/my-dashboard");
}

async function signedIn() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Rows written must come back, or RLS quietly filtered the write. */
function wrote(data: unknown): boolean {
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

function cyclesMissing(message: string, code?: string): boolean {
  return code === "42P01" || code === "PGRST205" || code === "42703" || code === "PGRST204" || /content_cycles|cycle_id|position/.test(message);
}

const NEEDS_0045 = "Months aren’t switched on yet: database update 0045 still needs running.";

async function nextPosition(supabase: ReturnType<typeof createClient>, cycleId: string): Promise<number> {
  const { data } = await supabase
    .from("content_videos")
    .select("position")
    .eq("cycle_id", cycleId)
    .order("position", { ascending: false, nullsFirst: false })
    .limit(1);
  return (((data ?? []) as { position: number | null }[])[0]?.position ?? 0) + 1;
}

/**
 * Starts the client's next month: "Month N" with its own start and
 * expected end date, holding `count` videos numbered from 1. Dates
 * come from the package's posting days and pillars from the content
 * plan; both can be changed on each video afterwards.
 */
export async function createCycleAction(
  clientId: string,
  startsOn: string,
  endsOn: string,
  count: number
): Promise<VideoResult & { cycle?: VideoCycle }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!DATE.test(startsOn) || !DATE.test(endsOn)) return { error: "Choose a start and an end date." };
  if (endsOn < startsOn) return { error: "The end date is before the start date." };
  if (daysBetween(startsOn, endsOn) > 366) return { error: "A month can’t be longer than a year." };
  const total = Math.floor(Number(count));
  if (!Number.isFinite(total) || total < 0 || total > 120) return { error: "Choose between 0 and 120 videos." };

  const { data: last, error: lastError } = await supabase
    .from("content_cycles")
    .select("number")
    .eq("client_id", clientId)
    .order("number", { ascending: false })
    .limit(1);
  if (lastError) return { error: cyclesMissing(lastError.message, lastError.code) ? NEEDS_0045 : plain(lastError) };
  const number = (((last ?? []) as { number: number }[])[0]?.number ?? 0) + 1;

  const { data: made, error } = await supabase
    .from("content_cycles")
    .insert({ client_id: clientId, number, starts_on: startsOn, ends_on: endsOn, created_by: user.id, updated_by: user.id } as never)
    .select("id, client_id, number, starts_on, ends_on")
    .single();
  if (error || !made) return { error: friendly(error?.message ?? "violates row-level security", error?.code) };
  const cycle = made as VideoCycle;

  if (total > 0) {
    const { data: pkgRow } = await supabase.from("client_packages").select("*").eq("client_id", clientId).maybeSingle();
    const pkg = pkgRow ? packageFromRow(pkgRow as Record<string, unknown>) : null;
    const { data: planner } = await supabase.from("planners").select("content").eq("client_id", clientId).maybeSingle();
    const items = ((planner as { content?: { pillars?: { items?: { name?: string; pct?: number }[] } } } | null)?.content
      ?.pillars?.items ?? []) as { name?: string; pct?: number }[];
    const pillars = pillarSequence(
      items.map((p) => ({ name: String(p.name ?? ""), pct: Number(p.pct ?? 0) })),
      total
    );
    const rows = cycleDates(pkg, startsOn, endsOn, total).map((d, i) => ({
      client_id: clientId,
      cycle_id: cycle.id,
      position: i + 1,
      publish_on: d.date,
      day_order: d.day_order,
      pillar: pillars[i],
      created_by: user.id,
      updated_by: user.id,
    }));
    const { error: vError } = await supabase.from("content_videos").insert(rows as never);
    if (vError) return { error: `Month ${number} was started, but its videos couldn’t be added: ${friendly(vError.message, vError.code)}`, cycle };
  }

  await logActivity(supabase, {
    clientId,
    kind: "videos_scheduled",
    summary: `Month ${number} started with ${total} video${total === 1 ? "" : "s"}`,
    actorId: user.id,
  });
  refresh(clientId);
  return { error: null, cycle };
}

export async function updateCycleAction(id: string, startsOn: string, endsOn: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!DATE.test(startsOn) || !DATE.test(endsOn)) return { error: "That date isn’t valid." };
  if (endsOn < startsOn) return { error: "The end date is before the start date." };
  const { data, error } = await supabase
    .from("content_cycles")
    .update({ starts_on: startsOn, ends_on: endsOn, updated_by: user.id } as never)
    .eq("id", id)
    .select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };
  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null };
}

/** Only an empty month can be removed; videos are removed one by one, on purpose. */
export async function deleteCycleAction(id: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data: inside } = await supabase.from("content_videos").select("id").eq("cycle_id", id).limit(1);
  if (((inside ?? []) as unknown[]).length > 0) return { error: "Remove or move this month’s videos first." };
  const { data, error } = await supabase.from("content_cycles").delete().eq("id", id).select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };
  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null };
}

export async function addVideoAction(
  clientId: string,
  publishOn: string | null,
  cycleId: string | null = null
): Promise<VideoResult & { video?: ContentVideo }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (publishOn && !/^\d{4}-\d{2}-\d{2}$/.test(publishOn)) return { error: "That date isn’t valid." };

  const row: Record<string, unknown> = { client_id: clientId, publish_on: publishOn, created_by: user.id, updated_by: user.id };
  if (cycleId) {
    row.cycle_id = cycleId;
    row.position = await nextPosition(supabase, cycleId);
  }

  const { data, error } = await supabase
    .from("content_videos")
    .insert(row as never)
    .select("*")
    .single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not add a video.", error?.code) };

  refresh(clientId);
  return { error: null, video: data as ContentVideo };
}

export async function updateVideoAction(
  id: string,
  patch: Partial<Record<VideoTextField, string | null>> & {
    publish_on?: string | null;
    submission_id?: string | null;
    /** Moves the video to the end of another month. */
    cycle_id?: string | null;
    /** 0046: the video's shape. */
    aspect?: string | null;
  }
): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };

  const row: Record<string, unknown> = { updated_by: user.id };
  for (const [key, value] of Object.entries(patch)) {
    if (key in TEXT_LIMITS) {
      const text = (value ?? "").toString().trim();
      row[key] = text ? text.slice(0, TEXT_LIMITS[key]) : null;
    } else if (key === "publish_on") {
      if (value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return { error: "That date isn’t valid." };
      row.publish_on = value;
    } else if (key === "submission_id") {
      row.submission_id = value || null;
    } else if (key === "aspect") {
      if (value !== null && !ASPECTS.some((a) => a.id === value)) return { error: "Choose one of the shapes." };
      row.aspect = value;
    } else if (key === "cycle_id") {
      row.cycle_id = value || null;
      row.position = value ? await nextPosition(supabase, String(value)) : null;
    }
  }

  const { data, error } = await supabase.from("content_videos").update(row as never).eq("id", id).select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };

  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null };
}

/** Drag-and-drop on the calendar lands here. */
export async function moveVideoAction(id: string, publishOn: string): Promise<VideoResult> {
  return updateVideoAction(id, { publish_on: publishOn });
}

const NEEDS_0061 = "This isn’t switched on for videographers yet: database update 0061 still needs running.";
const missingFn = (e: { code?: string; message: string }, name: string) =>
  e.code === "PGRST202" || e.code === "42883" || e.message.includes(name);

async function isVideographer(supabase: ReturnType<typeof createClient>, userId: string): Promise<boolean> {
  const { data } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  return (data as { role?: string } | null)?.role === "videographer";
}

const NEEDS_0063 = "Changing the posted day isn’t switched on for videographers yet: database update 0063 still needs running.";

/** Today in the UK, as YYYY-MM-DD. */
function ukToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

/** A posted day is kept at midday UTC, so it reads as the same date in the UK all year. */
function dayStamp(day: string): string {
  return `${day}T12:00:00.000Z`;
}

export interface PostedResult extends VideoResult {
  /** When it now says it was posted, or null if unticked. */
  postedAt?: string | null;
  /** The month's videos were renumbered, so the list should be reloaded. */
  reordered?: boolean;
}

/**
 * Puts a month's videos back in the order they actually went out:
 * every posted video first, by the day it was posted, then the ones
 * not posted yet in the order they already had. So a video added late
 * but posted before others moves up and takes the earlier number.
 *
 * Called only after the person's own change to that video has been
 * saved (so they're allowed to change it), and it only renumbers the
 * videos of that video's month. Done with the service key because a
 * videographer can tick a video posted but can't otherwise reorder
 * the schedule (0061).
 */
async function reorderByPosted(videoId: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { data: v } = await admin.from("content_videos").select("cycle_id").eq("id", videoId).maybeSingle();
    const cycleId = (v as { cycle_id: string | null } | null)?.cycle_id;
    if (!cycleId) return false;
    return await reorderCycle(cycleId);
  } catch {
    return false;
  }
}

async function reorderCycle(cycleId: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("content_videos").select("id, position, posted_at, publish_on, day_order").eq("cycle_id", cycleId);
    const rows = (data ?? []) as { id: string; position: number | null; posted_at: string | null; publish_on: string | null; day_order: number }[];
    const before = [...rows].sort(
      (a, b) => (a.position ?? 99999) - (b.position ?? 99999) || (a.publish_on ?? "9").localeCompare(b.publish_on ?? "9") || a.day_order - b.day_order
    );
    const was = new Map(before.map((r, i) => [r.id, i]));
    const after = [...before].sort((a, b) => {
      if (a.posted_at && b.posted_at) return a.posted_at.localeCompare(b.posted_at) || was.get(a.id)! - was.get(b.id)!;
      if (a.posted_at) return -1;
      if (b.posted_at) return 1;
      return was.get(a.id)! - was.get(b.id)!;
    });
    let changed = false;
    for (let i = 0; i < after.length; i++) {
      if (after[i].position === i + 1) continue;
      changed = true;
      await admin.from("content_videos").update({ position: i + 1 }).eq("id", after[i].id);
    }
    return changed;
  } catch {
    return false;
  }
}

/**
 * Ticking (or unticking) a video as posted. Going back over older
 * videos, the tick takes the day it was scheduled for when that has
 * already passed, rather than today; the day can be changed after
 * with setPostedDayAction.
 */
/**
 * A video that has been posted is public on their social media, so it
 * belongs on the client's Videos page too: its upload is shared with
 * them, whether or not anyone pressed "Approve and send to the client"
 * first. With the service key, because posting can be ticked by staff
 * or the videographer (0061), and 0060 only lets the CEO and operations
 * share. Only after the posting itself has been allowed and saved, and
 * only once there is a cut to watch. Quiet on failure: the posting is
 * what was asked for.
 */
async function shareOncePosted(videoId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: v } = await admin.from("content_videos").select("posted_at, submission_id").eq("id", videoId).maybeSingle();
    const row = v as { posted_at: string | null; submission_id: string | null } | null;
    if (!row?.posted_at || !row.submission_id) return;
    await admin
      .from("submissions")
      .update({ visibility: "team_and_client" } as never)
      .eq("id", row.submission_id)
      .gte("current_version", 1)
      .neq("visibility", "team_and_client");
    revalidatePath("/app/portal/videos");
    revalidatePath("/app/portal");
  } catch {
    // Before the uploads hub, or no service key: nothing more to do.
  }
}

export async function setPostedAction(id: string, posted: boolean): Promise<PostedResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };

  let day: string | null = null;
  if (posted) {
    const { data: v } = await supabase.from("content_videos").select("publish_on").eq("id", id).maybeSingle();
    const on = (v as { publish_on: string | null } | null)?.publish_on ?? null;
    if (on && DATE.test(on) && on < ukToday()) day = on;
  }

  // The videographer on the client can tick it too (0061), through a
  // function that changes nothing else on the video; picking the day
  // is 0063, and without it the tick still works, as today.
  if (await isVideographer(supabase, user.id)) {
    let stamp: string | null = null;
    if (day) {
      const { data, error } = await supabase.rpc("set_video_posted_on" as never, { target_video: id, posted_on: day } as never);
      if (!error) stamp = data as unknown as string;
      else if (!missingFn(error, "set_video_posted_on")) return { error: plain(error) };
    }
    if (!stamp) {
      const { data, error } = await supabase.rpc("set_video_posted" as never, { target_video: id, posted } as never);
      if (error) return { error: missingFn(error, "set_video_posted") ? NEEDS_0061 : plain(error) };
      stamp = (data as unknown as string | null) ?? null;
    }
    const { data: v } = await supabase.from("content_videos").select("client_id").eq("id", id).maybeSingle();
    const reordered = await reorderByPosted(id);
    if (posted) await shareOncePosted(id);
    refresh((v as { client_id: string } | null)?.client_id);
    revalidatePath("/app/my-clients");
    return { error: null, postedAt: posted ? stamp : null, reordered };
  }

  const postedAt = posted ? (day ? dayStamp(day) : new Date().toISOString()) : null;
  const { data, error } = await supabase
    .from("content_videos")
    .update({ posted_at: postedAt, updated_by: user.id } as never)
    .eq("id", id)
    .select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };
  const reordered = await reorderByPosted(id);
  if (posted) await shareOncePosted(id);
  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null, postedAt, reordered };
}

/**
 * The month's "Sort by posting date" button: the same reordering as
 * after a posting change, on demand. The CEO, operations and staff
 * who can see the month.
 */
export async function reorderMonthAction(cycleId: string): Promise<VideoResult & { reordered?: boolean }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!["ceo", "operations_manager", "staff"].includes((me as { role?: string } | null)?.role ?? "")) {
    return { error: "Only the team can reorder a month." };
  }
  const { data: cycle } = await supabase.from("content_cycles").select("id, client_id").eq("id", cycleId).maybeSingle();
  if (!cycle) return { error: "That month isn’t there, or you can’t see it." };
  const reordered = await reorderCycle(cycleId);
  refresh((cycle as { client_id: string }).client_id);
  return { error: null, reordered };
}

/** Changing the day a video was posted. */
export async function setPostedDayAction(id: string, day: string): Promise<PostedResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!DATE.test(day) || Number.isNaN(Date.parse(day))) return { error: "Pick a day." };
  if (day > ukToday()) return { error: "Pick a day that isn’t in the future." };

  if (await isVideographer(supabase, user.id)) {
    const { data, error } = await supabase.rpc("set_video_posted_on" as never, { target_video: id, posted_on: day } as never);
    if (error) return { error: missingFn(error, "set_video_posted_on") ? NEEDS_0063 : plain(error) };
    const { data: v } = await supabase.from("content_videos").select("client_id").eq("id", id).maybeSingle();
    const reordered = await reorderByPosted(id);
    await shareOncePosted(id);
    refresh((v as { client_id: string } | null)?.client_id);
    revalidatePath("/app/my-clients");
    return { error: null, postedAt: data as unknown as string, reordered };
  }

  const postedAt = dayStamp(day);
  const { data, error } = await supabase
    .from("content_videos")
    .update({ posted_at: postedAt, updated_by: user.id } as never)
    .eq("id", id)
    .select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };
  const reordered = await reorderByPosted(id);
  await shareOncePosted(id);
  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null, postedAt, reordered };
}

export async function deleteVideoAction(id: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase.from("content_videos").delete().eq("id", id).select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: friendly("violates row-level security") };
  refresh((data as { client_id: string }[])[0]?.client_id);
  return { error: null };
}

/**
 * The calendar's drag-and-drop. Same write as moveVideoAction, shaped
 * the way MonthCalendar wants it: an error message, or null.
 */
export async function moveVideoOnCalendar(id: string, date: string): Promise<string | null> {
  const res = await updateVideoAction(id, { publish_on: date });
  return res.error;
}

/**
 * The "add the video link" button. The first link makes the upload
 * this video is delivered through; every later one is a new version of
 * it, which clears the client's last verdict and, if they can already
 * see it, tells them a new cut is ready (0042's trigger).
 *
 * Takes a plain link or a pasted embed code.
 */
export async function setVideoLinkAction(videoId: string, pasted: string, label: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const url = linkFromPaste(pasted);
  if (!url) return { error: "That doesn’t look like a link. Paste the video’s link, or its embed code." };
  if (url.length > 1000) return { error: "That link is too long." };

  // A videographer can't write the schedule itself, so theirs goes
  // through 0058's add_video_link, which only lets them add the link
  // to a video of a client they film for, and does it all in one go.
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if ((me as { role?: string } | null)?.role === "videographer") {
    const { data: clientId } = await supabase.from("content_videos").select("client_id").eq("id", videoId).maybeSingle();
    const { error } = await supabase.rpc("add_video_link" as never, { target_video: videoId, link: url, fallback_title: label.slice(0, 200) } as never);
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883" || /add_video_link/.test(error.message)) {
        return { error: "Adding links isn’t switched on for videographers yet: database update 0058 still needs running." };
      }
      return { error: plain(error) };
    }
    refresh((clientId as { client_id: string } | null)?.client_id);
    revalidatePath("/app/my-clients");
    revalidatePath("/app/uploads");
    return { error: null };
  }

  const { data: video, error: vError } = await supabase
    .from("content_videos")
    .select("id, client_id, title, submission_id")
    .eq("id", videoId)
    .maybeSingle();
  if (vError) return { error: friendly(vError.message, vError.code) };
  if (!video) return { error: "That video isn’t there any more." };
  const v = video as { id: string; client_id: string; title: string | null; submission_id: string | null };

  let submissionId = v.submission_id;
  let version = 1;
  if (submissionId) {
    const { data: sub } = await supabase.from("submissions").select("current_version").eq("id", submissionId).maybeSingle();
    if (!sub) submissionId = null;
    else version = ((sub as { current_version: number }).current_version ?? 0) + 1;
  }

  if (!submissionId) {
    const title = (v.title?.trim() || label.trim() || "Video").slice(0, 200);
    const { data: created, error } = await supabase
      .from("submissions")
      .insert({ title, client_id: v.client_id, created_by: user.id, status: "submitted", visibility: "team_only" } as never)
      .select("id")
      .single();
    if (error || !created) return { error: friendly(error?.message ?? "violates row-level security", error?.code) };
    submissionId = (created as { id: string }).id;
  }

  const { error: versionError } = await supabase
    .from("submission_versions")
    .insert({ submission_id: submissionId, version, url, submitted_by: user.id } as never);
  if (versionError) return { error: `The link didn’t save: ${friendly(versionError.message, versionError.code)}` };

  if (submissionId !== v.submission_id) {
    const { data: linked, error } = await supabase
      .from("content_videos")
      .update({ submission_id: submissionId, updated_by: user.id } as never)
      .eq("id", v.id)
      .select("id");
    if (error || !wrote(linked)) return { error: friendly(error?.message ?? "violates row-level security", error?.code) };
  }

  refresh(v.client_id);
  revalidatePath("/app/uploads");
  revalidatePath("/app/portal/videos");
  return { error: null };
}

/**
 * The wrong link went in: put the right one on the current version
 * instead of making a new version. For a videographer this goes
 * through 0061's fix_video_link, which sends a video the client could
 * already see back for approval and tells the team.
 */
export async function fixVideoLinkAction(videoId: string, pasted: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const url = linkFromPaste(pasted);
  if (!url) return { error: "That doesn’t look like a link. Paste the video’s link, or its embed code." };
  if (url.length > 1000) return { error: "That link is too long." };

  const { data: video } = await supabase.from("content_videos").select("client_id, submission_id").eq("id", videoId).maybeSingle();
  const v = video as { client_id: string; submission_id: string | null } | null;
  if (!v) return { error: "That video isn’t there any more." };

  if (await isVideographer(supabase, user.id)) {
    const { error } = await supabase.rpc("fix_video_link" as never, { target_video: videoId, link: url } as never);
    if (error) return { error: missingFn(error, "fix_video_link") ? NEEDS_0061 : plain(error) };
  } else {
    if (!v.submission_id) return { error: "That video has no link to correct yet. Add one first." };
    const { data: sub } = await supabase.from("submissions").select("current_version").eq("id", v.submission_id).maybeSingle();
    const version = (sub as { current_version: number } | null)?.current_version ?? 0;
    if (version < 1) return { error: "That video has no link to correct yet. Add one first." };
    const { data, error } = await supabase
      .from("submission_versions")
      .update({ url, stream_url: null } as never)
      .eq("submission_id", v.submission_id)
      .eq("version", version)
      .select("id");
    if (error) return { error: friendly(error.message, error.code) };
    if (!wrote(data)) return { error: "You can’t change this video’s link." };
  }

  refresh(v.client_id);
  revalidatePath("/app/my-clients");
  revalidatePath("/app/uploads");
  revalidatePath("/app/portal/videos");
  return { error: null };
}

/**
 * The CEO or operations approving a video: it is marked approved and
 * the client can watch it (and approve or ask for changes, if their
 * package has a review step). The database tells them it is ready.
 * Since 0060 nobody else can show a video to the client.
 */
export async function approveVideoAction(submissionId: string): Promise<VideoResult> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role;
  if (role !== "ceo" && role !== "operations_manager") {
    return { error: "Only the CEO or operations can approve a video for the client." };
  }
  const { data, error } = await supabase
    .from("submissions")
    .update({ status: "approved", visibility: "team_and_client" } as never)
    .eq("id", submissionId)
    .select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: "You can’t approve this video." };
  refresh((data as { client_id: string }[])[0]?.client_id);
  revalidatePath("/app/uploads");
  revalidatePath("/app/portal/videos");
  revalidatePath("/app/portal");
  return { error: null };
}

/**
 * Showing or hiding a video from the client. Showing it is approving
 * it, so that goes through approveVideoAction; this is kept for hiding.
 */
export async function sendVideoToClientAction(submissionId: string, share: boolean): Promise<VideoResult> {
  if (share) return approveVideoAction(submissionId);
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase
    .from("submissions")
    .update({ visibility: share ? "team_and_client" : "team_only" } as never)
    .eq("id", submissionId)
    .select("client_id");
  if (error) return { error: friendly(error.message, error.code) };
  if (!wrote(data)) return { error: "You can’t share this video." };
  refresh((data as { client_id: string }[])[0]?.client_id);
  revalidatePath("/app/portal/videos");
  revalidatePath("/app/portal");
  return { error: null };
}
