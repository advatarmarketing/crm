import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SectionTabs } from "@/components/SectionTabs";
import { Huddle } from "@/components/training/Huddle";
import { LearnScript } from "@/components/training/LearnScript";
import { PracticePick } from "@/components/training/PracticePick";
import { Scoreboard } from "@/components/training/Scoreboard";
import { TrainingDays } from "@/components/training/TrainingDays";
import { Worries } from "@/components/training/Worries";
import { hasTraining, loadBoard, loadHuddle, loadScored, loadTraining } from "@/lib/training/load";

export const dynamic = "force-dynamic";

/** Sales training (0091), inside Your Journey: lessons, practice and scores in one place. */
export default async function SalesTrainingPage({ searchParams }: { searchParams: { tab?: string; part?: string; kind?: string; test?: string; days?: string } }) {
  // The generated types don't know 0091 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me?.role ?? "") as string;
  if (!(await hasTraining(supabase, user.id, role))) redirect(role === "client" ? "/login" : "/app/journey");
  const isCeo = role === "ceo";
  const t = await loadTraining(supabase, user.id, isCeo);
  if (!t.available || !t.days.length)
    return (
      <main className="page page-md">
        <h1 className="page-title page-title-accent">Sales training</h1>
        <p className="access-note">{t.available ? "One more step: run the “training words” SQL in Supabase to fill this in." : "Run database update 0091 in Supabase first, then the “training words”."}</p>
      </main>
    );
  const days = [30, 90, 365].includes(Number(searchParams.days)) ? Number(searchParams.days) : 90;
  const [board, scored, huddle, team] = await Promise.all([
    loadBoard(supabase, days),
    loadScored(supabase),
    loadHuddle(supabase, t.script, Date.now()),
    isCeo ? supabase.from("profiles").select("id, full_name").in("role", ["operations_manager", "staff"]).order("full_name") : { data: [] },
  ]);
  const test = t.days.find((d) => d.id === searchParams.test && d.test && !t.done[d.id]) ?? null;
  const tabs = [
    { key: "days", label: "Your training", content: <TrainingDays {...t} isCeo={isCeo} /> },
    { key: "learn", label: "Learn the script", content: <LearnScript key={searchParams.part ?? ""} script={t.script} learned={t.learned} open={searchParams.part ?? null} /> },
    { key: "worries", label: "Worries", content: <Worries key={searchParams.kind ?? ""} script={t.script} kinds={(searchParams.kind ?? "").split(",").map((k) => k.trim().toLowerCase()).filter(Boolean)} /> },
    { key: "practice", label: test ? "Test" : "Practice", content: <PracticePick key={test?.id ?? ""} clients={t.clients} runs={t.runs} test={test} isCeo={isCeo} /> },
    {
      key: "scores",
      label: isCeo ? "Scoreboard" : "Your scores",
      badge: isCeo ? scored.filter((s) => !s.checked).length : 0,
      content: <Scoreboard rows={board} days={days} totalDays={t.days.length} steps={t.steps} isCeo={isCeo} team={((team.data ?? []) as { id: string; full_name: string | null }[]).map((p) => ({ id: p.id, name: p.full_name?.trim() || "Name not set" }))} scored={scored} />,
    },
    { key: "huddle", label: "Huddle", content: <Huddle d={huddle} script={t.script} /> },
  ];
  // The CEO and managers come here for the scores; everyone else for their next lesson.
  return (
    <main className="page">
      <p style={{ margin: "0 0 12px" }}>
        <Link href="/app/journey">← Your Journey</Link>
      </p>
      <h1 className="page-title page-title-accent">Sales training</h1>
      <SectionTabs key={`${searchParams.tab ?? ""}${searchParams.part ?? ""}${searchParams.kind ?? ""}${searchParams.test ?? ""}`} start={searchParams.tab ?? (isCeo ? "scores" : "days")} tabs={tabs} />
    </main>
  );
}
