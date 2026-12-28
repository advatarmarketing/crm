"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { addDays, guessAmount } from "@/lib/daily";

/**
 * Daily tasks (0073). Every row is the signed-in person's own: the
 * owner-only policies are what keep it private, these just tidy the
 * input and explain problems in plain words.
 */

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_RUN = "Daily tasks start once database update 0073 has been run in Supabase.";
const explain = (m?: string) => (/daily_|does not exist|could not find/i.test(m ?? "") ? NOT_RUN : plain(m, "That didn't save. Try again."));

async function me() {
  // The generated table types predate 0073.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user: user as { id: string } | null };
}

const tidy = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function amountOf(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 1000000 ? Math.round(n * 100) / 100 : null;
}

function done() {
  revalidatePath("/app/todo");
  revalidatePath("/app/dashboard");
  revalidatePath("/app/my-dashboard");
}

/** A new group, which becomes the one in use; the old one is kept but put away. */
export async function createDailyGroup(name: string, copyFrom: string | null): Promise<Res<{ id: string }>> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const n = tidy(name, 80);
  if (!n) return { ok: false, error: "Give the group a name." };

  const { data: current, error: curErr } = await supabase.from("daily_groups").select("id, pinned").eq("active", true).maybeSingle();
  if (curErr) return { ok: false, error: explain(curErr.message) };
  if (current) {
    const { error } = await supabase.from("daily_groups").update({ active: false, retired_at: new Date().toISOString() }).eq("id", current.id);
    if (error) return { ok: false, error: explain(error.message) };
  }
  const { data: made, error } = await supabase
    .from("daily_groups")
    .insert({ name: n, active: true, pinned: current ? Boolean(current.pinned) : false })
    .select("id")
    .single();
  if (error || !made) {
    // Put the old one back rather than leave nothing in use.
    if (current) await supabase.from("daily_groups").update({ active: true, retired_at: null }).eq("id", current.id);
    return { ok: false, error: explain(error?.message) };
  }
  if (current) await supabase.from("daily_groups").update({ pinned: false }).eq("id", current.id);

  // Start from an earlier group's tasks, to improve on them.
  if (copyFrom) {
    const { data: tasks } = await supabase
      .from("daily_tasks")
      .select("text, amount, unit, position")
      .eq("group_id", copyFrom)
      .is("removed_at", null)
      .order("position");
    const rows = ((tasks ?? []) as { text: string; amount: number | null; unit: string | null; position: number }[]).map((t, i) => ({
      group_id: made.id,
      text: t.text,
      amount: t.amount,
      unit: t.unit,
      position: i,
    }));
    if (rows.length) await supabase.from("daily_tasks").insert(rows);
  }
  done();
  return { ok: true, id: made.id };
}

/** Put an old group back in use (the current one is put away). */
export async function activateDailyGroup(id: string): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { data: current } = await supabase.from("daily_groups").select("id, pinned").eq("active", true).maybeSingle();
  if (current?.id === id) return { ok: true };
  if (current) {
    const { error } = await supabase.from("daily_groups").update({ active: false, pinned: false, retired_at: new Date().toISOString() }).eq("id", current.id);
    if (error) return { ok: false, error: explain(error.message) };
  }
  const { error } = await supabase
    .from("daily_groups")
    .update({ active: true, retired_at: null, pinned: current ? Boolean(current.pinned) : false })
    .eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

export async function renameDailyGroup(id: string, name: string): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const n = tidy(name, 80);
  if (!n) return { ok: false, error: "Give the group a name." };
  const { error } = await supabase.from("daily_groups").update({ name: n }).eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

export async function pinDailyGroup(id: string, pinned: boolean): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { error } = await supabase.from("daily_groups").update({ pinned }).eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

/** Deletes a put-away group and everything ticked in it. */
export async function deleteDailyGroup(id: string): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { data: g } = await supabase.from("daily_groups").select("active").eq("id", id).maybeSingle();
  if (g?.active) return { ok: false, error: "That group is in use. Start a new group (or use an older one) first." };
  const { error } = await supabase.from("daily_groups").delete().eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

