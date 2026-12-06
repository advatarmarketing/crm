import { postFromLink } from "./platforms.js";
/**
 * Instagram and TikTok numbers from Apify (apify.com), instead of
 * screenshots read by Claude.
 *
 * Logged out, Instagram hides view counts and often the whole profile,
 * and TikTok only shows rounded numbers; the scraper's screenshots
 * could only read what was on screen. Apify's ready-made scrapers
 * return every post with its exact views (plays), likes, comments and
 * shares, and the profile's follower count, as data.
 *
 * Switched on by the APIFY_TOKEN secret. Which Apify scrapers are used
 * can be changed with APIFY_INSTAGRAM_ACTOR, APIFY_TIKTOK_ACTOR and, for
 * Facebook, APIFY_FACEBOOK_PAGE_ACTOR / _POSTS_ACTOR / _REELS_ACTOR
 * (defaults below). Field names are read defensively: Apify's scrapers
 * have renamed fields before, so each number is taken from the first
 * of its known names that is there.
 */

export const IG_ACTOR = () => process.env.APIFY_INSTAGRAM_ACTOR?.trim() || "apify~instagram-scraper";
export const TT_ACTOR = () => process.env.APIFY_TIKTOK_ACTOR?.trim() || "clockworks~tiktok-scraper";
export const FB_PAGE_ACTOR = () => process.env.APIFY_FACEBOOK_PAGE_ACTOR?.trim() || "apify~facebook-pages-scraper";
export const FB_POSTS_ACTOR = () => process.env.APIFY_FACEBOOK_POSTS_ACTOR?.trim() || "apify~facebook-posts-scraper";
export const FB_REELS_ACTOR = () => process.env.APIFY_FACEBOOK_REELS_ACTOR?.trim() || "apify~facebook-reels-scraper";

export const apifyOn = () => Boolean(process.env.APIFY_TOKEN?.trim());

/** One post as the rest of the scraper wants it. Null: not given. */
export interface ApifyPost {
  key: string;
  url: string;
  postedAt: string | null;
  caption: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  isVideo: boolean;
  thumbnail: string | null;
}

export interface ApifyAccount {
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  posts: ApifyPost[];
}

/** Runs an Apify scraper and waits for what it found (up to 5 minutes). */
export async function runActor(actor: string, input: unknown, fetcher: typeof fetch = fetch): Promise<Record<string, unknown>[]> {
  const token = process.env.APIFY_TOKEN?.trim();
  if (!token) throw new Error("APIFY_TOKEN isn't set.");
  const res = await fetcher(`https://api.apify.com/v2/acts/${encodeURIComponent(actor).replace("%7E", "~")}/run-sync-get-dataset-items?timeout=280&clean=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(300_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("Apify refused the APIFY_TOKEN. Check it in GitHub → Settings → Secrets and variables → Actions.");
  if (res.status === 402) throw new Error("Apify says the account is out of credit. Top it up on apify.com.");
  if (res.status === 408) throw new Error("Apify took longer than 5 minutes. It will try again at the next run.");
  if (!res.ok) throw new Error(`Apify answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) throw new Error("Apify sent back something unexpected.");
  return data.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
}

// -------------------------------------------------------------- reading fields

function num(...values: unknown[]): number | null {
  for (const v of values) {
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    // Apify uses -1 for "hidden by the account" (Instagram likes).
    if (typeof n === "number" && Number.isFinite(n) && n >= 0) return Math.round(n);
  }
  return null;
}

