"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { updateVideoAction } from "@/app/app/videos/actions";

/**
 * Adding to and taking things off a client's calendar, from the
 * calendar itself (client page → Calendar). The same calendar is the
 * client's own, in their portal.
 *
 * Every write goes through the caller's own session: schedule_events'
 * rules (0018/0029) and 0081's decide who may (the CEO, or an
 * operations manager on that client). Times arrive as full timestamps
 * worked out in the browser, so a 10am booking is 10am where the
 * person booking it is.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function signedIn() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase: supabase as Db, user };
}

function friendly(message: string, code?: string): string {
  if (code === "42P01" || code === "PGRST205" || /client_calendar_hidden/.test(message)) {
    return "Removing this needs database update 0081 first (see WHICH_MIGRATIONS.sql).";
  }
  if (/row-level security|violates row-level/i.test(message)) {
    return "Only the CEO, or an operations manager on this client, can change their calendar.";
  }
  return plain({ message, code });
}

function refresh(clientId: string) {
  revalidatePath(`/app/clients/${clientId}`);
  revalidatePath("/app/portal/calendar");
  revalidatePath("/app/calendar");
}

function isoOk(v: string) {
  return typeof v === "string" && !Number.isNaN(Date.parse(v));
}

export interface BookingInput {
  startsAt: string;
  allDay: boolean;
  title: string;
  categoryId: string | null;
  location?: string | null;
}

/** Add something to one day of the client's calendar. */
export async function addBookingAction(clientId: string, input: BookingInput): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  const title = (input.title ?? "").trim().slice(0, 200);
  if (!title) return "Give it a name.";
  if (!isoOk(input.startsAt)) return "Pick a day.";
  const { data, error } = await supabase
    .from("schedule_events")
    .insert({
      title,
      starts_at: input.startsAt,
      all_day: Boolean(input.allDay),
      category_id: input.categoryId || null,
      location: input.location?.trim().slice(0, 200) || null,
      client_id: clientId,
      assigned_to: null,
    })
    .select("id");
  if (error) return friendly(error.message, error.code);
  if (!data?.length) return friendly("violates row-level security");
  refresh(clientId);
  return null;
}

/** Delete a booking from the client's calendar. */
export async function removeBookingAction(clientId: string, id: string): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  const { data, error } = await supabase.from("schedule_events").delete().eq("id", id).eq("client_id", clientId).select("id");
  if (error) return friendly(error.message, error.code);
  if (!data?.length) return friendly("violates row-level security");
  refresh(clientId);
  return null;
}

/** Move a booking to another day, keeping its time. */
export async function moveBookingAction(clientId: string, id: string, startsAt: string): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  if (!isoOk(startsAt)) return "Pick a day.";
  const { data: row } = await supabase.from("schedule_events").select("starts_at, ends_at").eq("id", id).eq("client_id", clientId).maybeSingle();
  if (!row) return "That isn't on the calendar any more.";
  const shift = Date.parse(startsAt) - Date.parse(row.starts_at);
  const endsAt = row.ends_at ? new Date(Date.parse(row.ends_at) + shift).toISOString() : null;
  const { data, error } = await supabase.from("schedule_events").update({ starts_at: startsAt, ends_at: endsAt }).eq("id", id).select("id");
  if (error) return friendly(error.message, error.code);
  if (!data?.length) return friendly("violates row-level security");
  refresh(clientId);
  return null;
}

/** Take a worked-out shoot day, or a posted video, off this client's calendar. */
export async function hideCalendarItemAction(clientId: string, item: string): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  if (!/^(shoot:\d{4}-\d{2}-\d{2}|video:[0-9a-f-]{36})$/.test(item)) return "That can't be removed.";
  const { data, error } = await supabase
    .from("client_calendar_hidden")
    .upsert({ client_id: clientId, item }, { onConflict: "client_id,item", ignoreDuplicates: true })
    .select("item");
  if (error) return friendly(error.message, error.code);
  if (!data) return friendly("violates row-level security");
  refresh(clientId);
  return null;
}

/** Put back everything that was taken off this client's calendar. */
export async function restoreCalendarAction(clientId: string): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  const { error } = await supabase.from("client_calendar_hidden").delete().eq("client_id", clientId);
  if (error) return friendly(error.message, error.code);
  refresh(clientId);
  return null;
}

/**
 * Move a worked-out shoot day: book a shoot day on the new day and
 * take the worked-out one off.
 */
export async function moveShootDayAction(clientId: string, fromDay: string, startsAt: string, title: string): Promise<string | null> {
  const { supabase, user } = await signedIn();
  if (!user) return "Not signed in.";
  if (!DAY.test(fromDay) || !isoOk(startsAt)) return "Pick a day.";
  const { data: cats } = await supabase.from("event_categories").select("id, name").order("position");
  const shoot = ((cats ?? []) as { id: string; name: string }[]).find((c) => /shoot/i.test(c.name));
  const added = await addBookingAction(clientId, { startsAt, allDay: true, title: title || "Shoot day", categoryId: shoot?.id ?? null });
  if (added) return added;
  return hideCalendarItemAction(clientId, `shoot:${fromDay}`);
}

/** A video's posting day: move it (the Videos schedule changes too), or take it off the schedule. */
export async function setVideoDayAction(clientId: string, videoId: string, day: string | null): Promise<string | null> {
  if (day !== null && !DAY.test(day)) return "Pick a day.";
  const res = await updateVideoAction(videoId, { publish_on: day });
  if (res.error) return res.error;
  refresh(clientId);
  return null;
}
