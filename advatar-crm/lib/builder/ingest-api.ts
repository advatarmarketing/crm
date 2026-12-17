import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteForKey, underLimit, type KeySite } from "@/lib/builder/ingest";
import { BatchIn, EventIn, LeadIn, fromAdvatar, sourceLabel } from "@/lib/leads";
import { parseMetrics } from "@/lib/builder/metrics";
import { ukDayOf } from "@/lib/web-performance";

/**
 * The connector API that client sites and CRMs call (server to server,
 * never from a browser): POST /api/ingest/v1/leads and
 * POST /api/ingest/v1/leads/{external_id}/events, with the site's key as
 * "Authorization: Bearer <key>".
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const MAX_BYTES = 20_000;
const BATCH_MAX_BYTES = 600_000;

function err(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "cache-control": "no-store" } });
}

async function readJson(req: Request, max = MAX_BYTES): Promise<{ ok: true; body: unknown } | { ok: false; res: NextResponse }> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > max) return { ok: false, res: err(413, "Too large.") };
  const text = await req.text();
  if (text.length > max) return { ok: false, res: err(413, "Too large.") };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, res: err(400, "Send JSON.") };
  }
}

async function authorise(req: Request): Promise<{ ok: true; site: KeySite & { clientId: string } } | { ok: false; res: NextResponse }> {
  const header = req.headers.get("authorization") ?? "";
  const key = header.replace(/^Bearer\s+/i, "").trim();
  const site = key ? await siteForKey(key).catch(() => null) : null;
  if (!site) return { ok: false, res: err(401, "Unknown key.") };
  if (!site.clientId) return { ok: false, res: err(409, "This site isn't linked to a client in the Advatar CRM yet.") };
  if (!(await underLimit(site.id))) return { ok: false, res: err(429, "Too many requests. Slow down and retry.") };
  await touchSite(site.id);
  return { ok: true, site: site as KeySite & { clientId: string } };
}

/** The site reported in with its key (0078; before that the column is missing and this does nothing). */
async function touchSite(siteId: string) {
  await (createAdminClient() as Db).from("build_sites").update({ last_seen_at: new Date().toISOString() }).eq("id", siteId);
}

/**
 * POST /api/ingest/v1/heartbeat: the site says it's alive (daily, and
 * whenever the CRM's "Check connection" calls its /api/advatar/ping).
 * Works before the site is linked to a client, so the link can be
 * checked first.
 */
export async function postHeartbeat(req: Request): Promise<NextResponse> {
  const header = req.headers.get("authorization") ?? "";
  const key = header.replace(/^Bearer\s+/i, "").trim();
  const site = key ? await siteForKey(key).catch(() => null) : null;
  if (!site) return err(401, "Unknown key.");
  if (!(await underLimit(site.id))) return err(429, "Too many requests. Slow down and retry.");
  await touchSite(site.id);
  return NextResponse.json({ ok: true, linked: !!site.clientId }, { headers: { "cache-control": "no-store" } });
}

async function tellCeo(db: Db, site: KeySite & { clientId: string }, title: string, body: string) {
  if (!site.notify) return;
  const { data: ceos } = await db.from("profiles").select("id").eq("role", "ceo");
  for (const c of (ceos ?? []) as { id: string }[]) {
    await db.rpc("notify_user", {
      target_user_id: c.id,
      notification_kind: "client_lead",
      notification_title: title.slice(0, 200),
      notification_body: body.slice(0, 300),
      notification_href: `/app/clients/${site.clientId}?tab=website&wt=leads`,
      wants_email: false,
    });
  }
}

/** Before 0079 the stage / extra columns don't exist yet: save without them rather than lose the lead. */
const NEW_COLS = ["stage", "extra"];
function before0079<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([k]) => !NEW_COLS.includes(k))) as T;
}
const missingColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === "PGRST204" || e.code === "42703" || /column/i.test(e.message ?? ""));

async function addEvent(db: Db, row: Record<string, unknown>) {
  const { error } = await db.from("client_lead_events").insert(row);
  if (missingColumn(error)) await db.from("client_lead_events").insert(before0079(row));
}

type Upserted = { ok: true; id: string; created: boolean; who: string; from: string } | { ok: false; status: number; error: string };

function issues(e: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }) {
  return `Check the fields: ${e.issues.slice(0, 3).map((i) => `${i.path.map(String).join(".") || "body"} ${i.message}`).join("; ")}`;
}

