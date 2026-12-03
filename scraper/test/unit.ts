// npx tsx test/unit.ts
import { parseCount } from "../src/numbers.js";
import { countsFromSummary, tiktokStats, postFromLink, postedFromKey, plausible } from "../src/platforms.js";
import { londonMarks, cost, money } from "../src/store.js";
import { clean } from "../src/read.js";
import { instagramAccount, instagramPost, instagramUsername, tiktokAccount, tiktokPost, tiktokUsername } from "../src/apify.js";

let fails = 0;
const eq = (n: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) fails++;
  console.log(ok ? "PASS" : "FAIL", n, ok ? "" : `${JSON.stringify(a)} != ${JSON.stringify(b)}`);
};

eq("12.3K", parseCount("12.3K"), { value: 12300, abbreviated: true });
eq("1.2M followers", parseCount("1.2M followers"), { value: 1200000, abbreviated: true });
eq("1,204", parseCount("1,204"), { value: 1204, abbreviated: false });
eq("1.204 (European)", parseCount("1.204"), { value: 1204, abbreviated: false });
eq("12,3K (comma decimal)", parseCount("12,3K"), { value: 12300, abbreviated: true });
eq("2.1 million", parseCount("2.1 million subscribers"), { value: 2100000, abbreviated: true });
eq("850", parseCount("850"), { value: 850, abbreviated: false });
eq("no number", parseCount("Followers"), { value: null, abbreviated: false });
eq("12.5 without suffix isn't a count", parseCount("12.5").value, null);
eq("1 204 (space)", parseCount("1 204").value, 1204);

