import { videoLabel } from "@/lib/videos";

/** The variety check (0093): the same person, or the same shoot, in too many videos in a row. */
export interface VarietyVideo {
  id: string;
  title: string | null;
  pillar: string | null;
  publish_on: string | null;
  posted_at: string | null;
  people: string[];
  shoot_id: string | null;
}
export interface VarietyWarning {
  what: string;
  videos: string[];
  ids: string[];
}

export function varietyWarnings(videos: VarietyVideo[], max: number): VarietyWarning[] {
  const line = videos.filter((v) => v.publish_on).sort((a, b) => a.publish_on!.localeCompare(b.publish_on!));
  const out: VarietyWarning[] = [];
  const look = (tagsOf: (v: VarietyVideo) => string[], words: (tag: string, n: number) => string) => {
    const names = new Map<string, string>();
    for (const v of line) for (const t of tagsOf(v)) if (!names.has(t.toLowerCase())) names.set(t.toLowerCase(), t);
    for (const [key, name] of names) {
      let run: VarietyVideo[] = [];
      const close = () => {
        // Only worth saying while there's still one to change.
        if (run.length >= max && run.some((v) => !v.posted_at)) out.push({ what: words(name, run.length), videos: run.map((v) => videoLabel(v)), ids: run.map((v) => v.id) });
        run = [];
      };
      for (const v of line) {
        if (tagsOf(v).some((t) => t.toLowerCase() === key)) run.push(v);
        else close();
      }
      close();
    }
  };
  look((v) => v.people.map((p) => p.trim()).filter(Boolean), (name, n) => `${name} is in ${n} videos in a row`);
  look((v) => (v.shoot_id ? [v.shoot_id] : []), (_, n) => `${n} videos in a row are from the same shoot`);
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadVariety(supabase: any, clientId: string, today: string): Promise<VarietyWarning[]> {
  const day = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const [packs, vids, set] = await Promise.all([
    supabase.from("video_packs").select("video_id, people, shoot_id").eq("client_id", clientId),
    supabase.from("content_videos").select("id, title, pillar, publish_on, posted_at").eq("client_id", clientId).gte("publish_on", day(-21)).lte("publish_on", day(60)).order("publish_on").order("position"),
    supabase.from("system_settings").select("*").maybeSingle(),
  ]);
  if (packs.error || !packs.data?.length) return [];
  const by = new Map((packs.data as { video_id: string; people: string[]; shoot_id: string | null }[]).map((p) => [p.video_id, p]));
  return varietyWarnings(
    ((vids.data ?? []) as VarietyVideo[]).map((v) => ({ ...v, people: by.get(v.id)?.people ?? [], shoot_id: by.get(v.id)?.shoot_id ?? null })),
    set.data?.same_in_a_row ?? 3
  );
}
