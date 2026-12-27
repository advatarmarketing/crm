import "server-only";
import webpush from "web-push";
import { siteUrl } from "@/lib/site-url";

// The generated types don't know 0092 yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface Device {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  fails: number;
  last_ok_at: string | null;
}

/** Only the phone and browser makers' own push services. Nothing else is ever called. */
export function goodEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

export interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export const goodSub = (s: Sub | null | undefined): s is Sub => typeof s?.endpoint === "string" && s.endpoint.length <= 1000 && goodEndpoint(s.endpoint) && /^[\w-]{40,200}=*$/.test(String(s.p256dh)) && /^[\w-]{10,100}=*$/.test(String(s.auth));

export const isApple = (endpoint: string) => /\.push\.apple\.com$/.test(new URL(endpoint).hostname);

/** The keys, made here the first time and kept where only the server can read them. Null before 0092. */
export async function pushKeys(admin: Db): Promise<{ public_key: string; private_key: string; pass: string } | null> {
  const read = () => admin.from("push_keys").select("public_key, private_key, pass, site_url").maybeSingle();
  let { data, error } = await read();
  if (error) return null;
  const site = siteUrl();
  const live = site && /^https:\/\//.test(site) ? site : process.env.NODE_ENV === "production" ? null : site;
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("push_keys").upsert({ id: true, public_key: k.publicKey, private_key: k.privateKey, site_url: live }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await read());
    if (error || !data) return null;
  } else if (live && data.site_url !== live) {
    await admin.from("push_keys").update({ site_url: live }).eq("id", true);
  }
  return data;
}

/** Sends one, and keeps the device's health up to date. True when the phone's service took it. */
export async function sendTo(admin: Db, keys: { public_key: string; private_key: string }, d: Device, payload: Record<string, unknown>, opts: { urgent?: boolean; ttl?: number; topic?: string } = {}): Promise<boolean> {
  let status = 0;
  let why = "";
  try {
    if (!goodEndpoint(d.endpoint)) throw new Error("Not a push service we know.");
    const r = webpush.generateRequestDetails({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(payload), {
      vapidDetails: { subject: siteUrl()?.startsWith("https://") ? siteUrl()! : "https://example.com", publicKey: keys.public_key, privateKey: keys.private_key },
      TTL: opts.ttl ?? 86400,
      urgency: opts.urgent ? "high" : "normal",
    });
    const res = await fetch(r.endpoint, { method: "POST", headers: r.headers as Record<string, string>, body: r.body as unknown as BodyInit, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
    status = res.status;
    if (res.ok) {
      await admin.from("push_devices").update({ last_ok_at: new Date().toISOString(), fails: 0, last_error: null }).eq("id", d.id);
      return true;
    }
    why = `The phone's service said no (${status}).`;
  } catch (e) {
    why = e instanceof Error && e.name === "TimeoutError" ? "The phone's service didn't answer." : "Couldn't reach the phone's service.";
  }
  // Gone for good: the app was removed, or notifications were switched off.
  const dead = status === 404 || status === 410 || (d.fails >= 20 && (!d.last_ok_at || Date.now() - Date.parse(d.last_ok_at) > 14 * 86400000));
  if (dead) await admin.from("push_devices").delete().eq("id", d.id);
  else await admin.from("push_devices").update({ fails: Math.min(d.fails + 1, 1000), last_error: why }).eq("id", d.id);
  return false;
}

/** After something's been opened: take it off the person's other phones and computers. */
export async function clearElsewhere(admin: Db, userId: string, except: string | null): Promise<void> {
  const { data: devices } = await admin.from("push_devices").select("id, user_id, endpoint, p256dh, auth, fails, last_ok_at").eq("user_id", userId);
  // iPhones must show something for every push, so theirs clears when the app is next opened.
  const others = ((devices ?? []) as Device[]).filter((d) => d.id !== except && goodEndpoint(d.endpoint) && !isApple(d.endpoint));
  if (!others.length) return;
  const keys = await pushKeys(admin);
  if (!keys) return;
  const { data: left } = await admin.from("notifications").select("id, kind").eq("user_id", userId).eq("read", false).order("created_at", { ascending: false }).limit(200);
  const keep = [...new Set(((left ?? []) as { id: string; kind: string }[]).flatMap((n) => [n.id, n.kind]))].slice(0, 60);
  await Promise.all(others.map((d) => sendTo(admin, keys, d, { clear: true, keep, badge: (left ?? []).length }, { ttl: 3600 })));
}
