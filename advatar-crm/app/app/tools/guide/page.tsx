import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GuideSetup, type SetupData } from "@/components/guide/GuideSetup";
import { RECORDING_COLUMNS, REF_COLUMNS, type Recording, type StyleRef } from "@/lib/guide/types";
import { youtubeId } from "@/lib/performance/youtube";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Guide set-up (0094): the CEO and operations managers only. */
export default async function GuideSetupPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!["ceo", "operations_manager"].includes(me?.role ?? "")) redirect("/app/tools");
  const [styles, review, recordings, priv, dead, refs, levels] = await Promise.all([
    supabase.from("styles").select("id, key, title, example_url, example_title").order("position"),
    supabase.from("style_refs").select(REF_COLUMNS).eq("status", "review").order("found_at").limit(200),
    supabase.from("recordings").select(RECORDING_COLUMNS).order("position").order("created_at"),
    supabase.from("guide_private").select("*").maybeSingle(),
    supabase.from("guide_dead").select("youtube_id, why").order("found_at", { ascending: false }),
    supabase.from("style_refs").select("youtube_id, title, style_id"),
    supabase.from("journey_levels").select("*"),
  ]);
  const off = Boolean(styles.error || priv.error || !priv.data);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const name = (id: string): { title: string; where: string } => {
    const r = (refs.data ?? []).find((x: { youtube_id: string }) => x.youtube_id === id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (r) return { title: r.title, where: (styles.data ?? []).find((s: any) => s.id === r.style_id)?.title ?? "a style" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (styles.data ?? []).find((x: any) => youtubeId(x.example_url ?? "") === id);
    if (s) return { title: s.example_title ?? s.title, where: `${s.title}, the example` };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const l of levels.data ?? []) for (const w of (l.watch ?? []) as any[]) if (w.youtube_id === id) return { title: w.title, where: `Your Journey, ${l.title}` };
    return { title: id, where: "not used any more" };
  };
  const data: SetupData = {
    styles: styles.data ?? [],
    review: (review.data ?? []) as StyleRef[],
    recordings: (recordings.data ?? []) as Recording[],
    dead: ((dead.data ?? []) as { youtube_id: string; why: string }[]).map((d) => ({ ...d, ...name(d.youtube_id) })),
    priv: priv.data,
  };
  return (
    <main className="page page-md">
      <p style={{ margin: "0 0 12px" }}>
        <Link href="/app/tools?stage=styles">← Style guides</Link>
      </p>
      <h1 className="page-title page-title-accent">Guide set-up</h1>
      <p className="you-intro">Load the videographer guide, choose which videos your team sees, and add your own recordings.</p>
      {off ? <p className="access-note">Run database update 0094 in Supabase first.</p> : <GuideSetup data={data} />}
    </main>
  );
}
