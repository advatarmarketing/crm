import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncYoutubeLinks } from "@/lib/social/sync";
import { seoUpkeep } from "@/lib/seo/server";
import { guideUpkeep } from "@/lib/guide/upkeep";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The daily refresh of YouTube video links' numbers, through YouTube's
 * own API (YOUTUBE_API_KEY). vercel.json runs it every morning.
 *
 * Instagram, TikTok, Facebook, LinkedIn and X numbers come from the
 * scraper instead (scraper/ in the repository, run by GitHub Actions at
 * 5pm UK time).
 *
 * It also finishes yesterday's website visitor numbers for every client
 * site and clears visitor events older than 90 days (site_upkeep, 0079).
 *
 * Then the websites' SEO upkeep (0082): health checks, Google Search
 * Console numbers, weekly audits and monthly AI summaries.
 *
 * Before that, the videographer guide's own upkeep (0094), with its own
 * 45 seconds so it can't hold up the rest.
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is
 * set; anyone else is turned away.
 */
export async function GET(request: Request) {
  const started = Date.now();
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let sitesTotalled: number | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).rpc("site_upkeep");
    if (!error) sitesTotalled = Number(data) || 0;
  } catch {
    /* before 0079: nothing to do */
  }
  const youtube = await syncYoutubeLinks(createAdminClient());
  const guide = await guideUpkeep(createAdminClient(), Date.now() + 45_000);
  // Phase 3 (0082): site health, Google search numbers, the weekly SEO
  // audits (a few each morning) and monthly AI summaries. Vercel allows
  // two crons, so it rides on this one and stops before the time limit.
  let seo: unknown = null;
  try {
    seo = await seoUpkeep(started + (maxDuration - 25) * 1000);
  } catch (e) {
    seo = { error: e instanceof Error ? e.message : "failed" };
  }
  return NextResponse.json({ videoLinksUpdated: youtube, sitesTotalled, guide, seo });
}
