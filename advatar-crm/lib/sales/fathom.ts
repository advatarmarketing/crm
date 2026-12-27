import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { EMAIL_SHAPE } from "@/lib/client-emails";

/**
 * Recordings that arrive from Fathom by themselves (0090).
 *
 * Fathom signs each message the "Standard Webhooks" way: three headers
 * (webhook-id, webhook-timestamp, webhook-signature), signed over
 * "id.timestamp.body" with the secret it gave when the webhook was made.
 * Anything not signed like that, or more than five minutes old, is refused.
 */

const FIVE_MINUTES = 5 * 60;

export function signedByFathom(rawBody: string, headers: Headers, secret: string | undefined, now = Date.now()): boolean {
  const key = Buffer.from((secret ?? "").trim().replace(/^whsec_/, ""), "base64");
  const id = headers.get("webhook-id") ?? "";
  const at = headers.get("webhook-timestamp") ?? "";
  const given = headers.get("webhook-signature") ?? "";
  if (key.length < 16 || !id || !/^\d{9,12}$/.test(at) || !given) return false;
  if (Math.abs(now / 1000 - Number(at)) > FIVE_MINUTES) return false;
  const expected = createHmac("sha256", key).update(`${id}.${at}.${rawBody}`).digest();
  // There can be more than one while a secret is being changed over.
  return given.split(/\s+/).some((s) => {
    const [version, sig] = s.split(",");
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export interface Line {
  /** Who spoke. */
  n: string;
  /** One of us. */
  us: boolean;
  t: string;
}

export interface Recording {
  id: string | null;
  title: string | null;
  url: string | null;
  summary: string | null;
  actions: unknown;
  startedAt: string | null;
  endedAt: string | null;
  /** Everyone invited, lower case. */
  emails: string[];
  recordedBy: string | null;
  lines: Line[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const str = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const time = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const email = (v: unknown) => {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return EMAIL_SHAPE.test(e) ? e : null;
};
const web = (v: unknown) => (typeof v === "string" && /^https:\/\/\S+$/i.test(v) ? v.slice(0, 1000) : null);

/** What we need from Fathom's message. Anything missing is simply left out. */
export function readRecording(p: Any, team: Map<string, { id: string; name: string | null }>): Recording {
  const recordedBy = email(p?.recorded_by?.email);
  const people = (Array.isArray(p?.calendar_invitees) ? p.calendar_invitees : []) as Any[];
  const teamNames = new Set([...team.values()].map((t) => t.name?.trim().toLowerCase()).filter(Boolean));
  if (recordedBy && team.has(recordedBy) && str(p?.recorded_by?.name)) teamNames.add(p.recorded_by.name.trim().toLowerCase());
  const lines: Line[] = [];
  for (const l of (Array.isArray(p?.transcript) ? p.transcript : []) as Any[]) {
    const t = str(l?.text, 4000);
    if (!t) continue;
    const n = str(l?.speaker?.display_name, 100) ?? "Someone";
    const e = email(l?.speaker?.matched_calendar_invitee_email);
    lines.push({ n, us: e ? team.has(e) : teamNames.has(n.toLowerCase()), t });
  }
  const id = p?.recording_id ?? p?.id ?? p?.call_id;
  return {
    id: typeof id === "number" || typeof id === "string" ? String(id).slice(0, 200) : null,
    title: str(p?.title, 200) ?? str(p?.meeting_title, 200),
    url: web(p?.share_url) ?? web(p?.url) ?? web(p?.meeting_url),
    summary: str(typeof p?.default_summary === "string" ? p.default_summary : p?.default_summary?.markdown_formatted ?? p?.summary, 100000),
    actions: Array.isArray(p?.action_items) ? p.action_items.slice(0, 100) : null,
    startedAt: time(p?.recording_start_time) ?? time(p?.scheduled_start_time) ?? time(p?.created_at),
    endedAt: time(p?.recording_end_time) ?? time(p?.scheduled_end_time),
    emails: [...new Set(people.map((x) => email(x?.email)).filter((x): x is string => Boolean(x)))].slice(0, 50),
    recordedBy,
    lines: lines.slice(0, 5000),
  };
}

/** Everyone on our side, by email. Login addresses can only be read with the service key. */
export async function teamByEmail(): Promise<Map<string, { id: string; name: string | null }>> {
  const admin = createAdminClient();
  const out = new Map<string, { id: string; name: string | null }>();
  const { data } = await admin.from("profiles").select("id, full_name, notify_email").neq("role", "client");
  const rows = new Map(((data ?? []) as Any[]).map((r) => [r.id as string, r]));
  for (const r of rows.values()) if (email(r.notify_email)) out.set(email(r.notify_email)!, { id: r.id, name: r.full_name });
  for (let page = 1; page <= 10; page++) {
    const { data: u } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const users = u?.users ?? [];
    for (const x of users) if (rows.has(x.id) && email(x.email)) out.set(email(x.email)!, { id: x.id, name: rows.get(x.id)!.full_name });
    if (users.length < 200) break;
  }
  return out;
}

export interface Match {
  clientId: string | null;
  how: string | null;
  /** Who it might be, for the person choosing. */
  maybe: string[];
}

/**
 * Whose call it was: the person's email, checked against the time that was
 * booked. One clear answer, or nobody and a person chooses. Most calls are
 * called "Impromptu Google Meet Meeting", so the name is never used.
 */
export async function matchClient(emails: string[], startedAt: string | null, team: Map<string, { id: string }>): Promise<Match> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const theirs = emails.filter((e) => !team.has(e));
  const byEmail = new Set<string>();
  if (theirs.length) {
    // ilike with no wildcards: the same address, whatever capitals it was typed in.
    const plain = (e: string) => e.replace(/([\\%_])/g, "\\$1");
    await Promise.all(
      theirs.slice(0, 20).map(async (e) => {
        const [c, d] = await Promise.all([
          db.from("clients").select("id").ilike("contact_email", plain(e)).is("internal_kind", null),
          db.from("proposal_deals").select("client_id").ilike("email", plain(e)).not("client_id", "is", null),
        ]);
        for (const r of c.data ?? []) byEmail.add(r.id);
        for (const r of d.data ?? []) byEmail.add(r.client_id);
      })
    );
    const { data: logins } = await db.from("profiles").select("id, client_id, notify_email").eq("role", "client").not("client_id", "is", null);
    const clientOf = new Map(((logins ?? []) as Any[]).map((l) => [l.id, l.client_id]));
    for (const l of logins ?? []) if (l.notify_email && theirs.includes(String(l.notify_email).trim().toLowerCase())) byEmail.add(l.client_id);
    if (clientOf.size)
      for (let page = 1; page <= 10; page++) {
        const { data: u } = await db.auth.admin.listUsers({ page, perPage: 200 });
        for (const x of u?.users ?? []) if (clientOf.has(x.id) && theirs.includes(String(x.email ?? "").toLowerCase())) byEmail.add(clientOf.get(x.id));
        if ((u?.users ?? []).length < 200) break;
      }
  }
  const booked = new Set<string>();
  if (startedAt) {
    const at = Date.parse(startedAt);
    const { data } = await db
      .from("schedule_events")
      .select("client_id, starts_at, event_categories(name)")
      .not("client_id", "is", null)
      .eq("all_day", false)
      .gte("starts_at", new Date(at - 45 * 60000).toISOString())
      .lte("starts_at", new Date(at + 45 * 60000).toISOString());
    for (const e of data ?? []) if (/^(call|meeting)/i.test(e.event_categories?.name ?? "")) booked.add(e.client_id);
  }
  const both = [...byEmail].filter((id) => booked.has(id));
  if (both.length === 1) return { clientId: both[0], how: "their email and the booked time", maybe: [] };
  // Their email fits one client, and nobody else was booked in then.
  if (byEmail.size === 1 && booked.size === 0) return { clientId: [...byEmail][0], how: "their email", maybe: [] };
  return { clientId: null, how: null, maybe: [...new Set([...both, ...byEmail, ...booked])].slice(0, 5) };
}