/** Saves one lead (new, or an update to one already sent with the same external_id). */
async function upsertLead(db: Db, site: KeySite & { clientId: string }, body: unknown): Promise<Upserted> {
  const parsed = LeadIn.safeParse(body);
  if (!parsed.success) return { ok: false, status: 400, error: issues(parsed.error) };
  const l = parsed.data;

  const fields = {
    name: l.name,
    email: l.email,
    phone: l.phone,
    source: l.source,
    utm_source: l.utm_source,
    utm_medium: l.utm_medium,
    utm_campaign: l.utm_campaign,
    page: l.page,
    message: l.message,
    stage: l.stage,
    from_advatar: fromAdvatar(l),
    ...(l.status ? { status: l.status } : {}),
    ...(l.value !== null && l.value !== undefined ? { value: l.value } : {}),
    ...(l.currency ? { currency: l.currency.toUpperCase() } : {}),
    ...(l.status === "won" ? { won_at: new Date().toISOString() } : {}),
    raw: body,
  };
  const who = l.name ?? l.email ?? l.phone ?? "someone";
  const from = `${sourceLabel(l)}${fields.from_advatar ? " (an Advatar lead)" : ""}`;

  let { data: existing, error: readError } = await db.from("client_leads").select("id, extra, won_at, source, utm_source, utm_medium, utm_campaign").eq("site_id", site.id).eq("external_id", l.external_id).maybeSingle();
  if (missingColumn(readError)) ({ data: existing } = await db.from("client_leads").select("id, won_at, source, utm_source, utm_medium, utm_campaign").eq("site_id", site.id).eq("external_id", l.external_id).maybeSingle());
  if (existing) {
    // Only what was sent changes; nothing is blanked by a partial resend.
    const patch: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined));
    // Where a lead first came from is kept: a later resend can't overwrite it.
    for (const k of ["source", "utm_source", "utm_medium", "utm_campaign"] as const) if (existing[k]) delete patch[k];
    const toldOrigin = [l.from_advatar, l.utm_source, l.utm_medium, l.utm_campaign, l.source].some((v) => v !== null && v !== undefined);
    const firstOrigin = ["source", "utm_source", "utm_medium", "utm_campaign"].some((k) => existing[k]);
    if (!toldOrigin || (firstOrigin && typeof l.from_advatar !== "boolean")) delete patch.from_advatar;
    if (existing.won_at) delete patch.won_at;
    if (l.extra) {
      // Extra fields are merged: a resend adds or changes fields, null removes one.
      const merged: Record<string, unknown> = { ...((existing.extra as Record<string, unknown> | null) ?? {}), ...l.extra };
      for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k];
      patch.extra = JSON.stringify(merged).length <= 4000 && Object.keys(merged).length <= 30 ? merged : l.extra;
    }
    let { error } = await db.from("client_leads").update(patch).eq("id", existing.id);
    if (missingColumn(error)) ({ error } = await db.from("client_leads").update(before0079(patch)).eq("id", existing.id));
    if (error) return { ok: false, status: 500, error: "Couldn’t save the lead. Retry later." };
    await addEvent(db, { lead_id: existing.id, kind: "updated", stage: l.stage ?? null });
    return { ok: true, id: existing.id, created: false, who, from };
  }
  const extra = l.extra ? Object.fromEntries(Object.entries(l.extra).filter(([, v]) => v !== null)) : null;
  const newRow = { ...fields, extra, client_id: site.clientId, site_id: site.id, external_id: l.external_id, lead_at: l.created_at ?? new Date().toISOString() };
  let { data: row, error } = await db.from("client_leads").insert(newRow).select("id").single();
  if (missingColumn(error)) ({ data: row, error } = await db.from("client_leads").insert(before0079(newRow)).select("id").single());
  if (error || !row) {
    // Sent twice at the same moment: the other request saved it.
    if (error?.code === "23505") {
      const { data: again } = await db.from("client_leads").select("id").eq("site_id", site.id).eq("external_id", l.external_id).maybeSingle();
      if (again) return { ok: true, id: again.id, created: false, who, from };
    }
    return { ok: false, status: 500, error: "Couldn’t save the lead. Retry later." };
  }
  await addEvent(db, { lead_id: row.id, kind: "created", status: fields.status ?? "new", stage: l.stage ?? null });
  return { ok: true, id: row.id, created: true, who, from };
}

function shortName(site: KeySite) {
  return site.projectName.replace(/\s+(website|crm|website \+ crm)$/i, "");
}

/** Raw payloads are kept 30 days. */
async function tidyRaw(db: Db, clientId: string) {
  if (Math.random() >= 0.1) return;
  await db.from("client_leads").update({ raw: null }).eq("client_id", clientId).lt("received_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).not("raw", "is", null);
}

export async function postLead(req: Request): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req);
  if (!json.ok) return json.res;
  const db = createAdminClient() as Db;
  const r = await upsertLead(db, auth.site, json.body);
  if (!r.ok) return err(r.status, r.error);
  if (r.created) await tellCeo(db, auth.site, `New lead for ${shortName(auth.site)}: ${r.who}`, `From ${r.from}`);
  await tidyRaw(db, auth.site.clientId);
  return NextResponse.json({ ok: true, id: r.id, created: r.created }, { status: r.created ? 201 : 200, headers: { "cache-control": "no-store" } });
}

