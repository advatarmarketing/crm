/* Phone alerts for the CRM (0092): shows them and opens the right page. And the opening
   screen: our logo and a turning ring straight away, instead of a black screen while the
   first page is on its way. It keeps no copies of any page, so it can never show something old. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const badge = (n) => {
  if (typeof n !== "number" || !self.navigator.setAppBadge) return Promise.resolve();
  return (n > 0 ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()).catch(() => {});
};

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = {};
  }
  e.waitUntil(
    (async () => {
      if (d.clear) {
        const keep = new Set(d.keep || []);
        for (const n of await self.registration.getNotifications()) if (!keep.has(n.tag)) n.close();
        return badge(d.badge);
      }
      await badge(d.badge);
      // Already looking at the app: it shows its own pop-up. (iPhones need one every time.)
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!d.must && open.some((c) => c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/app"))) return;
      const tag = d.tag || "crm";
      await self.registration.showNotification(d.title || "Something new in the CRM", {
        body: d.body || "",
        tag,
        renotify: true,
        icon: "/icons/icon-192.png",
        badge: "/icons/alert-96.png",
        data: { url: typeof d.url === "string" && d.url.startsWith("/app") ? d.url : "/app" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/app", self.location.origin).href;
  e.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const w = open.find((c) => new URL(c.url).pathname.startsWith("/app"));
      if (w) {
        await w.focus().catch(() => {});
        // A tab this worker doesn't control yet can't be moved: open a new one instead.
        const moved = await w.navigate(url).catch(() => null);
        if (moved) return;
      }
      await self.clients.openWindow(url);
    })()
  );
});

/* ---------------------------------------------------------------- the opening screen */

const MARK = "data:image/png;base64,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";

const OPENING = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Advatar</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f3f3f8"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a10">
<script>try{var t=localStorage.getItem("advatar-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>
<style>
:root{--bg:#f3f3f8;--ink:#15151c;--ring:#b7791f}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0a0a10;--ink:#f6f6fa;--ring:#f0c050}}
:root[data-theme=dark]{--bg:#0a0a10;--ink:#f6f6fa;--ring:#f0c050}
html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,system-ui,sans-serif}
body{display:grid;place-items:center;text-align:center}
main{display:grid;place-items:center}
main>i{grid-area:1/1}
.r{width:92px;height:92px;box-sizing:border-box;border-radius:50%;border:3px solid color-mix(in srgb,var(--ink) 14%,transparent);border-top-color:var(--ring);animation:t .9s linear infinite}
.m{width:33px;height:40px;background:var(--ink);opacity:.9;-webkit-mask:url(${MARK}) center/contain no-repeat;mask:url(${MARK}) center/contain no-repeat}
p{margin:22px 24px 0;visibility:hidden}a{color:inherit}
@keyframes t{to{transform:rotate(360deg)}}@keyframes p{50%{opacity:.35}}
@media(prefers-reduced-motion:reduce){.r{animation:p 1.8s ease-in-out infinite}}
</style></head><body><div><main role="status" aria-label="Opening"><i class="r"></i><i class="m"></i></main><p>Still opening. Check your signal, or <a href="">try again</a>.</p></div>
<script>
var u=new URL(location.href),gone=0;u.searchParams.set("_go","1");document.querySelector("a").href=u;
function go(){if(!gone++)location.replace(u)}
requestAnimationFrame(function(){setTimeout(go,0)});setTimeout(go,300);
setTimeout(function(){document.querySelector("p").style.visibility="visible"},12000);
</script></body></html>`;

self.addEventListener("fetch", (e) => {
  // Only the two ways in: the icon on the phone, and tapping an alert. Everything else is left alone.
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if ((u.pathname !== "/app" && u.pathname !== "/app/open") || u.searchParams.has("_go") || u.searchParams.has("_viewAs")) return;
  e.respondWith(new Response(OPENING, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
});
