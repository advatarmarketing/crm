import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanBatch, ukDay, type Hit } from "@/lib/builder/tracker-clean";

/**
 * The visitor tracker. Every manual, linked and built site loads
 * <script defer src="https://<crm>/t.js" data-site="site_…">.
 *
 * It sets no cookies and stores nothing on the visitor's device. Visitors
 * are counted with a code made on our server from a secret that changes
 * every day plus the site, the visitor's internet address and browser,
 * so the same person can't be followed from one day to the next and the
 * address itself is never stored (0079).
 *
 * The script records page views (also in single-page apps), time spent
 * on the page while it's on screen, how far down people scroll, clicks
 * on buttons / phone numbers / email addresses / links to other sites,
 * goals (anything marked data-advatar-goal="…", or window.advatar.goal()),
 * forms started and sent, pages not found (<meta name="advatar:404">)
 * and loading speed (LCP, INP, CLS). It sends in small batches with
 * sendBeacon, so it never slows the page down.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const TRACKER_JS = `(function(){try{
if(window.__advatar)return;window.__advatar=1;
var s=document.currentScript||document.querySelector('script[data-site][src*="/t.js"]');
if(!s)return;var id=s.getAttribute('data-site');if(!id)return;
var u=new URL(s.src,location.href).origin+'/api/ingest/v1/t';
var q=[],path='',eng=0,on=0,seen={},first=1,vit={},vs=0,qt=0;
function now(){return Date.now()}
function send(){if(qt){clearTimeout(qt);qt=0}if(!q.length)return;
var d=JSON.stringify({s:id,w:screen.width||0,ev:q.splice(0,25)});
try{if(navigator.sendBeacon&&navigator.sendBeacon(u,d)){if(q.length)send();return}}catch(e){}
try{fetch(u,{method:'POST',body:d,keepalive:true,mode:'no-cors',credentials:'omit'})}catch(e){}
if(q.length)send()}
function add(e){if(!e.p)e.p=path;q.push(e);if(q.length>=20)send();else if(!qt)qt=setTimeout(send,5000)}
function tick(){if(on){eng+=now()-on;on=document.visibilityState==='visible'?now():0}}
function txt(el){return((el.getAttribute('aria-label')||el.innerText||el.value||el.title||'')+'').replace(/\\s+/g,' ').trim().slice(0,60)}
function scrolled(){var h=document.documentElement,b=document.body,t=Math.max(h.scrollHeight,b?b.scrollHeight:0),v=window.innerHeight;
var p=t<=v?100:Math.min(100,Math.round((window.scrollY+v)/t*100));
[25,50,75,100].forEach(function(m){if(p>=m&&!seen['s'+m]){seen['s'+m]=1;add({e:'scroll',v:m})}})}
function endPage(){tick();if(eng>=1000)add({e:'engage',v:Math.round(eng)});eng=0}
function view(){var p=location.pathname;if(p===path)return;if(path)endPage();path=p;seen={};
var e={e:'pageview'};if(first){e.r=document.referrer||'';var k=new URLSearchParams(location.search);
['utm_source','utm_medium','utm_campaign'].forEach(function(n){var v=k.get(n);if(v)e[n.slice(4)]=v.slice(0,100)})}
first=0;add(e);on=document.visibilityState==='visible'?now():0;
setTimeout(function(){if(document.querySelector('meta[name="advatar:404"]'))add({e:'notfound'});scrolled()},300)}
['pushState','replaceState'].forEach(function(f){var o=history[f];history[f]=function(){var r=o.apply(this,arguments);setTimeout(view,0);return r}});
addEventListener('popstate',function(){setTimeout(view,0)});
var st=0;addEventListener('scroll',function(){if(!st)st=setTimeout(function(){st=0;scrolled()},400)},{passive:true});
document.addEventListener('click',function(ev){var el=ev.target&&ev.target.closest&&ev.target.closest('[data-advatar-goal],a,button,[role=button],input[type=submit]');if(!el)return;
var g=el.getAttribute('data-advatar-goal');if(g){add({e:'goal',l:g});return}
var h=el.getAttribute('href')||'';
if(/^tel:/i.test(h)){add({e:'click',l:'Call'});return}
if(/^mailto:/i.test(h)){add({e:'click',l:'Email'});return}
if(/^https?:/i.test(h)){try{var x=new URL(h,location.href);if(x.host!==location.host){add({e:'click',l:'Link: '+x.host.replace(/^www\\./,'')});return}}catch(e){}}
if(el.tagName!=='A'||/btn|button|cta/i.test(el.className||'')){var t=txt(el);if(t)add({e:'click',l:'Button: '+t})}},true);
function fname(f){return((f.getAttribute('data-advatar-form')||f.getAttribute('aria-label')||f.getAttribute('name')||f.id||'form')+'').slice(0,60)}
document.addEventListener('focusin',function(ev){var f=ev.target&&ev.target.form;if(!f||f.__as)return;f.__as=1;add({e:'form_start',l:fname(f)})},true);
document.addEventListener('submit',function(ev){var f=ev.target;if(!f||!f.tagName||f.__ss)return;f.__ss=1;add({e:'form_submit',l:fname(f)});send()},true);
window.advatar={goal:function(l){add({e:'goal',l:String(l||'goal').slice(0,60)})}};
try{new PerformanceObserver(function(l){var e=l.getEntries();if(e.length)vit.LCP=e[e.length-1].startTime}).observe({type:'largest-contentful-paint',buffered:true})}catch(e){}
try{var cls=0;new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(!e.hadRecentInput)cls+=e.value});vit.CLS=cls}).observe({type:'layout-shift',buffered:true})}catch(e){}
try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(e.interactionId&&(!vit.INP||e.duration>vit.INP))vit.INP=e.duration})}).observe({type:'event',buffered:true,durationThreshold:40})}catch(e){}
function hide(){endPage();if(!vs){vs=1;['LCP','INP','CLS'].forEach(function(k){if(vit[k]!=null)add({e:'vital',l:k,v:k==='CLS'?Math.round(vit[k]*1000)/1000:Math.round(vit[k])})})}send()}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')hide();else on=now()});
addEventListener('pagehide',hide);
view();
}catch(e){}})();
`;

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
const MAX_BYTES = 16_000;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http|java\//i;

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

let saltCache: { day: string; salt: string } | null = null;

/** The secret for today (made on first use, deleted after two days). */
async function todaysSalt(db: Db): Promise<string | null> {
  const day = ukDay();
  if (saltCache?.day === day) return saltCache.salt;
  const { data } = await db.from("tracker_salts").select("salt").eq("day", day).maybeSingle();
  let salt: string | null = data?.salt ?? null;
  if (!salt) {
    await db.from("tracker_salts").upsert({ day, salt: randomBytes(24).toString("hex") }, { onConflict: "day", ignoreDuplicates: true });
    const again = await db.from("tracker_salts").select("salt").eq("day", day).maybeSingle();
    salt = again.data?.salt ?? null;
  }
  if (salt) saltCache = { day, salt };
  return salt;
}

