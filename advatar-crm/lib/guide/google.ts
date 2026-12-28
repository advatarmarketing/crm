import "server-only";
import { YOUTUBE_KEY_ENV } from "@/lib/performance/youtube";

/**
 * YouTube search and checks, and the list of files in our Drive folder
 * (0094). One key for both, on the server only.
 */
type Got<T> = { ok: true; data: T } | { ok: false; error: string };

async function ask<T>(url: URL, what: "YouTube" | "Drive"): Promise<Got<T>> {
  const key = process.env[YOUTUBE_KEY_ENV]?.trim();
  if (!key) return { ok: false, error: `No key yet. Add ${YOUTUBE_KEY_ENV} in Vercel's settings.` };
  url.searchParams.set("key", key);
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, data: (await res.json()) as T };
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
    const reason = body?.error?.errors?.[0]?.reason ?? "";
    const said = body?.error?.message ?? "";
    if (/quota|rateLimit/i.test(reason)) return { ok: false, error: `${what} says we've used today's free searches. It'll try again next time.` };
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason) || /has not been used|is disabled|are blocked/i.test(said))
      return { ok: false, error: what === "Drive" ? "The key works for YouTube only. In Google Cloud, switch on the Google Drive API and let this key use it." : "The key isn't allowed to use YouTube. In Google Cloud, switch on the YouTube Data API for it." };
    if (res.status === 404) return { ok: false, error: what === "Drive" ? "Google can't see that folder. It has to be shared as “Anyone with the link”." : "YouTube couldn't find that." };
    if (res.status === 400 || res.status === 401 || res.status === 403) return { ok: false, error: what === "Drive" ? "Google said no. Check the folder is shared as “Anyone with the link”, and the key may use Google Drive." : "YouTube refused the key. Check it in Vercel's settings." };
    return { ok: false, error: `${what} didn't answer (${res.status}).` };
  } catch {
    return { ok: false, error: `Couldn't reach ${what}.` };
  }
}

const plain = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export interface Found {
  youtube_id: string;
  title: string;
  channel: string | null;
}

/** Safe videos that are allowed to play on our pages. */
export async function searchYoutube(query: string): Promise<Got<Found[]>> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  for (const [k, v] of Object.entries({ part: "snippet", type: "video", q: query, maxResults: "20", safeSearch: "strict", videoEmbeddable: "true", relevanceLanguage: "en" })) url.searchParams.set(k, v);
  const res = await ask<{ items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[] }>(url, "YouTube");
  if (!res.ok) return res;
  return {
    ok: true,
    data: (res.data.items ?? [])
      .filter((i) => /^[A-Za-z0-9_-]{6,20}$/.test(i.id?.videoId ?? "") && i.snippet?.title)
      .map((i) => ({ youtube_id: i.id!.videoId!, title: plain(i.snippet!.title!).slice(0, 300), channel: i.snippet?.channelTitle ? plain(i.snippet.channelTitle).slice(0, 200) : null })),
  };
}

/** Why each video that no longer plays doesn't. Ones that are fine aren't in it. */
export async function checkYoutube(ids: string[], deadline = Infinity): Promise<Got<{ dead: Map<string, string>; checked: string[] }>> {
  const dead = new Map<string, string>();
  const checked: string[] = [];
  for (let i = 0; i < ids.length && Date.now() < deadline; i += 50) {
    const some = ids.slice(i, i + 50);
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "status");
    url.searchParams.set("id", some.join(","));
    url.searchParams.set("maxResults", "50");
    const res = await ask<{ items?: { id: string; status?: { embeddable?: boolean; privacyStatus?: string } }[] }>(url, "YouTube");
    if (!res.ok) return res;
    const got = new Map((res.data.items ?? []).map((v) => [v.id, v.status]));
    // Nothing back for a whole page of videos is a hiccup, not fifty deleted videos.
    if (!got.size && some.length > 3) return { ok: false, error: "YouTube sent back an empty answer. It'll try again next time." };
    for (const id of some) {
      checked.push(id);
      const s = got.get(id);
      if (!got.has(id)) dead.set(id, "Deleted or private");
      else if (s?.privacyStatus === "private") dead.set(id, "Private");
      else if (s?.embeddable === false) dead.set(id, "Not allowed to play outside YouTube");
    }
  }
  return { ok: true, data: { dead, checked } };
}

export function driveFolderId(v: string | null | undefined): string | null {
  const t = v?.trim() ?? "";
  const m = t.match(/\/folders\/([A-Za-z0-9_-]{10,})/) ?? t.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{15,}$/.test(t) ? t : null;
}

export async function listDriveFolder(folder: string): Promise<Got<{ id: string; name: string }[]>> {
  const id = driveFolderId(folder);
  if (!id) return { ok: false, error: "That doesn't look like a Drive folder link." };
  const out: { id: string; name: string }[] = [];
  let page = "";
  for (let i = 0; i < 5; i++) {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("q", `'${id}' in parents and trashed = false and mimeType contains 'video/'`);
    url.searchParams.set("fields", "nextPageToken, files(id, name)");
    url.searchParams.set("pageSize", "200");
    url.searchParams.set("supportsAllDrives", "true");
    url.searchParams.set("includeItemsFromAllDrives", "true");
    if (page) url.searchParams.set("pageToken", page);
    const res = await ask<{ nextPageToken?: string; files?: { id: string; name: string }[] }>(url, "Drive");
    if (!res.ok) return res;
    out.push(...(res.data.files ?? []));
    page = res.data.nextPageToken ?? "";
    if (!page) break;
  }
  return { ok: true, data: out };
}
