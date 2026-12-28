import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VideoPackView } from "@/components/packs/VideoPackView";
import { loadVideoPack } from "@/lib/packs";

export const dynamic = "force-dynamic";

/** The editor pack (0093). Team only: middleware.ts keeps clients out, and RLS decides which clients. */
export default async function VideoPackPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role ?? "";
  if (!["ceo", "operations_manager", "staff", "videographer"].includes(role) || !/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const pack = await loadVideoPack(supabase, params.id, role);
  if (!pack) notFound();
  if (pack === "off")
    return (
      <main className="page page-md">
        <h1 className="page-title page-title-accent">Editor pack</h1>
        <p className="access-note">Run database update 0093 in Supabase first.</p>
      </main>
    );
  // 0094: the style guides and AI help, once they've been loaded.
  const [{ data: ai }, { data: styles }] = await Promise.all([supabase.from("guide_pages").select("key").eq("key", "ai").maybeSingle(), supabase.from("styles").select("id").eq("active", true).limit(1)]);
  const extra =
    ai || styles?.length ? (
      <p className="sl-row" style={{ marginTop: 14 }}>
        {Boolean(styles?.length) && (
          <Link className="btn" href="/app/tools?stage=styles">
            Style guides
          </Link>
        )}
        {ai && (
          <Link className="btn" href={`/app/tools/ai?video=${params.id}`}>
            AI help for this video
          </Link>
        )}
      </p>
    ) : null;
  return (
    <main className="page page-md">
      <VideoPackView key={JSON.stringify(pack.video) + pack.footage + pack.music} pack={pack} extra={extra} />
    </main>
  );
}
