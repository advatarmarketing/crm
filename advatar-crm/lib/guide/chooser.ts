import "server-only";
import { youtubeId } from "@/lib/performance/youtube";
import { loadChoices, looksLikePhone, type Choice } from "./choices";

/** Every YouTube video in the guide, where it's used, and whether it's been kept (0102). */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface ChooserVideo {
  id: string;
  title: string;
  channel: string | null;
  choice: Choice | null;
  /** The style's main video, at the top of its page and on its card. */
  main: boolean;
  phone: boolean;
}
export interface ChooserGroup {
  /** null: Your Journey. */
  styleId: string | null;
  key: string;
  title: string;
  /** What the main video is now, in words. null: none, or not kept. */
  main: string | null;
  videos: ChooserVideo[];
}
export interface Chooser {
  available: boolean;
  groups: ChooserGroup[];
  /** Different videos still to choose. One used in three places counts once. */
  toChoose: number;
}

export async function loadChooser(db: Db): Promise<Chooser> {
  const [styles, refs, levels, dead, choices] = await Promise.all([
    db.from("styles").select("id, key, title, example_url, example_title, example_channel").order("position").order("title"),
    db.from("style_refs").select("style_id, youtube_id, title, channel").neq("status", "rejected").order("position").order("found_at").limit(2000),
    db.from("journey_levels").select("watch").order("position"),
    db.from("guide_dead").select("youtube_id"),
    loadChoices(db),
  ]);
  const gone = new Set(((dead.data ?? []) as Db[]).map((d) => d.youtube_id));
  const make = (id: string, title: string, channel: string | null, main = false): ChooserVideo => ({ id, title, channel, main, choice: choices.by.get(id) ?? null, phone: looksLikePhone(title) });
  const once = (list: ChooserVideo[]) => list.filter((v, i) => !gone.has(v.id) && list.findIndex((x) => x.id === v.id) === i);
  const groups: ChooserGroup[] = ((styles.data ?? []) as Db[]).map((s) => {
    const mainId = youtubeId(s.example_url ?? "");
    const kept = s.example_url && (!mainId || (choices.by.get(mainId) === "keep" && !gone.has(mainId)));
    return {
      styleId: s.id,
      key: s.key,
      title: s.title,
      main: kept ? s.example_title ?? s.title : null,
      videos: once([...(mainId ? [make(mainId, s.example_title ?? s.title, s.example_channel, true)] : []), ...((refs.data ?? []) as Db[]).filter((r) => r.style_id === s.id).map((r) => make(r.youtube_id, r.title, r.channel))]),
    };
  });
  const watch = once(((levels.data ?? []) as Db[]).flatMap((l) => (l.watch ?? []) as Db[]).filter((w) => w.youtube_id).map((w) => make(w.youtube_id, w.title, w.channel ?? null)));
  if (watch.length) groups.push({ styleId: null, key: "journey", title: "Your Journey", main: null, videos: watch });
  return { available: choices.available, groups, toChoose: new Set(groups.flatMap((g) => g.videos.filter((v) => !v.choice).map((v) => v.id))).size };
}
