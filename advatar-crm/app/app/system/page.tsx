import { early } from "@/lib/early";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SectionTabs } from "@/components/SectionTabs";
import { Handbook } from "@/components/system/Handbook";
import { OverviewBoard } from "@/components/system/OverviewBoard";
import { MessageLibrary } from "@/components/system/MessageLibrary";
import { SalesScript } from "@/components/system/SalesScript";
import { loadScript } from "@/lib/sales/load";
import { Checklists, type CheckRow } from "@/components/system/Checklists";
import { HappyBoard } from "@/components/happy/HappyBoard";
import { loadHappyAll } from "@/lib/happy/load";
import { loadTeamDirectory } from "@/lib/people";
import { loadMessageLibrary, loadOverview, loadSystemWords } from "@/lib/system";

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
  const wordsSoon = early(loadSystemWords(supabase));
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const role = (me as { role?: string } | null)?.role ?? "";
  // Everything the tabs show, asked for at the same time.
  const at = Date.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sdb = supabase as any;
  const film = role === "videographer";
  const teamSoon = early(film ? Promise.resolve([]) : loadTeamDirectory(supabase).catch(() => []));
  const soon = {
    script: early(film ? Promise.resolve({ available: false, rows: [] }) : loadScript(supabase, role === "ceo")),
    checks: early(Promise.all([sdb.from("system_checks").select("id, list, position, text, hint, active").order("position"), sdb.from("system_settings").select("*").maybeSingle()])),
    library: early(loadMessageLibrary(supabase, role)),
    happy: early(film ? Promise.resolve(null) : teamSoon.then((team) => loadHappyAll(supabase, new Map(team.map((p) => [p.id, p.full_name?.trim() || "Someone"])), at))),
    overview: early(film ? Promise.resolve(null) : loadOverview(supabase, at)),
  };
  const words = await wordsSoon;

  if (!words.available || !words.loaded)
    return (
      <main className="page">
        <h1 className="page-title page-title-accent">The System</h1>
        <p className="access-note">
          {words.available ? "One more step: run the “starting words” SQL in Supabase to fill in the stages." : "Run database update 0088 in Supabase first, then the “starting words”."}
        </p>
      </main>
    );

  const now = at;
  const manages = role === "ceo" || role === "operations_manager";
  const book = {
    key: "stages",
    label: "The stages",
    blurb: role === "ceo" ? "What we do for every client, in order. Change any words here and every open checklist updates." : "What we do for every client, in order. The CEO keeps this up to date.",
    content: <Handbook stages={words.stages} steps={words.steps} hours={words.hours} canEdit={role === "ceo"} />,
  };
  const script = await soon.script;
  const scripts = script.rows.length
    ? [{ key: "script", label: "Call scripts", blurb: role === "ceo" ? "What we say on each call. Change any words here." : "What we say on each call. Open a lead's Steps to run one.", content: <SalesScript rows={script.rows} canEdit={role === "ceo"} /> }]
    : [];
  // 0093: the ready-made checklists. The CEO also sees the tab empty, as a reminder of what's left to run.
  const [checkRes, setRes] = await soon.checks;
  const checkRows = (checkRes.data ?? []) as CheckRow[];
  const checklists =
    checkRes.error || (!checkRows.length && role !== "ceo")
      ? []
      : [
          {
            key: "checks",
            label: "Checklists",
            blurb: role === "ceo" ? "Kit, shoot days, the second look, posting and ads. Change any words here." : "Kit, shoot days, the second look, posting and ads.",
            content: checkRows.length ? <Checklists rows={checkRows} canEdit={role === "ceo"} inARow={setRes.data?.same_in_a_row ?? 3} /> : <p className="access-note">One more step: run the &ldquo;welcome words&rdquo; SQL in Supabase to fill this in.</p>,
          },
        ];
  const library = await soon.library;
  // The CEO also sees the tab when it's empty, as a reminder of what's left to run.
  const messages =
    library.messages.length || (library.available && role === "ceo")
      ? [
          {
            key: "messages",
            label: "Messages",
            blurb: role === "ceo" ? "What we say, and when. Change any words here. Old versions are kept." : "What we say, and when. Open a client's Steps to send one with their details filled in.",
            content: library.messages.length ? (
              <MessageLibrary messages={library.messages} stages={words.stages} steps={words.steps} rules={library.rules} reviewLink={library.reviewLink} canEdit={role === "ceo"} />
            ) : (
              <p className="access-note">One more step: run the &ldquo;message words&rdquo; SQL in Supabase to fill this in.</p>
            ),
          },
        ]
      : [];
  // 0095: how happy everyone is. Not there until that update is run.
  const everyone = await soon.happy;
  const overview = await soon.overview;
  const happy = everyone ? [{ key: "happy", label: "Happy clients", blurb: "How happy everyone is, worst first. Reviews, renewals and month-end reports too.", content: <HappyBoard data={everyone} role={role} /> }] : [];
  return (
    <main className="page">
      <h1 className="page-title page-title-accent">The System</h1>
      {role === "videographer" || !overview ? (
        <SectionTabs start={searchParams.tab ?? null} tabs={[book, ...messages, ...checklists]} />
      ) : (
        <SectionTabs
          start={searchParams.tab ?? null}
          tabs={[
            {
              key: "clients",
              label: manages ? "Every client" : "Your clients",
              blurb: "Worst first. Tap a client to see their steps.",
              content: <OverviewBoard data={overview} stages={words.stages} canManage={manages} now={now} />,
            },
            ...happy,
            book,
            ...messages,
            ...scripts,
            ...checklists,
          ]}
        />
      )}
    </main>
  );
}