function str(...values: unknown[]): string | null {
  for (const v of values) if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function iso(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === "string" && v.trim()) {
    const d = new Date(/^\d+$/.test(v) ? Number(v) * (v.length <= 10 ? 1000 : 1) : v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

// -------------------------------------------------------------- Instagram

export function instagramUsername(profileUrl: string): string | null {
  try {
    const u = new URL(profileUrl.trim().startsWith("http") ? profileUrl.trim() : `https://${profileUrl.trim()}`);
    const first = u.pathname.split("/").filter(Boolean)[0];
    return first && !["p", "reel", "reels", "tv", "explore", "stories"].includes(first) ? first.replace(/^@/, "") : null;
  } catch {
    return null;
  }
}

export function instagramPost(item: Record<string, unknown>): ApifyPost | null {
  const code = str(item.shortCode, item.shortcode, item.code);
  if (!code || !/^[A-Za-z0-9_-]{5,}$/.test(code)) return null;
  const type = String(item.type ?? item.productType ?? "").toLowerCase();
  const isVideo = /video|reel|clips|igtv/.test(type) || item.isVideo === true || num(item.videoPlayCount, item.videoViewCount, item.playsCount) !== null;
  return {
    key: `ig:${code}`,
    url: `https://www.instagram.com/p/${code}/`,
    postedAt: iso(item.timestamp ?? item.takenAtTimestamp ?? item.taken_at),
    caption: str(item.caption),
    // What Instagram shows as "views" on a reel is its plays.
    views: isVideo ? num(item.videoPlayCount, item.playsCount, item.igPlayCount, item.videoViewCount, item.viewsCount) : null,
    likes: num(item.likesCount, item.likes),
    comments: num(item.commentsCount, item.comments),
    shares: num(item.sharesCount, item.shareCount, item.reshareCount),
    saves: num(item.savesCount, item.saveCount),
    isVideo,
    thumbnail: str(item.displayUrl, item.thumbnailUrl, item.imageUrl),
  };
}

/**
 * The profile (followers) and its posts since `since` (YYYY-MM-DD),
 * plus any older post links given, in two runs of the same scraper.
 */
export async function instagramAccount(
  profileUrl: string,
  opts: { since: string; limit: number; extraPostUrls: string[] },
  fetcher: typeof fetch = fetch
): Promise<ApifyAccount> {
  const user = instagramUsername(profileUrl);
  if (!user) throw new Error("That Instagram link isn't a profile.");
  const profile = `https://www.instagram.com/${user}/`;
  const [details, posts] = await Promise.all([
    runActor(IG_ACTOR(), { directUrls: [profile], resultsType: "details", resultsLimit: 1, addParentData: false }, fetcher),
    runActor(
      IG_ACTOR(),
      {
        directUrls: [profile, ...opts.extraPostUrls],
        resultsType: "posts",
        resultsLimit: opts.limit,
        onlyPostsNewerThan: opts.since,
        addParentData: false,
      },
      fetcher
    ),
  ]);
  const d = details.find((x) => str(x.username, x.ownerUsername)?.toLowerCase() === user.toLowerCase()) ?? details[0] ?? {};
  if (str(d.error, d.errorDescription) && num(d.followersCount) === null) throw new Error(`Apify couldn't open the Instagram profile: ${str(d.errorDescription, d.error)}`);
  const seen = new Set<string>();
  const out: ApifyPost[] = [];
  // Posts from the profile, and from the latest-posts list of the details run.
  for (const item of [...posts, ...(Array.isArray(d.latestPosts) ? (d.latestPosts as Record<string, unknown>[]) : [])]) {
    const p = instagramPost(obj(item));
    if (!p || seen.has(p.key)) continue;
    // Someone else's post (a tag or a collaboration) isn't this account's.
    const owner = str(item.ownerUsername, obj(item.owner).username);
    if (owner && owner.toLowerCase() !== user.toLowerCase() && !opts.extraPostUrls.some((u) => u.includes(p.key.slice(3)))) continue;
    seen.add(p.key);
    out.push(p);
  }
  return {
    followers: num(d.followersCount, d.followers),
    following: num(d.followsCount, d.followingCount, d.following),
    postsCount: num(d.postsCount, d.mediaCount),
    posts: out,
  };
}

// -------------------------------------------------------------- TikTok

export function tiktokUsername(profileUrl: string): string | null {
  try {
    const u = new URL(profileUrl.trim().startsWith("http") ? profileUrl.trim() : `https://${profileUrl.trim()}`);
    const m = u.pathname.match(/\/@([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

export function tiktokPost(item: Record<string, unknown>): ApifyPost | null {
  const id = str(item.id, item.videoId, item.aweme_id) ?? (typeof item.id === "number" ? String(item.id) : null);
  const link = str(item.webVideoUrl, item.url, item.postUrl);
  const fromLink = link?.match(/\/(?:video|photo)\/(\d{8,})/)?.[1] ?? null;
  const key = id && /^\d{8,}$/.test(id) ? id : fromLink;
  if (!key) return null;
  const author = obj(item.authorMeta);
  const handle = str(author.name, author.uniqueId, item.authorUsername) ?? link?.match(/\/@([^/]+)\//)?.[1] ?? "user";
  const stats = obj(item.stats);
  return {
    key: `tt:${key}`,
    url: `https://www.tiktok.com/@${handle}/video/${key}`,
    postedAt: iso(item.createTimeISO ?? item.createTime ?? item.createdAt),
    caption: str(item.text, item.desc, item.description),
    views: num(item.playCount, stats.playCount, item.views),
    likes: num(item.diggCount, stats.diggCount, item.likes),
    comments: num(item.commentCount, stats.commentCount, item.comments),
    shares: num(item.shareCount, stats.shareCount, item.shares),
    saves: num(item.collectCount, stats.collectCount, item.saves),
    isVideo: true,
    thumbnail: str(obj(item.videoMeta).coverUrl, item.coverUrl, item.cover),
  };
}

export async function tiktokAccount(
  profileUrl: string,
  opts: { since: string; limit: number; extraPostUrls: string[] },
  fetcher: typeof fetch = fetch
): Promise<ApifyAccount> {
  const user = tiktokUsername(profileUrl);
  if (!user) throw new Error("That TikTok link isn't a profile (it should look like tiktok.com/@name).");
  const runs = [
    runActor(
      TT_ACTOR(),
      {
        profiles: [user],
        resultsPerPage: opts.limit,
        profileSorting: "latest",
        oldestPostDateUnified: opts.since,
        shouldDownloadVideos: false,
        shouldDownloadCovers: false,
        shouldDownloadSubtitles: false,
        shouldDownloadSlideshowImages: false,
      },
      fetcher
    ),
  ];
  if (opts.extraPostUrls.length) {
    runs.push(
      runActor(
        TT_ACTOR(),
        {
          postURLs: opts.extraPostUrls,
          shouldDownloadVideos: false,
          shouldDownloadCovers: false,
          shouldDownloadSubtitles: false,
          shouldDownloadSlideshowImages: false,
        },
        fetcher
      )
    );
  }
  const items = (await Promise.all(runs)).flat();
  const seen = new Set<string>();
  const posts: ApifyPost[] = [];
  let followers: number | null = null;
  let following: number | null = null;
  let postsCount: number | null = null;
  for (const item of items) {
    const author = obj(item.authorMeta);
    if (str(author.name, author.uniqueId)?.toLowerCase() === user.toLowerCase()) {
      followers ??= num(author.fans, author.followers, author.followerCount);
      following ??= num(author.following, author.followingCount);
      postsCount ??= num(author.video, author.videoCount);
    }
    const p = tiktokPost(item);
    if (!p || seen.has(p.key)) continue;
    seen.add(p.key);
    posts.push(p);
  }
  if (!posts.length && followers === null) {
    const err = items.map((x) => str(x.error, x.errorDescription)).find(Boolean);
    throw new Error(err ? `Apify couldn't read the TikTok profile: ${err}` : "Apify found nothing on that TikTok profile.");
  }
  return { followers, following, postsCount, posts };
}

// -------------------------------------------------------------- Facebook

/** The page's own link, without /reels, /posts or anything after. */
export function facebookPage(profileUrl: string): string | null {
  try {
    const u = new URL(profileUrl.trim().startsWith("http") ? profileUrl.trim() : `https://${profileUrl.trim()}`);
    if (!/(^|\.)facebook\.com$/.test(u.hostname)) return null;
    if (u.pathname.startsWith("/profile.php")) {
      const id = u.searchParams.get("id");
      return id ? `https://www.facebook.com/profile.php?id=${id}` : null;
    }
    const first = u.pathname.split("/").filter(Boolean)[0];
    return first && !["reel", "watch", "groups", "events", "share"].includes(first) ? `https://www.facebook.com/${first}` : null;
  } catch {
    return null;
  }
}

/** One Facebook post or reel, whichever scraper it came from. */
export function facebookPost(item: Record<string, unknown>): ApifyPost | null {
  const id = str(item.postId, item.reelId, item.videoId, item.id) ?? (typeof item.id === "number" ? String(item.id) : null);
  const links = [item.url, item.reelUrl, item.postUrl, item.topLevelUrl, item.permalink, item.facebookUrl].filter((x): x is string => typeof x === "string");
  let found: { key: string; url: string } | null = null;
  for (const l of links) {
    try {
      found = postFromLink("facebook", l, l);
    } catch {
      found = null;
    }
    if (found) break;
  }
  if (!found && id && /^\d{6,}$/.test(id)) found = { key: `fb:${id}`, url: `https://www.facebook.com/reel/${id}` };
  if (!found) return null;
  const isReel = /\/(reel|videos|watch)\//.test(found.url) || links.some((l) => /\/(reel|videos|watch)\//.test(l)) || item.isVideo === true || "playCount" in item;
  return {
    key: found.key,
    url: found.url,
    postedAt: iso(item.time ?? item.timestamp ?? item.date ?? item.publishTime ?? item.createdAt ?? item.creation_time),
    caption: str(item.text, item.caption, item.message, item.description),
    views: num(item.playCount, item.viewsCount, item.videoViewCount, item.views, item.video_view_count, item.playsCount, item.plays),
    likes: num(item.likesCount, item.likes, item.reactionsCount, item.reactions, item.reactionCount),
    comments: num(item.commentsCount, item.comments, item.commentCount),
    shares: num(item.sharesCount, item.shares, item.shareCount),
    saves: null,
    isVideo: isReel,
    thumbnail: str(item.thumbnail, item.thumbnailUrl, item.image, obj(item.media).thumbnail),
  };
}

/**
 * The page's followers, its posts since `since`, and its reels (which
 * is where Facebook shows each video's views). Any one of the three can
 * fail on its own; only all three failing is an error.
 */
export async function facebookAccount(
  profileUrl: string,
  opts: { since: string; limit: number; extraPostUrls: string[] },
  fetcher: typeof fetch = fetch
): Promise<ApifyAccount> {
  const page = facebookPage(profileUrl);
  if (!page) throw new Error("That Facebook link isn't a page.");
  const [details, posts, reels, extra] = await Promise.allSettled([
    runActor(FB_PAGE_ACTOR(), { startUrls: [{ url: page }] }, fetcher),
    runActor(FB_POSTS_ACTOR(), { startUrls: [{ url: page }], resultsLimit: opts.limit, onlyPostsNewerThan: opts.since }, fetcher),
    runActor(FB_REELS_ACTOR(), { startUrls: [{ url: `${page.replace(/\/$/, "")}/reels` }], resultsLimit: opts.limit }, fetcher),
    opts.extraPostUrls.length
      ? runActor(FB_POSTS_ACTOR(), { startUrls: opts.extraPostUrls.map((url) => ({ url })), resultsLimit: opts.extraPostUrls.length }, fetcher)
      : Promise.resolve([] as Record<string, unknown>[]),
  ]);
  const ok = (r: PromiseSettledResult<Record<string, unknown>[]>) => (r.status === "fulfilled" ? r.value : []);
  if ([details, posts, reels].every((r) => r.status === "rejected")) {
    throw (details as PromiseRejectedResult).reason instanceof Error ? (details as PromiseRejectedResult).reason : new Error("Apify couldn't read the Facebook page.");
  }
  const d = ok(details)[0] ?? {};
  const byKey = new Map<string, ApifyPost>();
  for (const item of [...ok(posts), ...ok(reels), ...ok(extra)]) {
    const p = facebookPost(item);
    if (!p) continue;
    if (p.postedAt && p.postedAt.slice(0, 10) < opts.since && !opts.extraPostUrls.some((u) => u.includes(p.key.slice(3)))) continue;
    const had = byKey.get(p.key);
    // The same video from the posts and the reels scrapers: keep every number either gave.
    byKey.set(
      p.key,
      had
        ? {
            ...had,
            postedAt: had.postedAt ?? p.postedAt,
            caption: had.caption ?? p.caption,
            views: had.views ?? p.views,
            likes: had.likes ?? p.likes,
            comments: had.comments ?? p.comments,
            shares: had.shares ?? p.shares,
            isVideo: had.isVideo || p.isVideo,
            thumbnail: had.thumbnail ?? p.thumbnail,
          }
        : p
    );
  }
  return {
    followers: num(d.followers, d.followersCount, d.followerCount, obj(d.pageInfo).followers),
    following: num(d.followings, d.followingCount),
    postsCount: null,
    posts: Array.from(byKey.values()),
  };
}
