import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { CaseAnswer } from "@/components/happy/CaseAnswer";
import { StoryView } from "@/components/happy/StoryView";
import type { StoryContent } from "@/lib/happy/types";
import { createClient } from "@/lib/supabase/server";
import { VIEW_AS_HEADER } from "@/lib/view-as";

export const dynamic = "force-dynamic";

/** The client reads their own story, only once it's been shared with them (0095). A case study also needs their yes or no. */
export default async function PortalStoryPage({ params }: { params: { kind: string } }) {
  const kind = params.kind === "renewal" || params.kind === "case" ? params.kind : notFound();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/portal/story/${kind}`);
  const [{ data: story }, { data: me }] = await Promise.all([supabase.rpc("my_story", { p_kind: kind }), supabase.from("profiles").select("full_name, clients!profiles_client_id_fkey(name)").eq("id", user.id).maybeSingle()]);
  const s = story as { content: StoryContent; status: string; name: string | null; at: string | null; live: boolean } | null;
  if (!s) notFound();
  return (
    <main className="page page-md hp">
      <Link href="/app/portal" className="back-link">
        ← Overview
      </Link>
      <div className="card card-pad">
        <StoryView content={s.content} name={me?.clients?.name?.trim() || "Your story"} kind={kind} />
      </div>
      {kind === "case" && <CaseAnswer status={s.status} name={s.name ?? me?.full_name ?? ""} live={s.live} preview={headers().get(VIEW_AS_HEADER) !== null} />}
    </main>
  );
}
