"use client";

import { plain } from "@/lib/plain-error";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MonthCalendar, type CalendarEditor, type CalendarMarker, type MarkerAction } from "@/components/MonthCalendar";
import { loadVideos, todayKey } from "@/lib/videos";
import { clientCategories, clientEvents, clientVideoMarkers, loadHidden } from "@/lib/client-calendar";
import {
  addBookingAction,
  hideCalendarItemAction,
  moveBookingAction,
  moveShootDayAction,
  removeBookingAction,
  restoreCalendarAction,
  setVideoDayAction,
} from "@/app/app/clients/[id]/calendar-actions";
import { SchedulePanel, type EventCategory, type ScheduleEntry } from "@/components/SchedulePanel";

/**
 * One client's diary, on their own record.
 *
 * This is the same calendar the client sees in their portal, shown
 * where the work is planned rather than only where it is read. It
 * replaces the shooting schedule that used to sit in the content
 * plan: that was prose about weeks, typed by hand and immediately out
 * of date. A shoot date belongs somewhere it can be booked, moved and
 * turned into a notification.
 *
 * Data is fetched here rather than on the page, and only when the tab
 * is opened — the same arrangement PlannerDocument uses, and for the
 * same reason: most visits to a client record never open this tab,
 * and two queries on every page load to serve the few that do is a
 * poor trade.
 *
 * `editable` renders the add/remove controls; `schedule_events`' RLS
 * (0018, rescoped in 0029) decides whether the write is actually
 * allowed. An operations manager gets it on their own clients, the
 * CEO everywhere, and a failed insert surfaces the database's own
 * message rather than being second-guessed here.
 *
 * A wide window is loaded at once — three months back, nine forward —
 * so paging between months never waits on the network. Same span the
 * client's own calendar uses.
 */