eq("IG reel link", postFromLink("instagram", "/rapid247/reel/DAbcdefgh02/", "https://www.instagram.com/rapid247")?.key, "ig:DAbcdefgh02");
eq("TikTok video", postFromLink("tiktok", "https://www.tiktok.com/@a/video/7400000000000000001?lang=en", "https://www.tiktok.com/")?.key, "tt:7400000000000000001");
eq("YouTube watch", postFromLink("youtube", "/watch?v=dQw4w9WgXcQ&t=1", "https://www.youtube.com/@x/videos")?.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
eq("YouTube short", postFromLink("youtube", "/shorts/abcDEF12345", "https://www.youtube.com/")?.key, "yt:abcDEF12345");
eq("X status (own)", postFromLink("x", "/rapid247/status/1790000000000000000", "https://x.com/rapid247", "rapid247")?.key, "x:1790000000000000000");
eq("X status (someone else's)", postFromLink("x", "/other/status/1790000000000000000", "https://x.com/rapid247", "rapid247"), null);
eq("LinkedIn post", postFromLink("linkedin", "https://www.linkedin.com/posts/rapid_hello-activity-7250000000000000000-abcd", "https://www.linkedin.com/")?.key, "li:7250000000000000000");
eq("Facebook reel", postFromLink("facebook", "https://www.facebook.com/reel/1114235920664408", "https://www.facebook.com/")?.key, "fb:1114235920664408");
eq("Facebook pfbid post", postFromLink("facebook", "https://www.facebook.com/rapid/posts/pfbid0abc?__cft__=x", "https://www.facebook.com/")?.url, "https://www.facebook.com/rapid/posts/pfbid0abc");
eq("profile link isn't a post", postFromLink("instagram", "/explore/", "https://www.instagram.com/"), null);

eq("TikTok id date", postedFromKey("tt:7470969622276164906")?.toISOString().slice(0, 10), "2025-02-13"); // matches create_time 1739470683
eq("X id date", postedFromKey("x:1790000000000000000")?.toISOString().slice(0, 7), "2024-05");
eq("IG shortcode date (DH3tWudxIKB = 31 Mar 2025)", postedFromKey("ig:DH3tWudxIKB")?.toISOString().slice(0, 10), "2025-03-31");
eq("implausible date dropped", plausible(new Date("1999-01-01")), null);

const summer = londonMarks(new Date("2026-07-10T16:05:00Z"));
eq("summer: 16:05 UTC is 17:00 in London", summer.hour, 17);
eq("summer: London midnight is 23:00 UTC the day before", summer.dayStart.toISOString(), "2026-07-09T23:00:00.000Z");
const winter = londonMarks(new Date("2026-01-10T16:05:00Z"));
eq("winter: 16:05 UTC is 16:00 in London (skipped)", winter.hour, 16);
eq("winter: 17:05 UTC is 17:00", londonMarks(new Date("2026-01-10T17:05:00Z")).hour, 17);
eq("month start (winter)", winter.monthStart.toISOString(), "2026-01-01T00:00:00.000Z");
eq("last month start across new year", winter.lastMonthStart.toISOString(), "2025-12-01T00:00:00.000Z");

const s = { scraper_model: "claude-haiku-5-5", posts_per_profile: 3, monthly_budget_usd: 10, gbp_per_usd: 0.79, prices: { "claude-haiku-5-5": { input: 0.1, output: 0.5 } } };
eq("money shows pounds first", money(s, 1, 2), "£0.79 ($1.00)");
eq("cost from usage", cost(s, "claude-haiku-5-5", 1_000_000, 1_000_000), 0.6);
eq("unknown model costs 0 (shown as such)", cost(s, "other", 100, 100), 0);

const c = clean([{ name: "followers", label: "Followers", text: "12.3K", value: 12000, abbreviated: true, confidence: 0.9 }]);
eq("AI value disagrees with its own text: text wins, confidence lowered", [c[0].value, c[0].confidence], [12300, 0.5]);

eq("Instagram page summary", countsFromSummary("1,234 Followers, 56 Following, 78 Posts - See Instagram photos and videos from Rapid (@rapid247)"), [{ name: "followers", text: "1,234" }, { name: "following", text: "56" }, { name: "posts", text: "78" }]);
eq("TikTok page summary", countsFromSummary("Rapid (@rapid247) on TikTok | 3.4K Likes. 361 Followers. Watch the latest video").map((x) => x.name + ":" + x.text), ["followers:361", "likes:3.4K"]);
eq("Instagram post summary", countsFromSummary('1,234 likes, 56 comments - advatar.marketing on November 3, 2025: "Behind the scenes"').map((x) => x.name + ":" + x.text), ["likes:1,234", "comments:56"]);
eq("one like, one comment", countsFromSummary("1 like, 1 comment - someone").map((x) => x.name + ":" + x.text), ["likes:1", "comments:1"]);
eq("embed page text", countsFromSummary("advatar.marketing\nView profile\n2.1K likes\nView all 48 comments\n12.5K plays").map((x) => x.name + ":" + x.text), ["likes:2.1K", "comments:48", "views:12.5K"]);
eq("no counts in a plain description", countsFromSummary("Welcome to our page"), []);

{
  const data = { __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: { id: "7450000000000000001", stats: { diggCount: 949, shareCount: 12, commentCount: 23, playCount: 26012, collectCount: 40 } } } }, "webapp.related": { itemList: [{ id: "7450000000000000002", stats: { playCount: 999999, diggCount: 1 } }] } } };
  const html = `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(data)}</script></html>`;
  eq("TikTok page data: this video's numbers", tiktokStats(html, "7450000000000000001"), { views: 26012, likes: 949, comments: 23, shares: 12, saves: 40 });
  eq("TikTok page data: another video isn't ours", tiktokStats(html, "7450000000000000003"), {});
  const v2 = { ItemModule: { "7450000000000000004": { id: "7450000000000000004", statsV2: { playCount: "3542", diggCount: "210", shareCount: "3", commentCount: "9", collectCount: "1" } } } };
  eq("TikTok page data: text counts (statsV2)", tiktokStats(`<script id="SIGI_STATE" type="application/json">${JSON.stringify(v2)}</script>`, "7450000000000000004").views, 3542);
  eq("TikTok page data: no data", tiktokStats("<html></html>", "1"), {});
}

