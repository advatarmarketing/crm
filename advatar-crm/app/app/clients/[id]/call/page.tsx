import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CallMode } from "@/components/sales/CallMode";
import { firstName } from "@/lib/names";
import { CALL_COLUMNS, loadScript } from "@/lib/sales/load";
import { loadMeeting } from "@/lib/happy/load";
import { answersByField, type CallKind, type SalesCall } from "@/lib/sales/types";

export const dynamic = "force-dynamic";

/** Call mode (0090): the script one part at a time, with a box for each answer. */
export default async function CallPage({ params, searchParams }: { params: { id: string }; searchParams: { kind?: string } }) {
  // The generated types don't know 0090 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const kind: CallKind = searchParams.kind === "meeting" || searchParams.kind === "kickoff" || searchParams.kind === "monthly" ? searchParams.kind : "discovery";
  const [{ data: me }, { data: c }, script, calls, prop, sys] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("clients").select("id, name, contact_name, contact_phone").eq("id", params.id).maybeSingle(),
    loadScript(supabase),
    supabase.from("sales_calls").select(CALL_COLUMNS).eq("client_id", params.id).order("started_at", { ascending: false }).limit(10),
    supabase.from("proposals").select("id, status, content, proposal_deals!inner(client_id)").eq("proposal_deals.client_id", params.id).neq("status", "superseded").order("created_at", { ascending: false }).limit(1),
    kind === "kickoff" ? supabase.from("client_systems").select("videographer_id").eq("client_id", params.id).maybeSingle() : { data: null },
  ]);
  const { data: filmer } = sys.data?.videographer_id ? await supabase.from("team_directory").select("full_name").eq("id", sys.data.videographer_id).maybeSingle() : { data: null };
  if (!c || !["ceo", "operations_manager", "staff"].includes(me?.role)) notFound();
  if (!script.available || !script.rows.some((r) => r.call === kind))
    return (
      <main className="page page-md">
        <h1 className="page-title page-title-accent">Call mode</h1>
        <p className="access-note">{script.available ? `One more step: run the “${kind === "monthly" ? "happy clients" : kind === "kickoff" ? "welcome" : "sales"} words” SQL in Supabase to load the scripts.` : "Run database update 0090 in Supabase first, then the “sales words”."}</p>
      </main>
    );
  const past = (calls.data ?? []) as SalesCall[];
  const open = past.find((x) => x.call === kind && !x.finished_at && x.started_by === user.id && Date.now() - Date.parse(x.started_at) < 3 * 3600000) ?? null;
  const p = prop.data?.[0];
  // 0095: what the monthly meeting shows as you go.
  const [facts, ask] = kind === "monthly" ? await Promise.all([loadMeeting(supabase, c.id), supabase.from("system_messages").select("id").eq("key", "m37").eq("active", true).maybeSingle()]) : [null, null];
  const pkg = p?.content?.packages?.find((x: { id: string }) => x.id === p.content.defaultPackage)?.name;
  return (
    <CallMode
      clientId={c.id}
      kind={kind}
      script={script.rows}
      open={open}
      proposalId={p?.id ?? null}
      isCeo={me.role === "ceo"}
      facts={facts}
      asks={ask?.data?.id ? { m37: ask.data.id } : {}}
      known={{
        ...answersByField(past.filter((x) => x.id !== open?.id)),
        ...(c.contact_name?.trim() ? { first_name: firstName(c.contact_name) } : {}),
        ...(filmer?.full_name?.trim() ? { videographer: firstName(filmer.full_name) } : {}),
        business: c.name?.trim() || "your business",
        ...(pkg && p.content.recommend?.why ? { package: pkg, reason: p.content.recommend.why } : {}),
      }}
    />
  );
}
