import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ProposalEditor } from "@/components/proposals/ProposalEditor";
import { ProposalSources } from "@/components/proposals/ProposalSources";
import type { Sources } from "@/lib/sales/types";
import { defaultContent, DEFAULT_MESSAGE, type ProposalContent } from "@/lib/proposals/content";
import { parseContent } from "@/lib/proposals/schema";

export const dynamic = "force-dynamic";

export default async function EditProposalPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data } = await supabase
    .from("proposals")
    .select("id, deal_id, version, content, message, accepted_at, status, proposal_deals(business_name)")
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();
  const p = data as unknown as { id: string; deal_id: string; version: number; content: unknown; message: string | null; accepted_at: string | null; status: string; proposal_deals: { business_name: string } | null };
  const parsed = parseContent(p.content);
  const content: ProposalContent = parsed.ok ? parsed.content : defaultContent();
  const { data: tpls } = await supabase.from("proposal_templates").select("id, name").order("name");
  // 0090: once the client can see it, only the CEO changes it in place. Missing before that update is run.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [src, me] = await Promise.all([db.from("proposal_sources").select("facts, ask, decide").eq("proposal_id", p.id).maybeSingle(), db.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle()]);
  const out = !src.error && p.status !== "draft" && me.data?.role !== "ceo";
  return (
    <main className="page page-lg">
      {src.data && p.status === "draft" && <ProposalSources sources={src.data as Sources} />}
      <ProposalEditor
        proposalId={p.id}
        dealId={p.deal_id}
        title={`${p.proposal_deals?.business_name ?? "Proposal"} · version ${p.version}`}
        initial={content}
        initialMessage={p.message ?? DEFAULT_MESSAGE}
        locked={Boolean(p.accepted_at) || p.status === "superseded" || out}
        lockedWhy={out && !p.accepted_at ? "The client can already see this version, so it can’t be changed. Make a new version from the deal page and the CEO will check it." : undefined}
        templates={(tpls ?? []) as { id: string; name: string }[]}
      />
    </main>
  );
}
