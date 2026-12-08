import { STAGE_LABEL, videoLabel, videoStage, type ContentVideo, type LinkedUpload } from "@/lib/videos";
import { stepDue } from "@/lib/deadlines";
import type { CalendarMarker } from "@/components/MonthCalendar";
import type { EventCategory, ScheduleEntry } from "@/components/SchedulePanel";

/**
 * What a client's calendar shows: the same in their portal and on the
 * Calendar tab of their record in the CRM.
 *
 *   - Every day a video goes out (▶).
 *   - Filming days: the Monday "Film" to-do of each video's week, the
 *     same day the videographer is given (lib/deadlines). Several
 *     videos filmed together show as one shoot day. A day the team has
 *     booked a "Shoot day" for this client is shown as that booking
 *     instead, so it is never on the calendar twice.
 *   - Bookings attached to the client, except the kinds that are only
 *     about how the team works (editing, working time, internal
 *     sessions), which mean nothing to a client.
 */

/** Calendar kinds the team uses for itself; kept off the client's calendar. */
export function isTeamOnlyCategory(name: string | null | undefined): boolean {
  return /^\s*(edit|editing|dedicated working time|joint session|class)\b/i.test(name ?? "");
}

export function clientCategories(categories: EventCategory[]): EventCategory[] {
  return categories.filter((c) => !isTeamOnlyCategory(c.name));
}

export function clientEvents(events: ScheduleEntry[], categories: EventCategory[]): ScheduleEntry[] {
  const teamOnly = new Set(categories.filter((c) => isTeamOnlyCategory(c.name)).map((c) => c.id));
  return events.filter((e) => !e.category_id || !teamOnly.has(e.category_id));
}

function londonDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

/** The day a video sits on a calendar: the day it actually went out once posted, else its planned day. */
export function videoDay(v: Pick<ContentVideo, "publish_on" | "posted_at">): string {
  return v.posted_at ? londonDay(v.posted_at) : v.publish_on ?? "";
}

export function clientVideoMarkers(
  videos: ContentVideo[],
  uploads: Map<string, LinkedUpload>,
  opts: { events?: ScheduleEntry[]; categories?: EventCategory[]; videoHref?: (v: ContentVideo) => string | null } = {}
): CalendarMarker[] {
  const markers: CalendarMarker[] = [];
  // Planned, or posted (a posted video sits on the day it went out, even
  // with no planned date).
  const dated = videos.filter((v) => v.publish_on || v.posted_at);

  for (const v of dated) {
    const stage = videoStage(v, v.submission_id ? uploads.get(v.submission_id) : null);
    // Once it has gone out, the day it actually went out: a video
    // posted on another day than planned shows on the day it was posted.
    markers.push({
      id: v.id,
      date: videoDay(v),
      kind: "video",
      title: `${v.posted_at ? "Posted" : "Posting"}: ${videoLabel(v)}`,
      detail: [v.title && v.pillar ? v.pillar : null, STAGE_LABEL[stage].client].filter(Boolean).join(" · "),
      href: opts.videoHref ? opts.videoHref(v) : null,
    });
  }

  // Days with a shoot already booked for this client.
  const shootCat = new Set((opts.categories ?? []).filter((c) => /shoot/i.test(c.name)).map((c) => c.id));
  const booked = new Set((opts.events ?? []).filter((e) => e.category_id && shootCat.has(e.category_id)).map((e) => londonDay(e.starts_at)));

  const byDay = new Map<string, ContentVideo[]>();
  for (const v of dated) {
    // Nothing left to film once it has gone out or the cut is in.
    if (v.posted_at || !v.publish_on) continue;
    const stage = videoStage(v, v.submission_id ? uploads.get(v.submission_id) : null);
    if (stage !== "planned") continue;
    const day = stepDue(v.publish_on!, "film");
    if (booked.has(day)) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), v]);
  }
  for (const [day, list] of byDay) {
    markers.push({
      id: `shoot-${day}`,
      date: day,
      kind: "shoot",
      title: list.length === 1 ? "Shoot day" : `Shoot day · ${list.length} videos`,
      detail: list.map((v) => videoLabel(v)).join(", "),
      href: null,
    });
  }
  return markers;
}
