import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StoryEditor } from "@/components/happy/StoryEditor";
import { caseWriterOn } from "@/lib/happy/case";
import { knownNumbers, loadStoryFacts } from "@/lib/happy/story";
import type { StoryRow } from "@/lib/happy/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The renewal story and the case study (0095). Their client lead writes it; the client reads it once it's shared. */
export default async function StoryPage({ params }: { params: { id: string; kind: string } }) {
  const kind = params.kind === "renewal" || params.kind === "case" ? params.kind : notFound();
  // The generated types don't know 0095 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: me }, facts, saved] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    loadStoryFacts(supabase, params.id),
    supabase.from("client_stories").select("kind, content, updated_at, shared_at, status, permit_name, permit_at, permit_words, published_at").eq("client_id", params.id).eq("kind", kind).maybeSingle(),
  ]);
  if (!facts || !["ceo", "operations_manager", "staff"].includes(me?.role)) notFound();
  const row = saved.data as StoryRow | null;
  return (
    <main className="page page-md hp">
      <Link href={`/app/clients/${params.id}?tab=steps`} className="back-link">
        ← {facts.name}
      </Link>
      <h1 className="page-title page-title-accent">{kind === "case" ? "Case study" : "Their story so far"}</h1>
      <p className="sl-lead">
        {kind === "case" ? "For our enquiry page. Real numbers only, and nobody sees it until they've said yes in writing." : "One page for the renewal chat, three weeks before their first 3 months end. The numbers are theirs, straight from the CRM."}
      </p>
      {saved.error ? (
        <p className="access-note">Run database update 0095 in Supabase first.</p>
      ) : (
        <StoryEditor
          key={row?.updated_at ?? "new"}
          clientId={params.id}
          kind={kind}
          row={row}
          fresh={facts.draft}
          facts={facts.facts}
          numbers={[...knownNumbers(facts.facts)]}
          said={facts.said}
          name={facts.name}
          canPublish={me.role === "ceo" || me.role === "operations_manager"}
          canDraft={caseWriterOn()}
        />
      )}
    </main>
  );
}
