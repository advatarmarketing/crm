import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LeadScreen } from "@/components/extra/LeadScreen";
import type { CallCard } from "@/lib/extra/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** One lead to call (0096). The database hands it over only to people who call for that client, or run it. */
export default async function CallPage({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/calls/${params.id}`);
  const [{ data }, { data: me }, { data: points }] = await Promise.all([
    supabase.rpc("call_card", { p_lead: params.id }),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("training_items").select("title").eq("kind", "point").eq("active", true).order("position").limit(10),
  ]);
  const card = data as CallCard | null;
  if (!card) notFound();
  const now = Date.now();
  return (
    <main className="page page-md xs-page">
      <Link href={`/app/calls?client=${card.client.id}`} className="back-link">
        ← Calls to make
      </Link>
      <LeadScreen card={{ ...card, offer: card.offer ? { ...card.offer, questions: card.offer.questions ?? [] } : null }} me={me?.full_name ?? null} now={now} today={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now)} points={((points ?? []) as { title: string }[]).map((p) => p.title)} />
    </main>
  );
}
