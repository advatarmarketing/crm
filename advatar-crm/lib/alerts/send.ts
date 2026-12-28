import { plain } from "@/lib/plain-error";
import "server-only";
import { sendEmail, emailIsConfigured } from "@/lib/email";
import { siteUrl } from "@/lib/site-url";
import { loadClientMeters } from "@/lib/client-work";
import { checkBehind, draftMonthReports } from "@/lib/happy/month";
import { keepTruths } from "@/lib/business/load";
import { checkMoods } from "@/lib/happy/moods";
import type { ProfileRole } from "@/lib/supabase/types";
import { isQuiet, lookOf, tagOf, wayFor, wordsFor, type AlertRow } from "./kinds";
import { goodEndpoint, isApple, pushKeys, sendTo, type Device } from "./push";

/**
 * Sends what the bell already has to people's phones and inboxes (0092). Called the
 * moment something new comes in, and every 5 minutes. Safe to run twice at once: a row
 * is claimed before it's sent, so it can only ever go once.
 *
 * Before 0092 is run it only sends the emails, as it always did.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const CLIENT_A_DAY = 2;
const EMAIL_AFTER_MS = 60 * 60000;
/** Never email about something this old, for example if email is switched on months later. */
const TOO_OLD_MS = 3 * 86400000;

interface Row extends AlertRow {
  read: boolean;
  created_at: string;
  push_until: string | null;
  pushed_at: string | null;
  pushed_to: number | null;
}

interface Person {
  role: ProfileRole;
  toured: string | null;
  ways: Record<string, unknown> | null;
  quiet: boolean;
  from: string;
  to: string;
  devices: Device[];
}

async function peopleFor(admin: Db, ids: string[]): Promise<Map<string, Person>> {
  const [{ data: profiles }, settings, devices] = await Promise.all([
    admin.from("profiles").select("id, role, tour_seen_at").in("id", ids),
    admin.from("alert_settings").select("user_id, ways, quiet, quiet_from, quiet_to").in("user_id", ids),
    admin.from("push_devices").select("id, user_id, endpoint, p256dh, auth, fails, last_ok_at").in("user_id", ids),
  ]);
  return new Map(
    ((profiles ?? []) as { id: string; role: ProfileRole; tour_seen_at: string | null }[]).map((p) => {
      const s = ((settings.data ?? []) as { user_id: string; ways: Record<string, unknown>; quiet: boolean; quiet_from: string; quiet_to: string }[]).find((x) => x.user_id === p.id);
      return [p.id, { role: p.role, toured: p.tour_seen_at, ways: s?.ways ?? null, quiet: s?.quiet ?? true, from: s?.quiet_from ?? "21:00", to: s?.quiet_to ?? "08:00", devices: ((devices.data ?? []) as Device[]).filter((d) => d.user_id === p.id && goodEndpoint(d.endpoint)) }];
    })
  );
}

export async function runAlerts(admin: Db, now = new Date()): Promise<Record<string, unknown>> {
  const began = Date.now();
  // Calls in 15 minutes, late steps and the rest. Does nothing before 0092.
  const due = await admin.rpc("alerts_due");
  const ready = !due.error;
  const keys = ready ? await pushKeys(admin) : null;
  if (keys) {
    await admin.from("push_keys").update({ told_at: new Date().toISOString() }).eq("id", true);
    await runningLow(admin, now).catch(() => {});
  }
  // Early warnings (0095). Before it's run, these do nothing.
  await checkMoods(admin, now).catch(() => 0);
  const happy = await admin.rpc("happy_due");
  // Leads to call (0096), before the pushes go out.
  await admin.rpc("leads_due");
  // Decisions and the CEO's Monday check (0097).
  await admin.rpc("business_due");
  const pushed = keys ? await sendPushes(admin, keys, now) : 0;
  const emails = await sendEmails(admin, ready, now);
  // Month-end reports are slow to write, so they go last and only while there's time left.
  const drafted = happy.error ? 0 : await draftMonthReports(admin, now, began + 20000).catch(() => 0);
  // Once a day: which lines about our next size are true.
  await keepTruths(admin, now).catch(() => {});
  return { pushed, ...emails, ...(drafted ? { drafted } : {}) };
}

