/* Phone alerts for the CRM (0092). Shows them and opens the right page. It keeps no
   copies of any page, so it can never show something old. */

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
