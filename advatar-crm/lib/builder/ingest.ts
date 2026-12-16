import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/site-url";
import { setEnv } from "@/lib/builder/vercel";

/**
 * The private key each client site or CRM uses to send its leads to the
 * Advatar CRM. Only a fingerprint (sha256) is stored; the key itself goes
 * straight into that site's Vercel settings and is never shown again.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function newKey(): { key: string; hash: string; hint: string } {
  const key = `adv_${randomBytes(30).toString("base64url")}`;
  return { key, hash: hashKey(key), hint: key.slice(-4) };
}

export function ingestBase(): string | null {
  const base = siteUrl();
  return base ? `${base.replace(/\/$/, "")}/api/ingest/v1` : null;
}

/**
 * Gives a site a (new) key and puts it, with the address to send to, into
 * its Vercel settings. A new key takes effect on the site's next deploy;
 * the old one stops working at once.
 */
export async function connectSite(siteId: string): Promise<{ ok: true; hint: string } | { ok: false; error: string }> {
  const db = createAdminClient() as Db;
  const { data: site, error } = await db.from("build_sites").select("id, vercel_project_id").eq("id", siteId).maybeSingle();
  if (error) return { ok: false, error: "Run migration 0077 in Supabase first." };
  if (!site?.vercel_project_id) return { ok: false, error: "Build the site first." };
  const base = ingestBase();
  if (!base) return { ok: false, error: "The CRM doesn't know its own address. Set NEXT_PUBLIC_SITE_URL in Vercel (e.g. https://app.advatar.co.uk)." };
  const k = newKey();
  await setEnv(site.vercel_project_id, { ADVATAR_INGEST_URL: base, ADVATAR_CLIENT_KEY: k.key });
  const { error: saveError } = await db
    .from("build_sites")
    .update({ ingest_key_hash: k.hash, ingest_key_hint: k.hint, ingest_key_at: new Date().toISOString() })
    .eq("id", siteId);
  if (saveError) return { ok: false, error: "Couldn’t save the key. Try again." };
  return { ok: true, hint: k.hint };
}

export interface KeySite {
  id: string;
  clientId: string | null;
  notify: boolean;
  projectName: string;
  role: string;
}

/** The site a key belongs to, or null. */
export async function siteForKey(key: string): Promise<KeySite | null> {
  if (!/^adv_[A-Za-z0-9_-]{20,80}$/.test(key)) return null;
  const db = createAdminClient() as Db;
  const { data } = await db
    .from("build_sites")
    .select("id, role, notify_leads, build_projects!inner(client_id, name)")
    .eq("ingest_key_hash", hashKey(key))
    .maybeSingle();
  if (!data) return null;
  const p = Array.isArray(data.build_projects) ? data.build_projects[0] : data.build_projects;
  return { id: data.id, clientId: p?.client_id ?? null, notify: data.notify_leads !== false, projectName: p?.name ?? "", role: data.role ?? "site" };
}

/** At most `limit` requests a minute per site. */
export async function underLimit(siteId: string, limit = 120): Promise<boolean> {
  const db = createAdminClient() as Db;
  const since = new Date(Date.now() - 60_000).toISOString();
  // Record first, then count (this one included), so requests arriving at
  // the same moment can't all slip under the limit together.
  await db.from("build_ingest_hits").insert({ site_id: siteId });
  const { count } = await db.from("build_ingest_hits").select("site_id", { count: "exact", head: true }).eq("site_id", siteId).gte("at", since);
  if ((count ?? 0) > limit) return false;
  // Tidy: hits older than an hour aren't needed.
  if (Math.random() < 0.05) await db.from("build_ingest_hits").delete().eq("site_id", siteId).lt("at", new Date(Date.now() - 3_600_000).toISOString());
  return true;
}
