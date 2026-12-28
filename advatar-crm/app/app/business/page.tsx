import { redirect } from "next/navigation";
import { SectionTabs, type SectionTab } from "@/components/SectionTabs";
import { Decisions } from "@/components/business/Decisions";
import { Hiring } from "@/components/business/Hiring";
import { MyWeek } from "@/components/business/MyWeek";
import { NextSize } from "@/components/business/NextSize";
import { NumbersCard, WinCost } from "@/components/business/NumbersCard";
import { OneThing } from "@/components/business/OneThing";
import { PlanCard } from "@/components/business/PlanCard";
import { WorthList } from "@/components/business/WorthList";
import { loadFacts, loadMine, loadWords } from "@/lib/business/load";
import { eightNumbers, monthsBack, oneThing, sizeNow, winCost, worthOf } from "@/lib/business/numbers";
import { mondayOf, plural, quarterOf } from "@/lib/business/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "The Business" };

/** The Business (0097): how we're doing, the one thing to fix and what's next. The CEO's page and nobody else's. */
export default async function BusinessPage({ searchParams }: { searchParams: { tab?: string } }) {
  // The generated types don't know 0097 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/business");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "ceo") redirect("/app");
  const words = await loadWords(supabase);
  if (!words?.length)
    return (
      <main className="page page-md xs-page">
        <h1 className="page-title page-title-accent">The Business</h1>
        <p className="access-note">{words ? "Nearly there: run the “business words” in Supabase to switch this on." : "Run database update 0097 in Supabase to switch this on, then the “business words”."}</p>
      </main>
    );
  const f = await loadFacts(supabase);
  const quarter = quarterOf(f.today);
  const week = mondayOf(f.today);
  const mine = await loadMine(supabase, user.id, f, quarter, week);
  const size = sizeNow(f, words);
  const months = monthsBack(f.today);
  const team = f.people.map((p) => ({ id: p.id, name: p.name }));
  const waiting = mine.decisions.filter((d) => !d.answer).length + mine.waiting.length;
  const tabs: SectionTab[] = [
    {
      key: "now",
      label: "Now",
      content: (
        <div className="xs">
          <PlanCard key={mine.plan ? "plan" : "none"} quarter={quarter} plan={mine.plan} check={mine.check} week={week} people={team} />
          <OneThing fix={oneThing(f, words)} words={words} />
        </div>
      ),
    },
    {
      key: "decide",
      label: "Decisions",
      badge: waiting || undefined,
      content: <Decisions list={mine.decisions} waiting={mine.waiting} names={f.names} clients={Object.fromEntries(f.clients.map((c) => [c.id, c.name]))} now={Date.now()} />,
    },
    {
      key: "numbers",
      label: "Numbers",
      content: (
        <div className="xs">
          <NumbersCard rows={eightNumbers(f, months)} months={months} unmarked={mine.unmarked} />
          <WinCost win={winCost(f)} />
        </div>
      ),
    },
    { key: "worth", label: "Worth it?", content: <WorthList rows={worthOf(f)} /> },
    { key: "week", label: "My week", content: <MyWeek me={user.id} week={week} today={f.today} ticks={mine.ticks} closed={mine.closed} open={waiting} time={mine.time} /> },
    {
      key: "size",
      label: "Next size",
      content: (
        <div className="xs">
          {size && <NextSize size={size} words={words} />}
          <Hiring hires={mine.hires} people={mine.applicants} words={words} />
        </div>
      ),
    },
  ];
  return (
    <main className="page page-md xs-page">
      <div>
        <h1 className="page-title page-title-accent">The Business</h1>
        <p className="cw-sub">
          {plural(f.clients.filter((c) => c.active).length, "client")}, {plural(f.people.length, "person", "people")}.{size ? ` You’re at “${size.now.title}”.` : ""} Only you can see this page.
        </p>
      </div>
      <SectionTabs tabs={tabs} start={searchParams.tab} />
    </main>
  );
}
