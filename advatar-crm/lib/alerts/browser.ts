"use client";

import type { Sub } from "./push";

/** What this phone or computer can do. */
export type Can = "ready" | "iphone-home" | "iphone-old" | "no";

const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function canAlert(): Can {
  const has = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIPhone()) {
    const v = navigator.userAgent.match(/OS (\d+)[_.](\d+)/);
    if (v && (Number(v[1]) < 16 || (Number(v[1]) === 16 && Number(v[2]) < 4))) return "iphone-old";
    const installed = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    if (!installed) return "iphone-home";
  }
  return has ? "ready" : "no";
}

export function whereBlocked(): string {
  const ua = navigator.userAgent;
  if (isIPhone()) return "Open the iPhone's Settings, tap Notifications, find Advatar, and switch on Allow Notifications. Then come back here.";
  if (/Android/.test(ua)) return "Press and hold the app's icon, tap App info, then Notifications, and switch them on. In Chrome: tap the icon next to the address, then Permissions, then Notifications.";
  return "Click the icon next to the address at the top of this window, find Notifications, and choose Allow. Then reload the page. If nothing shows up, also check your computer's own notification settings.";
}

export function deviceName(): string {
  const ua = navigator.userAgent;
  const what = /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android phone" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows computer" : /CrOS/.test(ua) ? "Chromebook" : "Computer";
  const app = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return app && !/iPhone|iPad/.test(what) ? `${what}, ${app}` : what;
}

const bytes = (key: string) => Uint8Array.from(atob((key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const text = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");

export const worker = () => navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(() => navigator.serviceWorker.ready);

const asSub = (s: PushSubscription): Sub => ({ endpoint: s.endpoint, p256dh: text(s.getKey("p256dh")), auth: text(s.getKey("auth")) });

/** What's switched on in this browser, if anything. Never asks. */
export async function currentSub(): Promise<Sub | null> {
  if (canAlert() !== "ready" || Notification.permission !== "granted") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const s = await reg?.pushManager.getSubscription();
  return s ? asSub(s) : null;
}

const ask = (body: unknown) => fetch("/api/alerts/device", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true });

/** Is this device switched on for whoever's signed in? */
export async function deviceOn(sub: Sub): Promise<boolean> {
  const r = await ask({ sub }).catch(() => null);
  return Boolean(r?.ok && (await r.json().catch(() => null))?.on);
}

/** Something was opened here: take it off their other phones and computers. */
export const openedHere = () => void ask({ opened: true }).catch(() => {});

/** Only ever called after they press the button. */
export async function subscribe(key: string): Promise<Sub> {
  const reg = await worker();
  const want = bytes(key);
  const old = await reg.pushManager.getSubscription();
  if (old && text(old.options.applicationServerKey) !== key.replace(/=+$/, "")) await old.unsubscribe();
  return asSub(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want as unknown as BufferSource }));
}

export async function unsubscribe(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration("/");
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}

/** Takes cards that have been dealt with off this device, and puts the number on the app's icon right. */
export async function tidy(unread: { id: string; kind: string }[]): Promise<void> {
  const keep = new Set(unread.flatMap((n) => [n.id, n.kind]));
  const reg = await navigator.serviceWorker?.getRegistration("/").catch(() => undefined);
  for (const n of (await reg?.getNotifications().catch(() => [])) ?? []) if (!keep.has(n.tag)) n.close();
  const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (Notification.permission === "granted") await (unread.length ? nav.setAppBadge?.(unread.length) : nav.clearAppBadge?.())?.catch(() => {});
}