export function ClientCalendarPanel({
  clientId,
  editable = true,
}: {
  clientId: string;
  editable?: boolean;
}) {
  const [events, setEvents] = useState<ScheduleEntry[] | null>(null);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [markers, setMarkers] = useState<CalendarMarker[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [hiddenCount, setHiddenCount] = useState(0);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 9, 1);

      const [{ data: rows, error: eventsError }, { data: cats }, vids, hidden] = await Promise.all([
        supabase
          .from("schedule_events")
          .select("id, title, starts_at, ends_at, all_day, location, category_id, client_id, assigned_to")
          .eq("client_id", clientId)
          .gte("starts_at", from.toISOString())
          .lt("starts_at", to.toISOString())
          .order("starts_at"),
        supabase.from("event_categories").select("id, name, colour").order("position"),
        loadVideos(supabase, { clientId, from: todayKey(from), to: todayKey(to), withPosted: true }),
        loadHidden(supabase, clientId),
      ]);

      if (cancelled) return;

      if (eventsError) {
        setError(plain(eventsError));
        setEvents([]);
        return;
      }

      const list = (rows ?? []) as unknown as ScheduleEntry[];
      const allCats = (cats ?? []) as unknown as EventCategory[];
      setEvents(list);
      setCategories(allCats);
      setHiddenCount(hidden.size);
      setMarkers(clientVideoMarkers(vids.videos, vids.uploads, { events: clientEvents(list, allCats), categories: allCats, hidden }));
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [clientId, version]);

  // Runs an action, then loads the calendar again so it shows what was saved.
  const after = (p: Promise<string | null>) => p.then((err) => (err ? err : (reload(), null)));
  /** Local midnight, or the time given, on that day: what the person booking means. */
  const at = (day: string, time = "") => new Date(`${day}T${time || "00:00"}`).toISOString();

  const editor: CalendarEditor | undefined = editable
    ? {
        categories: clientCategories(categories),
        addEntry: (day, input) =>
          after(addBookingAction(clientId, { startsAt: at(day, input.time), allDay: !input.time, title: input.title, categoryId: input.categoryId, location: input.location })),
        removeEntry: (e) => after(removeBookingAction(clientId, e.id)),
        moveEntry: (e, day) => {
          const t = e.all_day ? "" : new Date(e.starts_at).toTimeString().slice(0, 5);
          return after(moveBookingAction(clientId, e.id, at(day, t)));
        },
        markerActions: (m): MarkerAction[] => {
          const ref = m.ref;
          if (!ref) return [];
          if (ref.type === "shoot") {
            return [
              { label: "Move to another day", kind: "move", testId: "cal-move", run: (day) => after(moveShootDayAction(clientId, ref.day, at(day!), m.title)) },
              {
                label: "Remove",
                kind: "remove",
                testId: "cal-remove",
                confirm: "Take this shoot day off their calendar? The videos stay on the schedule.",
                run: () => after(hideCalendarItemAction(clientId, `shoot:${ref.day}`)),
              },
            ];
          }
          if (ref.posted) {
            return [
              {
                label: "Remove from calendar",
                kind: "remove",
                testId: "cal-remove",
                confirm: "Take this posted video off their calendar? The video itself isn't changed.",
                run: () => after(hideCalendarItemAction(clientId, `video:${ref.id}`)),
              },
            ];
          }
          return [
            { label: "Move to another day", kind: "move", testId: "cal-move", run: (day) => after(setVideoDayAction(clientId, ref.id, day!)) },
            {
              label: "Take off the calendar",
              kind: "remove",
              testId: "cal-remove",
              confirm: "Take this video off the calendar? It goes back to \"not scheduled yet\" on the Videos schedule, where you can give it a new day.",
              run: () => after(setVideoDayAction(clientId, ref.id, null)),
            },
          ];
        },
        footer:
          hiddenCount > 0 ? (
            <p style={{ fontFamily: "var(--font-body)", fontSize: 12.5, color: "var(--text-3)", margin: "14px 0 0" }}>
              {hiddenCount} {hiddenCount === 1 ? "item has" : "items have"} been taken off this calendar.{" "}
              <button
                type="button"
                className="dl-link"
                data-testid="cal-restore"
                onClick={async () => {
                  if (!window.confirm("Put back everything that was taken off this calendar?")) return;
                  const err = await after(restoreCalendarAction(clientId));
                  if (err) setError(err);
                }}
              >
                Put them back
              </button>
            </p>
          ) : null,
      }
    : undefined;

  if (events === null) {
    return (
      <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-3)" }}>
        Loading the calendar…
      </p>
    );
  }

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const upcoming = events.filter((e) => new Date(e.starts_at) >= startOfToday);

  return (
    <div style={{ maxWidth: 900 }}>
      <p
        style={{
          fontFamily: "var(--font-body)",
          fontSize: 13,
          color: "var(--text-2)",
          margin: "0 0 20px",
          maxWidth: "62ch",
        }}
      >
        Posting days (▶), shoot days (●) and bookings for this client. The
        calendar below is exactly what they see in their portal. Shoot days come
        from each video&rsquo;s filming date unless you book one. Edits, working
        time and team sessions stay in the list underneath for the team, and
        are never shown to the client.{" "}
        {editable
          ? "Click any day to add something to it, or to move or remove what's on it. Anything added here is attached to this client. To put it on a particular videographer's schedule as well, add it from the Calendar tab instead."
          : ""}
      </p>

      {error && (
        <p style={{ color: "var(--status-closed)", fontFamily: "var(--font-body)", fontSize: 13 }}>
          {error}
        </p>
      )}

      <MonthCalendar events={clientEvents(events, categories)} categories={clientCategories(categories)} markers={markers} editor={editor} />

      <section style={{ marginTop: 36 }}>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: 20, margin: "0 0 14px" }}>
          Coming up
        </h2>
        <SchedulePanel
          key={version}
          initialEvents={upcoming}
          editable={editable}
          // Fixed, not picked: you are looking at one client's
          // calendar, so an entry added here belongs to them. With no
          // `clients` list passed, SchedulePanel leaves the picker out
          // entirely rather than showing a one-option dropdown.
          defaultClient={clientId}
          categories={categories}
          emptyMessage={
            editable
              ? "Nothing booked from today onwards."
              : "Nothing booked in from today onwards."
          }
        />
      </section>
    </div>
  );
}
