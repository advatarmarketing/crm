import { redirect } from "next/navigation";
import { AskCeo } from "@/components/business/AskCeo";
import { londonDay, type Decision } from "@/lib/business/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask the CEO" };

/** Ask the CEO (0097). Each person sees only what they've asked themselves. */
export default async function AskPage({ searchParams }: { searchParams: { client?: string } }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/ask");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role === "ceo") redirect("/app/business?tab=decide");
  if (!me || me.role === "client") redirect("/app");
  const [{ data, error }, { data: clients }] = await Promise.all([
    supabase.from("decisions").select("*").eq("asked_by", user.id).is("withdrawn_at", null).order("asked_at", { ascending: false }).limit(30),
    supabase.from("clients").select("id, name, internal_kind").order("name"),
  ]);
  const list = ((clients ?? []) as { id: string; name: string; internal_kind: string | null }[]).filter((c) => !c.internal_kind).map((c) => ({ id: c.id, name: c.name }));
  return (
    <main className="page page-md xs-page">
      <h1 className="page-title page-title-accent">Ask the CEO</h1>
      {error ? <p className="access-note">This isn&rsquo;t switched on yet.</p> : <AskCeo clients={list} client={list.some((c) => c.id === searchParams.client) ? searchParams.client! : null} mine={(data ?? []) as Decision[]} today={londonDay(Date.now())} />}
    </main>
  );
}
