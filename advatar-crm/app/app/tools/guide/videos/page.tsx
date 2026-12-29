import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VideoChooser } from "@/components/guide/VideoChooser";
import { loadChooser } from "@/lib/guide/chooser";

export const dynamic = "force-dynamic";

/** Which guide videos the team sees (0102): the CEO and operations managers only. */
export default async function ChooseVideosPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!["ceo", "operations_manager"].includes(me?.role ?? "")) redirect("/app/tools?stage=styles");
  const data = await loadChooser(supabase);
  return (
    <main className="page">
      <p style={{ margin: "0 0 12px" }}>
        <Link href="/app/tools?stage=styles">← Style guides</Link>
      </p>
      <h1 className="page-title page-title-accent">Choose the videos</h1>
      <p className="you-intro">Your team only sees the videos you keep. Everything else stays hidden from them.</p>
      {data.available ? <VideoChooser groups={data.groups} /> : <p className="access-note">Run database update 0102 in Supabase first. Until then, no YouTube videos show to anyone.</p>}
    </main>
  );
}
