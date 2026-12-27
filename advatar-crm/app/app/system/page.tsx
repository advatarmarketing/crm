import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SectionTabs } from "@/components/SectionTabs";
import { Handbook } from "@/components/system/Handbook";
import { OverviewBoard } from "@/components/system/OverviewBoard";
import { loadOverview, loadSystemWords } from "@/lib/system";

export const dynamic = "force-dynamic";

/**
 * The System (0088): where every client is, and the stages themselves.
 * The CEO edits the stages; the team reads them as the handbook. RLS
 * limits the client list to the clients this person is on.
 */
export default async function SystemPage({ searchParams }: { searchParams: { tab?: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const role = (me as { role?: string } | null)?.role ?? "";
  const words = await loadSystemWords(supabase);

  if (!words.available || !words.loaded)
    return (
      <main className="page">
        <h1 className="page-title page-title-accent">The System</h1>
        <p className="access-note">
          {words.available ? "One more step: run the “starting words” SQL in Supabase to fill in the stages." : "Run database update 0088 in Supabase first, then the “starting words”."}
        </p>
      </main>
    );

  const now = Date.now();
  const manages = role === "ceo" || role === "operations_manager";
  const book = {
    key: "stages",
    label: "The stages",
    blurb: role === "ceo" ? "What we do for every client, in order. Change any words here and every open checklist updates." : "What we do for every client, in order. The CEO keeps this up to date.",
    content: <Handbook stages={words.stages} steps={words.steps} hours={words.hours} canEdit={role === "ceo"} />,
  };
  return (
    <main className="page">
      <h1 className="page-title page-title-accent">The System</h1>
      {role === "videographer" ? (
        <SectionTabs tabs={[book]} />
      ) : (
        <SectionTabs
          start={searchParams.tab ?? null}
          tabs={[
            {
              key: "clients",
              label: manages ? "Every client" : "Your clients",
              blurb: "Worst first. Tap a client to see their steps.",
              content: <OverviewBoard data={await loadOverview(supabase, now)} stages={words.stages} canManage={manages} now={now} />,
            },
            book,
          ]}
        />
      )}
    </main>
  );
}