// ---------------------------------------------------------------- Apify
eq("IG username from profile link", instagramUsername("https://www.instagram.com/hayaat_welfare_trust/?hl=en"), "hayaat_welfare_trust");
eq("IG username: a post link isn't a profile", instagramUsername("https://www.instagram.com/p/ABCdef123/"), null);
eq("TikTok username", tiktokUsername("https://www.tiktok.com/@hayaat_welfare_trust?lang=en"), "hayaat_welfare_trust");
eq("IG reel: plays are its views", instagramPost({ shortCode: "DAbc123xyz", type: "Video", timestamp: "2026-11-20T18:00:00.000Z", likesCount: 120, commentsCount: 7, videoViewCount: 900, videoPlayCount: 2500, caption: "Hi" }), {
  key: "ig:DAbc123xyz", url: "https://www.instagram.com/p/DAbc123xyz/", postedAt: "2026-11-20T18:00:00.000Z", caption: "Hi", views: 2500, likes: 120, comments: 7, shares: null, saves: null, isVideo: true, thumbnail: null,
});
eq("IG photo: no views, hidden likes (-1) are unknown", (({ views, likes }) => ({ views, likes }))(instagramPost({ shortCode: "DPhoto1234", type: "Image", likesCount: -1, commentsCount: 2 })!), { views: null, likes: null });
eq("IG item without a code is skipped", instagramPost({ type: "Video" }), null);
eq("TikTok item", tiktokPost({ id: "7707374027005775126", webVideoUrl: "https://www.tiktok.com/@hayaat_welfare_trust/video/7707374027005775126", createTimeISO: "2026-11-28T12:00:00.000Z", playCount: 2698, diggCount: 304, commentCount: 6, shareCount: 10, collectCount: 3, text: "Story", authorMeta: { name: "hayaat_welfare_trust", fans: 5487 } }), {
  key: "tt:7707374027005775126", url: "https://www.tiktok.com/@hayaat_welfare_trust/video/7707374027005775126", postedAt: "2026-11-28T12:00:00.000Z", caption: "Story", views: 2698, likes: 304, comments: 6, shares: 10, saves: 3, isVideo: true, thumbnail: null,
});
eq("TikTok item: unix time and stats object", (({ postedAt, views }) => ({ postedAt, views }))(tiktokPost({ id: "7450000000000000009", createTime: 1764331200, stats: { playCount: 77 } })!), { postedAt: "2025-11-28T12:00:00.000Z", views: 77 });

{
  // A fake Apify: answers by which run it is.
  const calls: { actor: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ actor: url.split("/acts/")[1].split("/")[0], body, auth: new Headers(init?.headers).get("authorization") });
    let items: unknown[] = [];
    if (body.resultsType === "details") items = [{ username: "hayaat", followersCount: 5487, followsCount: 10, postsCount: 40, latestPosts: [{ shortCode: "DLatest0001", type: "Video", videoPlayCount: 50, ownerUsername: "hayaat" }] }];
    if (body.resultsType === "posts")
      items = [
        { shortCode: "DPost000001", type: "Video", videoPlayCount: 1000, likesCount: 20, commentsCount: 1, ownerUsername: "hayaat", timestamp: "2026-11-25T10:00:00Z" },
        { shortCode: "DOther00001", type: "Video", videoPlayCount: 99999, ownerUsername: "someone_else" },
        { shortCode: "DPost000001", type: "Video", videoPlayCount: 1000, ownerUsername: "hayaat" },
      ];
    if (body.profiles) items = [{ id: "7450000000000000011", playCount: 300, diggCount: 9, authorMeta: { name: "hayaat", fans: 120 } }];
    if (body.postURLs) items = [{ id: "7450000000000000012", playCount: 40, authorMeta: { name: "hayaat", fans: 121 } }];
    return new Response(JSON.stringify(items), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  process.env.APIFY_TOKEN = "test-token";
  const ig = await instagramAccount("instagram.com/hayaat", { since: "2026-11-01", limit: 60, extraPostUrls: [] }, fake);
  eq("IG account: followers", ig.followers, 5487);
  eq("IG account: own posts, once each, not someone else's", ig.posts.map((p) => p.key).sort(), ["ig:DLatest0001", "ig:DPost000001"]);
  eq("IG account: asks for posts since the start", calls.find((c) => c.body.resultsType === "posts")?.body.onlyPostsNewerThan, "2026-11-01");
  eq("IG account: token sent as a header", calls[0].auth, "Bearer test-token");
  eq("IG account: the Instagram scraper", calls[0].actor, "apify~instagram-scraper");
  const tt = await tiktokAccount("https://www.tiktok.com/@hayaat", { since: "2026-11-01", limit: 60, extraPostUrls: ["https://www.tiktok.com/@hayaat/video/7450000000000000012"] }, fake);
  eq("TikTok account: followers from the author", tt.followers, 120);
  eq("TikTok account: profile and linked posts", tt.posts.map((p) => `${p.key}=${p.views}`), ["tt:7450000000000000011=300", "tt:7450000000000000012=40"]);
  eq("TikTok account: the TikTok scraper", calls.filter((c) => c.actor === "clockworks~tiktok-scraper").length, 2);
  const refused = (async () => new Response("no", { status: 401 })) as typeof fetch;
  let msg = "";
  await instagramAccount("instagram.com/hayaat", { since: "2026-11-01", limit: 5, extraPostUrls: [] }, refused).catch((e) => (msg = e.message));
  eq("Apify refusing the token says so", /refused the APIFY_TOKEN/.test(msg), true);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
