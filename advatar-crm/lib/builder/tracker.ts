import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The visitor tracker (0078). Every manual, linked and built site loads
 * <script src="https://<crm>/t.js" data-site="site_…">. It sets no
 * cookies and stores nothing on the visitor's device. For now it only
 * says "the tracker is on this site" (so Check connection can tick it);
 * the full visitor numbers build on the same script and endpoint.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const TRACKER_JS = `(function(){try{
var s=document.currentScript||document.querySelector('script[data-site][src*="/t.js"]');
if(!s)return;var id=s.getAttribute('data-site');if(!id)return;
var u=new URL(s.src,location.href).origin+'/api/ingest/v1/t';
var d=JSON.stringify({s:id,e:'pageview',p:location.pathname,r:document.referrer||''});
if(navigator.sendBeacon&&navigator.sendBeacon(u,d))return;
fetch(u,{method:'POST',body:d,keepalive:true,mode:'no-cors',credentials:'omit'});
}catch(e){}})();
`;

const SITE_ID = /^site_[0-9a-f]{16}$/;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview/i;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };

function hostOf(req: Request): string | null {
  for (const h of [req.headers.get("origin"), req.headers.get("referer")]) {
    if (!h || h === "null") continue;
    try {
      return new URL(h).host.slice(0, 255);
    } catch {
      /* try the next one */
    }
  }
  return null;
}

/** POST /api/ingest/v1/t: a beacon from the tracker. Always answers 204. */
export async function trackerHit(req: Request): Promise<NextResponse> {
  const done = new NextResponse(null, { status: 204, headers: { ...CORS, "cache-control": "no-store" } });
  if (BOT.test(req.headers.get("user-agent") ?? "")) return done;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 4000) return done;
  let body: { s?: unknown };
  try {
    const text = await req.text();
    if (text.length > 4000) return done;
    body = JSON.parse(text);
  } catch {
    return done;
  }
  const id = typeof body?.s === "string" ? body.s : "";
  if (!SITE_ID.test(id)) return done;
  const db = createAdminClient() as Db;
  const { data } = await db.from("build_sites").select("id, tracker_seen_at").eq("public_id", id).maybeSingle();
  if (!data) return done;
  // At most one write a minute per site.
  if (data.tracker_seen_at && Date.now() - new Date(data.tracker_seen_at).getTime() < 60_000) return done;
  await db.from("build_sites").update({ tracker_seen_at: new Date().toISOString(), tracker_host: hostOf(req) }).eq("id", data.id);
  return done;
}

export function trackerOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });
}