async function sendPushes(admin: Db, keys: { public_key: string; private_key: string }, now: Date): Promise<number> {
  const { data, error } = await admin
    .from("notifications")
    .select("id, user_id, kind, title, body, href, read, created_at, push_until, pushed_at, pushed_to, nudge")
    .eq("push_pending", true)
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = (error ? [] : data ?? []) as Row[];
  if (!rows.length) return 0;
  const people = await peopleFor(admin, [...new Set(rows.map((r) => r.user_id))]);
  const { data: sys } = await admin.from("system_settings").select("urgent_in_quiet").maybeSingle();

  // In-memory decisions first; the claim below is what makes them happen once.
  const claim = async (ids: string[], patch: Record<string, unknown>) => {
    if (!ids.length) return new Set<string>();
    const { data: got } = await admin.from("notifications").update({ push_pending: false, ...patch }).in("id", ids).eq("push_pending", true).select("id");
    return new Set(((got ?? []) as { id: string }[]).map((x) => x.id));
  };

  const drop: string[] = [];
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const p = people.get(r.user_id);
    const look = p && lookOf(r.kind, p.role);
    const way = p && look ? wayFor(p.role, look.group, p.ways) : "bell";
    const early = p?.role === "client" && (!p.toured || r.created_at < p.toured);
    const over = r.read || (r.push_until && r.push_until < now.toISOString()) || Date.parse(r.created_at) < now.getTime() - 86400000;
    if (!p || !look || over || early || !p.devices.length || (way !== "both" && way !== "phone")) {
      drop.push(r.id);
      continue;
    }
    if (p.quiet && isQuiet(now, p.from, p.to) && !(look.urgent && sys?.urgent_in_quiet && p.role !== "client")) continue; // waits for the morning
    const key = `${r.user_id}|${tagOf(r, p.role)}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const watch = new Date(now.getTime() + 10 * 60000).toISOString();
  // Nobody's phone is on for these, but an unopened enquiry still gets chased.
  const enquiries = new Set(rows.filter((r) => r.kind === "website_enquiry" && !r.read).map((r) => r.id));
  await claim(drop.filter((id) => !enquiries.has(id)), {});
  await claim(drop.filter((id) => enquiries.has(id)), { nudge_at: watch });

  let sent = 0;
  for (const [key, list] of groups) {
    const userId = key.split("|")[0];
    const p = people.get(userId)!;
    const look = lookOf(list[0].kind, p.role);
    const at = new Date().toISOString();

    if (p.role === "client") {
      const day = now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
      const { data: today } = await admin.from("notifications").select("pushed_at").eq("user_id", userId).gt("pushed_to", 0).gte("pushed_at", new Date(now.getTime() - 86400000).toISOString());
      const times = new Set(((today ?? []) as { pushed_at: string }[]).filter((x) => new Date(x.pushed_at).toLocaleDateString("en-CA", { timeZone: "Europe/London" }) === day).map((x) => x.pushed_at));
      if (times.size >= CLIENT_A_DAY) {
        await claim(list.map((r) => r.id), {});
        continue;
      }
    }

    const mine = await claim(list.map((r) => r.id), { pushed_at: at, pushed_to: 0, ...(list[0].kind === "website_enquiry" ? { nudge_at: watch } : {}) });
    const took = list.filter((r) => mine.has(r.id));
    if (!took.length) continue;

    // Ones of the same kind they haven't opened yet are counted in, and replace the last card.
    let count = took.length;
    const { count: unread } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false);
    if (look.many) {
      const { data: before } = await admin.from("notifications").select("id").eq("user_id", userId).eq("kind", took[0].kind).eq("read", false).gt("pushed_to", 0).gte("created_at", new Date(now.getTime() - 86400000).toISOString()).limit(200);
      count += ((before ?? []) as { id: string }[]).filter((x) => !mine.has(x.id)).length;
    }
    const words = wordsFor(took, count, p.role);
    const payload = { ...words, tag: tagOf(took[0], p.role), url: `/app/open?n=${took[0].id}`, badge: unread ?? count };
    const ok = await Promise.all(p.devices.map((d) => sendTo(admin, keys, d, isApple(d.endpoint) ? { ...payload, must: true } : payload, { urgent: look.urgent || look.own, ttl: took[0].push_until ? Math.max(60, Math.round((Date.parse(took[0].push_until) - now.getTime()) / 1000)) : 86400 })));
    const n = ok.filter(Boolean).length;
    if (n) {
      sent += 1;
      await admin.from("notifications").update({ pushed_to: n }).in("id", [...mine]);
    }
  }
  return sent;
}

async function sendEmails(admin: Db, ready: boolean, now: Date) {
  if (!emailIsConfigured()) return { sent: 0, skipped: "Email is not configured. Set RESEND_API_KEY and EMAIL_FROM to turn it on. The bell and phone alerts work regardless." };
  const { data, error } = await admin
    .from("notifications")
    .select(ready ? "id, user_id, kind, title, body, href, read, created_at, pushed_at, pushed_to, push_pending" : "id, user_id, kind, title, body, href, read, created_at")
    .eq("email_pending", true)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return { sent: 0, error: plain(error) };
  const rows = (data ?? []) as Row[];
  if (!rows.length) return { sent: 0 };

  const ids = [...new Set(rows.map((r) => r.user_id))];
  const people = ready ? await peopleFor(admin, ids) : new Map<string, Person>();
  // Where to write to: the address they asked for (profiles.notify_email), else the one they sign in with.
  const [{ data: users }, { data: profiles }] = await Promise.all([admin.auth.admin.listUsers({ page: 1, perPage: 1000 }), admin.from("profiles").select("id, notify_email")]);
  const asked = new Map(((profiles ?? []) as { id: string; notify_email: string | null }[]).map((p) => [p.id, p.notify_email?.trim() || null]));
  const login = new Map(((users?.users ?? []) as { id: string; email?: string }[]).map((u) => [u.id, u.email ?? null]));
  const base = siteUrl();

  let sent = 0;
  const failures: string[] = [];
  for (const row of rows) {
    const p = people.get(row.user_id);
    let go: "now" | "later" | "never" = "now";
    if (now.getTime() - Date.parse(row.created_at) > TOO_OLD_MS) go = "never";
    else if (p) {
      const way = wayFor(p.role, lookOf(row.kind, p.role).group, p.ways);
      if (way === "bell" || way === "phone") go = "never";
      else if (way === "both" && p.devices.length) {
        const failed = row.pushed_at && row.pushed_to === 0 && now.getTime() - Date.parse(row.pushed_at) > 60000;
        go = row.read ? "never" : failed || now.getTime() - Date.parse(row.created_at) >= EMAIL_AFTER_MS ? "now" : "later";
      }
    }
    if (go === "later") continue;
    const to = asked.get(row.user_id) ?? login.get(row.user_id);
    // Claimed first, so two runs at once can't both send it.
    const { data: got } = await admin.from("notifications").update({ email_pending: false }).eq("id", row.id).eq("email_pending", true).select("id");
    if (!got?.length || go === "never" || !to) continue;

    const result = await sendEmail({ to, subject: row.title, text: row.body ?? row.title, actionUrl: base && row.href ? `${base}${row.href}` : undefined, actionLabel: "Open in the CRM" });
    if (result.sent) {
      await admin.from("notifications").update({ email_sent_at: new Date().toISOString() }).eq("id", row.id);
      sent += 1;
    } else if (result.reason === "failed") {
      // Back in the queue: a bad minute at the email company shouldn't lose it.
      await admin.from("notifications").update({ email_pending: true }).eq("id", row.id);
      failures.push(`${row.id}: ${result.detail}`);
    }
  }
  return { sent, failed: failures.length, failures: failures.slice(0, 5) };
}

/** Once a morning: has a client dropped to under a week of finished videos? */
async function runningLow(admin: Db, now: Date): Promise<void> {
  const day = now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const hour = Number(now.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).slice(0, 2));
  if (hour < 9 || hour > 18) return;
  const { data: k } = await admin.from("push_keys").select("ahead, ahead_on").maybeSingle();
  if (!k || k.ahead_on === day) return;
  let q = admin.from("push_keys").update({ ahead_on: day }).eq("id", true);
  q = k.ahead_on ? q.eq("ahead_on", k.ahead_on) : q.is("ahead_on", null);
  const { data: mine } = await q.select("id");
  if (!mine?.length) return;
  await checkBehind(admin, now).catch(() => {});

  const meters = await loadClientMeters(admin, day);
  const before = (k.ahead ?? {}) as Record<string, number>;
  const low = meters.filter((m) => !m.internal && m.meter.weeksAhead < 1 && (before[m.clientId] ?? 0) >= 1);
  await admin.from("push_keys").update({ ahead: Object.fromEntries(meters.map((m) => [m.clientId, m.meter.weeksAhead])) }).eq("id", true);
  if (!low.length) return;
  const { data: staff } = await admin.from("client_staff").select("client_id, staff_id, profiles!inner(role)").eq("profiles.role", "videographer").in("client_id", low.map((m) => m.clientId));
  const rows = ((staff ?? []) as { client_id: string; staff_id: string }[]).map((s) => {
    const m = low.find((x) => x.clientId === s.client_id)!;
    return { user_id: s.staff_id, alert_key: `low:${s.client_id}:${day}`, kind: "running_low", title: `${m.name} has under a week of videos left`, body: "Finish their next videos first.", href: `/app/my-clients/${s.client_id}`, email_pending: true, about: s.client_id };
  });
  for (const r of rows) await admin.from("notifications").insert(r);
}