/** The visitor's daily code: not reversible, and different tomorrow. */
export function visitorCode(salt: string, siteId: string, ip: string, ua: string): string {
  return createHash("sha256").update(`${salt}|${siteId}|${ip}|${ua}`).digest("hex").slice(0, 16);
}

function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
}

/** POST /api/ingest/v1/t: a batch from the tracker. Always answers 204. */
export async function trackerHit(req: Request): Promise<NextResponse> {
  const done = new NextResponse(null, { status: 204, headers: { ...CORS, "cache-control": "no-store" } });
  const ua = req.headers.get("user-agent") ?? "";
  const production = process.env.NODE_ENV === "production";
  if (!ua || BOT.test(ua) || (production && /HeadlessChrome/i.test(ua))) return done;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return done;
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return done;
    body = JSON.parse(text);
  } catch {
    return done;
  }
  const host = hostOf(req);
  if (production && !host) return done;
  const batch = cleanBatch(body, { ua, country: req.headers.get("x-vercel-ip-country"), siteHost: host });
  if (!batch) return done;

  const db = createAdminClient() as Db;
  const salt = await todaysSalt(db).catch(() => null);
  if (!salt) return markSeen(db, batch.siteId, host, done);
  const visitor = visitorCode(salt, batch.siteId, clientIp(req), ua);
  const rows = batch.hits.map((h: Hit) => ({ ...h, visitor }));
  const { error } = await db.rpc("track_hits", { p_public_id: batch.siteId, p_host: host, p_check_host: production, p_rows: rows });
  // Before 0079 is run there's no track_hits: at least tick "tracker found".
  if (error) return markSeen(db, batch.siteId, host, done);
  return done;
}

async function markSeen(db: Db, publicId: string, host: string | null, done: NextResponse) {
  const { data } = await db.from("build_sites").select("id, tracker_seen_at").eq("public_id", publicId).maybeSingle();
  if (!data) return done;
  // At most one write a minute per site.
  if (data.tracker_seen_at && Date.now() - new Date(data.tracker_seen_at).getTime() < 60_000) return done;
  await db.from("build_sites").update({ tracker_seen_at: new Date().toISOString(), tracker_host: host }).eq("id", data.id);
  return done;
}

export function trackerOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });
}