/**
 * POST /api/ingest/v1/leads/batch: up to 100 leads in one go, e.g. the
 * nightly catch-up of the last 48 hours. Each is saved like a single
 * lead (so resending is safe); the answer says how each one went.
 */
export async function postLeadsBatch(req: Request): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req, BATCH_MAX_BYTES);
  if (!json.ok) return json.res;
  const parsed = BatchIn.safeParse(json.body);
  if (!parsed.success) return err(400, "Send { \"leads\": [ … ] } with 1 to 100 leads.");
  const db = createAdminClient() as Db;
  const results: Record<string, unknown>[] = [];
  const fresh: { who: string; from: string }[] = [];
  for (const item of parsed.data.leads) {
    const ext = item && typeof item === "object" && "external_id" in item ? String((item as { external_id: unknown }).external_id ?? "") : "";
    const r = await upsertLead(db, auth.site, item);
    if (r.ok) {
      results.push({ external_id: ext, ok: true, id: r.id, created: r.created });
      if (r.created) fresh.push({ who: r.who, from: r.from });
    } else results.push({ external_id: ext, ok: false, error: r.error });
  }
  // A big catch-up gives one message, not one per lead.
  if (fresh.length > 5) await tellCeo(db, auth.site, `${fresh.length} new leads for ${shortName(auth.site)}`, `Caught up from their ${auth.site.role === "crm" ? "CRM" : "website"}.`);
  else for (const f of fresh) await tellCeo(db, auth.site, `New lead for ${shortName(auth.site)}: ${f.who}`, `From ${f.from}`);
  await tidyRaw(db, auth.site.clientId);
  const created = results.filter((r) => r.created).length;
  const failed = results.filter((r) => !r.ok).length;
  return NextResponse.json({ ok: failed === 0, created, updated: results.length - created - failed, failed, results }, { headers: { "cache-control": "no-store" } });
}

export async function postLeadEvent(req: Request, externalId: string): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req);
  if (!json.ok) return json.res;
  const parsed = EventIn.safeParse(json.body);
  if (!parsed.success) return err(400, issues(parsed.error));
  const e = parsed.data;
  if (e.type === "status" && !e.status && !e.stage) return err(400, "A status event needs a status or a stage.");
  if (e.type === "sale" && (e.value === null || e.value === undefined)) return err(400, "A sale needs a value.");
  const db = createAdminClient() as Db;
  const ext = decodeURIComponent(externalId).slice(0, 200);
  const { data: lead } = await db.from("client_leads").select("id, status, won_at").eq("site_id", auth.site.id).eq("external_id", ext).maybeSingle();
  if (!lead) return err(404, "No lead with that external_id. Send the lead first.");

  const patch: Record<string, unknown> = {};
  if (e.type === "sale") {
    patch.status = "won";
    patch.value = e.value;
    if (e.currency) patch.currency = e.currency.toUpperCase();
    if (!lead.won_at) patch.won_at = new Date().toISOString();
  } else if (e.status) {
    patch.status = e.status;
    if (e.status === "won" && !lead.won_at) patch.won_at = new Date().toISOString();
    if (e.value !== null && e.value !== undefined) patch.value = e.value;
    if (e.currency) patch.currency = e.currency.toUpperCase();
  }
  if (e.stage) patch.stage = e.stage;
  const upd = await db.from("client_leads").update(patch).eq("id", lead.id);
  if (missingColumn(upd.error) && Object.keys(before0079(patch)).length) await db.from("client_leads").update(before0079(patch)).eq("id", lead.id);
  await addEvent(db, { lead_id: lead.id, kind: e.type, status: (patch.status as string) ?? null, value: (patch.value as number) ?? null, stage: e.stage ?? null });
  return NextResponse.json({ ok: true, id: lead.id }, { headers: { "cache-control": "no-store" } });
}

/**
 * POST /api/ingest/v1/metrics (0085): an app's business numbers, as daily
 * totals (e.g. students enrolled, fees collected). Never anything about a
 * person. Sending the same day and key again replaces the number.
 */
export async function postMetrics(req: Request): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req, 60_000);
  if (!json.ok) return json.res;
  const parsed = parseMetrics(json.body, ukDayOf(new Date().toISOString()));
  if (!parsed.ok) return err(400, parsed.error);
  const db = createAdminClient() as Db;
  const now = new Date().toISOString();
  const rows = parsed.rows.map((r) => ({ site_id: auth.site.id, day: r.day, key: r.key, label: r.label, value: r.value, unit: r.unit, currency: r.currency, updated_at: now }));
  const { error } = await db.from("site_metrics").upsert(rows, { onConflict: "site_id,day,key" });
  if (error) return err(error.code === "42P01" || /site_metrics/.test(error.message ?? "") ? 503 : 500, error.code === "42P01" ? "Business numbers aren't switched on in the Advatar CRM yet." : "Couldn’t save the numbers. Retry later.");
  return NextResponse.json({ ok: true, saved: rows.length }, { headers: { "cache-control": "no-store" } });
}