/**
 * A number in the task ("Read 2 pages of Qur'an") is what each day counts
 * for on Daily data (2 pages); anything else counts days done.
 */
export async function addDailyTask(groupId: string, text: string): Promise<Res<{ task: { id: string; position: number; created_at: string } }>> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const t = tidy(text, 200);
  if (!t) return { ok: false, error: "Write the task first." };
  const g = guessAmount(t);
  const a = g ? amountOf(g.amount) : null;
  const u = a && g ? tidy(g.unit, 40) || null : null;
  const { data: last } = await supabase.from("daily_tasks").select("position").eq("group_id", groupId).order("position", { ascending: false }).limit(1);
  const position = ((last ?? [])[0]?.position ?? -1) + 1;
  const { data, error } = await supabase
    .from("daily_tasks")
    .insert({ group_id: groupId, text: t, amount: u ? a : null, unit: u, position })
    .select("id, position, created_at")
    .single();
  if (error || !data) return { ok: false, error: explain(error?.message) };
  done();
  return { ok: true, task: data };
}

export async function updateDailyTask(id: string, text: string): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const t = tidy(text, 200);
  if (!t) return { ok: false, error: "The task can't be empty." };
  const g = guessAmount(t);
  const a = g ? amountOf(g.amount) : null;
  const u = a && g ? tidy(g.unit, 40) || null : null;
  const { error } = await supabase.from("daily_tasks").update({ text: t, amount: u ? a : null, unit: u }).eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

/** Removes a task. One that has been ticked is kept (hidden) so its totals stay on Daily data. */
export async function removeDailyTask(id: string): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const { count } = await supabase.from("daily_checks").select("id", { count: "exact", head: true }).eq("task_id", id);
  const { error } = count
    ? await supabase.from("daily_tasks").update({ removed_at: new Date().toISOString() }).eq("id", id)
    : await supabase.from("daily_tasks").delete().eq("id", id);
  if (error) return { ok: false, error: explain(error.message) };
  done();
  return { ok: true };
}

/** The order after dragging: ids top to bottom. */
export async function reorderDailyTasks(groupId: string, ids: string[]): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  const list = ids.filter((x) => typeof x === "string").slice(0, 500);
  const results = await Promise.all(list.map((id, i) => supabase.from("daily_tasks").update({ position: i }).eq("id", id).eq("group_id", groupId)));
  const bad = results.find((r: { error: { message: string } | null }) => r.error);
  if (bad) return { ok: false, error: explain(bad.error.message) };
  done();
  return { ok: true };
}

/**
 * Ticks (or unticks) a task for today. The day comes from the person's
 * browser (their own calendar day), so it's checked against today give
 * or take a time zone.
 */
export async function tickDailyTask(taskId: string, day: string, done_: boolean): Promise<Res> {
  const { supabase, user } = await me();
  if (!user) return { ok: false, error: "Please sign in again." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "That day isn't valid." };
  const utc = new Date().toISOString().slice(0, 10);
  if (day < addDays(utc, -1) || day > addDays(utc, 1)) return { ok: false, error: "Only today can be ticked. Refresh the page." };
  if (done_) {
    const { data: task } = await supabase.from("daily_tasks").select("amount, unit").eq("id", taskId).maybeSingle();
    if (!task) return { ok: false, error: "That task has gone. Refresh the page." };
    const { error } = await supabase
      .from("daily_checks")
      .upsert({ task_id: taskId, day, amount: task.unit ? task.amount : null }, { onConflict: "task_id,day", ignoreDuplicates: true });
    if (error) return { ok: false, error: explain(error.message) };
  } else {
    const { error } = await supabase.from("daily_checks").delete().eq("task_id", taskId).eq("day", day);
    if (error) return { ok: false, error: explain(error.message) };
  }
  revalidatePath("/app/dashboard");
  revalidatePath("/app/my-dashboard");
  return { ok: true };
}
