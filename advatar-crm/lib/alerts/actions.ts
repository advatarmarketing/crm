"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { VIEW_AS_HEADER } from "@/lib/view-as";
import { GROUPS, TIMES, WAYS } from "./kinds";
import { goodSub, pushKeys, sendTo, type Device, type Sub } from "./push";
import type { ProfileRole } from "@/lib/supabase/types";

// The generated types don't know 0092 yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const COOKIE = "alert_device";
const AGAIN = "That didn't save. Try again.";

/** Who's really here. Nobody, while looking at someone else's screen. */
async function who(): Promise<{ id: string; role: ProfileRole; supabase: Db } | null> {
  if (headers().get(VIEW_AS_HEADER)) return null;
  const supabase = createClient() as Db;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return data?.role ? { id: user.id, role: data.role, supabase } : null;
}

const remember = (id: string) => cookies().set(COOKIE, id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 400 * 86400 });

/** The key a browser needs to switch on. Null before 0092. */
export async function alertKeyAction(): Promise<string | null> {
  if (!(await who())) return null;
  return (await pushKeys(createAdminClient()))?.public_key ?? null;
}

export async function deviceOnAction(sub: Sub, label: string): Promise<{ error: string | null }> {
  const me = await who();
  if (!me) return { error: "Sign in as yourself first." };
  if (!goodSub(sub)) return { error: "This browser's notifications aren't supported. Try Chrome, Edge, Firefox or Safari." };
  const admin = createAdminClient() as Db;
  const { count } = await admin.from("push_devices").select("id", { count: "exact", head: true }).eq("user_id", me.id);
  if ((count ?? 0) >= 20) return { error: "You have a lot of devices on. Remove an old one first." };
  const now = new Date().toISOString();
  // A phone belongs to whoever switched it on last.
  const { data, error } = await admin
    .from("push_devices")
    .upsert({ user_id: me.id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, label: label.replace(/[^\w .,()'-]/g, "").slice(0, 60) || "A device", seen_at: now, fails: 0, last_error: null }, { onConflict: "endpoint" })
    .select("id")
    .single();
  if (error) return { error: "Notifications aren't set up yet. The CEO runs database update 0092 first." };
  remember(data.id);
  revalidatePath("/app/settings/notifications");
  return { error: null };
}

export async function deviceOffAction(id: string | null): Promise<{ error: string | null }> {
  const me = await who();
  const which = id ?? cookies().get(COOKIE)?.value ?? null;
  if (!me || !which || !/^[0-9a-f-]{36}$/i.test(which)) return { error: AGAIN };
  await (createAdminClient() as Db).from("push_devices").delete().eq("id", which).eq("user_id", me.id);
  revalidatePath("/app/settings/notifications");
  return { error: null };
}

export async function testAlertAction(): Promise<{ error: string | null; sent?: number }> {
  const me = await who();
  if (!me) return { error: "Sign in as yourself first." };
  const admin = createAdminClient() as Db;
  const keys = await pushKeys(admin);
  const { data } = await admin.from("push_devices").select("id, user_id, endpoint, p256dh, auth, fails, last_ok_at").eq("user_id", me.id);
  const devices = (data ?? []) as Device[];
  if (!keys || !devices.length) return { error: "Switch them on first." };
  const { count } = await me.supabase.from("notifications").select("id", { count: "exact", head: true }).eq("read", false);
  const ok = await Promise.all(devices.map((d) => sendTo(admin, keys, d, { title: "It works", body: "This is how we'll let you know.", tag: "test", url: "/app/settings/notifications", badge: count ?? 0, must: true }, { urgent: true, ttl: 300 })));
  const sent = ok.filter(Boolean).length;
  revalidatePath("/app/settings/notifications");
  return sent ? { error: null, sent } : { error: "It didn't go through. Switch them off and on again on this device." };
}

export async function saveAlertSettingsAction(input: { ways: Record<string, string>; quiet: boolean; from: string; to: string }): Promise<{ error: string | null }> {
  const me = await who();
  if (!me) return { error: "Sign in as yourself first." };
  if (!TIMES.includes(input.from) || !TIMES.includes(input.to)) return { error: "Pick a time." };
  const ways = Object.fromEntries(GROUPS[me.role].filter((g) => WAYS.some((w) => w.key === input.ways[g.key])).map((g) => [g.key, input.ways[g.key]]));
  const { error } = await me.supabase.from("alert_settings").upsert({ user_id: me.id, ways, quiet: Boolean(input.quiet), quiet_from: input.from, quiet_to: input.to, updated_at: new Date().toISOString() });
  return { error: error ? AGAIN : null };
}

/** The CEO: who answers new enquiries, the backup, and urgent ones at night. */
export async function saveAlertTeamAction(input: { person: string | null; backup: string | null; urgent: boolean }): Promise<{ error: string | null }> {
  const me = await who();
  if (me?.role !== "ceo") return { error: "Only the CEO can change this." };
  if (input.person && input.person === input.backup) return { error: "Pick someone different as the backup." };
  const ids = [input.person, input.backup].filter(Boolean) as string[];
  if (ids.length) {
    const { data } = await me.supabase.from("profiles").select("id").in("id", ids).in("role", ["ceo", "operations_manager", "staff"]);
    if ((data ?? []).length !== ids.length) return { error: "Pick someone on the team." };
    const { data: training } = await me.supabase.from("sales_people").select("person_id").eq("step", 0).in("person_id", ids);
    if (training?.length) return { error: "They're still in sales training, so they can't have real leads yet." };
  }
  const { data, error } = await me.supabase.from("system_settings").update({ enquiry_person: input.person, enquiry_backup: input.backup, urgent_in_quiet: Boolean(input.urgent) }).eq("id", true).select("id");
  if (error || !data?.length) return { error: AGAIN };
  revalidatePath("/app/settings/notifications");
  return { error: null };
}
