import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteForKey, underLimit, type KeySite } from "@/lib/builder/ingest";
import { EventIn, LeadIn, fromAdvatar, sourceLabel } from "@/lib/leads";

/**
 * The connector API that client sites and CRMs call (server to server,
 * never from a browser): POST /api/ingest/v1/leads and
 * POST /api/ingest/v1/leads/{external_id}/events, with the site's key as
 * "Authorization: Bearer <key>".
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const MAX_BYTES = 20_000;

function err(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "cache-control": "no-store" } });
}

async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false; res: NextResponse }> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) return { ok: false, res: err(413, "Too large.") };
  const text = await req.text();
  if (text.length > MAX_BYTES) return { ok: false, res: err(413, "Too large.") };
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
      notification_href: `/app/clients/${site.clientId}?tab=leads`,
      wants_email: false,
    });
  }
}

export async function postLead(req: Request): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req);
  if (!json.ok) return json.res;
  const parsed = LeadIn.safeParse(json.body);
  if (!parsed.success) return err(400, `Check the fields: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "body"} ${i.message}`).join("; ")}`);
  const l = parsed.data;
  const db = createAdminClient() as Db;
  const site = auth.site;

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
    from_advatar: fromAdvatar(l),
    ...(l.status ? { status: l.status } : {}),
    ...(l.value !== null && l.value !== undefined ? { value: l.value } : {}),
    ...(l.currency ? { currency: l.currency.toUpperCase() } : {}),
    ...(l.status === "won" ? { won_at: new Date().toISOString() } : {}),
    raw: json.body,
  };

  const { data: existing } = await db.from("client_leads").select("id").eq("site_id", site.id).eq("external_id", l.external_id).maybeSingle();
  let id: string;
  if (existing) {
    // Only what was sent changes; nothing is blanked by a partial resend.
    const patch: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined));
    // Only re-decide whose lead it is when the resend says where it came from.
    const toldOrigin = [l.from_advatar, l.utm_source, l.utm_medium, l.utm_campaign, l.source].some((v) => v !== null && v !== undefined);
    if (!toldOrigin) delete patch.from_advatar;
    await db.from("client_leads").update(patch).eq("id", existing.id);
    await db.from("client_lead_events").insert({ lead_id: existing.id, kind: "updated" });
    id = existing.id;
  } else {
    const { data: row, error } = await db
      .from("client_leads")
      .insert({ ...fields, client_id: site.clientId, site_id: site.id, external_id: l.external_id, lead_at: l.created_at ?? new Date().toISOString() })
      .select("id")
      .single();
    if (error || !row) {
      // Sent twice at the same moment: the other request saved it.
      if (error?.code === "23505") return NextResponse.json({ ok: true, created: false }, { headers: { "cache-control": "no-store" } });
      return err(500, "Couldn’t save the lead. Retry later.");
    }
    id = row.id;
    await db.from("client_lead_events").insert({ lead_id: id, kind: "created", status: fields.status ?? "new" });
    await tellCeo(db, site, `New lead for ${site.projectName.replace(/\s+(website|crm|website \+ crm)$/i, "")}: ${l.name ?? l.email ?? l.phone ?? "someone"}`, `From ${sourceLabel(l)}${fields.from_advatar ? " (an Advatar lead)" : ""}`);
  }
  // Raw payloads are kept 30 days.
  if (Math.random() < 0.1) {
    await db.from("client_leads").update({ raw: null }).eq("client_id", site.clientId).lt("received_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).not("raw", "is", null);
  }
  return NextResponse.json({ ok: true, id, created: !existing }, { status: existing ? 200 : 201, headers: { "cache-control": "no-store" } });
}

export async function postLeadEvent(req: Request, externalId: string): Promise<NextResponse> {
  const auth = await authorise(req);
  if (!auth.ok) return auth.res;
  const json = await readJson(req);
  if (!json.ok) return json.res;
  const parsed = EventIn.safeParse(json.body);
  if (!parsed.success) return err(400, `Check the fields: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "body"} ${i.message}`).join("; ")}`);
  const e = parsed.data;
  if (e.type === "status" && !e.status) return err(400, "A status event needs a status.");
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
  } else {
    patch.status = e.status;
    if (e.status === "won" && !lead.won_at) patch.won_at = new Date().toISOString();
    if (e.value !== null && e.value !== undefined) patch.value = e.value;
    if (e.currency) patch.currency = e.currency.toUpperCase();
  }
  await db.from("client_leads").update(patch).eq("id", lead.id);
  await db.from("client_lead_events").insert({ lead_id: lead.id, kind: e.type, status: (patch.status as string) ?? null, value: (patch.value as number) ?? null });
  return NextResponse.json({ ok: true, id: lead.id }, { headers: { "cache-control": "no-store" } });
}
