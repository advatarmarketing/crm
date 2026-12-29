import { youtubeId } from "@/lib/performance/youtube";

/**
 * Which YouTube videos in the guide the team sees (0102). A video only shows
 * once somebody has pressed Keep, so nothing appears that hasn't been looked
 * at. Anything that goes wrong here hides videos rather than showing them.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type Choice = "keep" | "remove";
export interface Choices {
  /** false: database update 0102 hasn't been run. */
  available: boolean;
  by: Map<string, Choice>;
}

export async function loadChoices(db: Db): Promise<Choices> {
  const { data, error } = await db.from("guide_video_choices").select("youtube_id, choice").limit(5000);
  return { available: !error, by: new Map(((data ?? []) as { youtube_id: string; choice: Choice }[]).map((r) => [r.youtube_id, r.choice])) };
}

/** A main video shows if it's ours (Drive), or a YouTube one that's been kept. */
export function shows(url: string | null, c: Choices): boolean {
  if (!url) return false;
  const id = youtubeId(url);
  return id ? c.by.get(id) === "keep" : true;
}

/** Saves the choice for one or more videos. Works in the browser and on the server. */
export async function choose(db: Db, ids: string[], choice: Choice): Promise<{ error: { message: string } | null }> {
  if (!ids.length) return { error: null };
  const { error, status } = await db.from("guide_video_choices").upsert(ids.map((youtube_id) => ({ youtube_id, choice, chosen_at: new Date().toISOString() })), { onConflict: "youtube_id" });
  // 404: the table isn't there yet. The reply can come without any words in it.
  if (error) return { error: { message: status === 404 ? "Run database update 0102 in Supabase first." : error.message || "That didn't save. Try again." } };
  // Ones the weekly search found were still waiting for a yes.
  return choice === "keep" ? db.from("style_refs").update({ status: "approved" }).in("youtube_id", ids).eq("status", "review") : { error: null };
}

/** Filming on a phone, or phone gimbals: not how we work. */
export const looksLikePhone = (title: string) => /\b(dji|osmo|iphones?|smart ?phones?|phones?|android)\b/i.test(title);

/** Swaps a style's main video. The old one joins the style's other videos, so it isn't lost. */
export async function makeMain(db: Db, styleId: string, to: { url: string; title: string; channel: string | null }): Promise<{ error: { message: string } | null }> {
  const id = youtubeId(to.url);
  if (id) {
    const res = await choose(db, [id], "keep");
    if (res.error) return res;
  }
  const { data: style, error } = await db.from("styles").select("example_url, example_title, example_channel").eq("id", styleId).single();
  if (error) return { error };
  const old = youtubeId(style.example_url ?? "");
  if (old && old !== id) {
    const res = await db.from("style_refs").upsert({ style_id: styleId, youtube_id: old, title: style.example_title ?? "Video", channel: style.example_channel, status: "approved", source: "us", position: 400 }, { onConflict: "style_id,youtube_id", ignoreDuplicates: true });
    if (res.error) return res;
  }
  return db.from("styles").update({ example_url: to.url, example_title: to.title, example_channel: to.channel, stand_in: false }).eq("id", styleId);
}
