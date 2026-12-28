import { early } from "@/lib/early";
import { todayKey } from "@/lib/videos";
import { plain } from "@/lib/plain-error";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TodoPanel, type TodoEntry } from "@/components/TodoPanel";
import { withTaskEverything } from "@/lib/tasks";
import { PersonPicker, type Person } from "@/components/PersonPicker";
import { StatTile } from "@/components/StatTile";
import { NoteTodoList } from "@/components/notes/NoteTodoList";
import { loadNoteTodos, withNoteItemDetails } from "@/lib/notes";
import { displayName, firstName } from "@/lib/names";
import type { ProfileRole } from "@/lib/supabase/types";
import { SectionTabs } from "@/components/SectionTabs";
import { DailyData, DailyProvider, DailyTasks } from "@/components/daily/Daily";
import { loadDaily } from "@/lib/daily";
import { MyStepsServer } from "@/components/system/MyStepsServer";

export const dynamic = "force-dynamic";

const MANAGEMENT: ProfileRole[] = ["ceo", "operations_manager"];

/** "all" rather than an empty parameter: this page defaults to *you*,
 *  so "everyone" has to be a state you can navigate back to. */
const EVERYONE = "all";

/**
 * One To-Do tab for every role.
 *
 * A to-do is a `tasks` row — the same table the client pages and both
 * dashboards already read — so anything added here appears against
 * that client too, rather than in a second private list that nobody
 * else can see.
 *
 * CEO and operations managers can switch to somebody else's list and
 * add to it (prompt 9); everyone else gets their own. As everywhere in
 * this app the limit is enforced by `tasks`' RLS, not by this page.
 */
export default async function TodoPage({ searchParams }: { searchParams: { person?: string; tab?: string } }) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .single();

  const me = profile as { role?: ProfileRole; full_name?: string | null } | null;
  const role = me?.role;

  if (!role) redirect("/login");

  const isManagement = MANAGEMENT.includes(role);
  const selectedPerson = isManagement ? searchParams.person ?? user.id : user.id;
  const everyone = selectedPerson === EVERYONE;

  let taskQuery = supabase
    .from("tasks")
    .select("id, text, due_date, done, client_id, assigned_to")
    .order("due_date", { nullsFirst: false });

  if (!everyone) {
    taskQuery = taskQuery.eq("assigned_to", selectedPerson);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dailySoon = early(loadDaily(supabase as any).catch(() => ({ ready: false, groups: [], tasks: [], checks: [] })));
  const notesSoon = early(!everyone && selectedPerson === user.id ? loadNoteTodos(supabase, user.id) : Promise.resolve([]));
  const [{ data: tasks, error: tasksError }, { data: clients }, { data: people }] = await Promise.all([
    taskQuery,
    supabase.from("clients").select("id, name").order("name"),
    isManagement
      ? supabase.from("profiles").select("id, full_name, role").neq("role", "client").order("full_name")
      : Promise.resolve({ data: [] as unknown }),
  ]);

  const clientRows = (clients ?? []) as unknown as { id: string; name: string | null }[];
  const clientChoices = clientRows.map((c) => ({ id: c.id, name: c.name?.trim() || "Untitled client" }));
  const clientNameById = new Map(clientChoices.map((c) => [c.id, c.name]));

  const peopleRows = (people ?? []) as unknown as { id: string; full_name: string | null; role: string }[];
  const personList: Person[] = peopleRows.map((p) => ({
    id: p.id,
    name: displayName(p.full_name),
    role: p.role,
  }));
  const personNameById = new Map(personList.map((p) => [p.id, p.name]));

  // Asked for together: priorities, 0074's links and pins (whether you've
  // pinned it to your dashboard), and 0086's order this person dragged.
  const { tasks: entries, priorityAvailable, pinsAvailable, orderAvailable } = await withTaskEverything<TodoEntry>(
    supabase,
    ((tasks ?? []) as unknown as TodoEntry[]).map((t) => ({
      ...t,
      clientName: t.client_id ? clientNameById.get(t.client_id) ?? null : null,
      personName: t.assigned_to ? personNameById.get(t.assigned_to) ?? null : null,
    }))
  );

  const open = entries.filter((t) => !t.done);
  const today = startOfToday();
  const overdue = open.filter((t) => t.due_date && new Date(t.due_date) < today).length;
  const dueToday = open.filter((t) => t.due_date && sameDay(new Date(t.due_date), today)).length;

  const lookingAtSomeoneElse = !everyone && selectedPerson !== user.id;

  // The to-do lists from this person's own notes (0032). Only when they
  // are looking at their OWN list: notes are private, so a manager
  // viewing a colleague's list or everyone's does not see these — and
  // could not if they tried, because every note policy is owner-only.
  // Empty rather than an error when 0032 has not been run yet.
  const { items: noteTodos, detailsAvailable: noteDetails } = await withNoteItemDetails(
    supabase,
    await notesSoon
  );
  const whose = lookingAtSomeoneElse ? personNameById.get(selectedPerson) ?? "them" : null;

  // Clients and staff can only link through to a client page that
  // exists for them; a videographer's is /app/my-clients.
  const showClientLink = role !== "videographer" && role !== "client";

  // Daily tasks (0073): always the signed-in person's own, private.
  const daily = await dailySoon;
  const activeDaily = daily.groups.find((g) => g.active);
  const serverDay = todayKey();

  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">To-do</h1>
        {isManagement && personList.length > 0 && (
          <PersonPicker
            people={personList}
            selected={selectedPerson}
            label="Whose list"
            allLabel="Everyone"
            allValue={EVERYONE}
          />
        )}
      </div>

      <DailyProvider initial={daily} serverDay={serverDay}>
        <SectionTabs
          start={searchParams.tab ?? null}
          tabs={[
            {
              key: "todo",
              label: "To-do",
              content: (
                <>
              <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-2)", margin: "0 0 24px", maxWidth: "60ch" }}>
                {everyone
                  ? "Every open job across the team. Pick a name above to work on one person's list."
                  : whose
                    ? `${whose}'s list. Anything you add lands on their to-dos and they are told about it.`
                    : `Everything on your plate, ${firstName(me?.full_name ?? null)}. Ticking something here ticks it wherever else it appears.`}
              </p>

              {tasksError && (
                <p
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    color: "var(--danger-fg)",
                    background: "var(--danger-bg)",
                    border: "1px solid var(--danger-border)",
                    borderRadius: "var(--radius-sm)",
                    padding: "12px 14px",
                    margin: "0 0 20px",
                  }}
                >
                  The to-do list could not be loaded: {plain(tasksError)}
                </p>
              )}

              <div className="dashboard-widgets" style={{ marginBottom: 28 }}>
                <StatTile label="Open" value={String(open.length)} tone={open.length === 0 ? "ok" : "neutral"} />
                <StatTile
                  label="Overdue"
                  value={String(overdue)}
                  tone={overdue > 0 ? "danger" : "ok"}
                  hint={overdue > 0 ? "Past their due date" : "Nothing has slipped"}
                />
                <StatTile label="Due today" value={String(dueToday)} tone={dueToday > 0 ? "warn" : "neutral"} />
              </div>

              {/* 0088: the same list as on their dashboard. */}
              {!everyone && !lookingAtSomeoneElse && <MyStepsServer supabase={supabase} me={{ id: user.id, role }} />}

              <section className="section">
                <TodoPanel
                  initialTasks={entries}
                  // Adding with nobody picked would leave the task unassigned,
                  // which is how work quietly becomes nobody's.
                  editable={!everyone}
                  defaultAssignee={everyone ? null : selectedPerson}
                  clients={clientChoices}
                  showPerson={everyone}
                  showClientLink={showClientLink}
                  priorityAvailable={priorityAvailable}
                  pinsAvailable={pinsAvailable}
                  // One person's list only: "everyone" mixes lists, so there's no one order.
                  reorderable={orderAvailable && !everyone}
                  emptyMessage={
                    everyone ? "Nothing outstanding anywhere. " : whose ? `${whose} has nothing outstanding.` : "Nothing outstanding. Enjoy it."
                  }
                />

                {everyone && (
                  <p style={{ fontFamily: "var(--font-body)", fontSize: 12.5, color: "var(--text-3)", marginTop: 12 }}>
                    Pick a name above to add or tick things off.
                  </p>
                )}
              </section>

              {noteTodos.length > 0 && (
                <section className="section">
                  <div className="section-head">
                    <h2 className="section-title">From your notes</h2>
                  </div>
                  <p style={{ fontFamily: "var(--font-body)", fontSize: 12.5, color: "var(--text-3)", margin: "-4px 0 14px", maxWidth: "60ch" }}>
                    The to-do lists inside your notes. Private to you — ticking one here
                    ticks it in the note too.
                  </p>
                  <NoteTodoList initial={noteTodos} notesHref="/app/notes" detailsAvailable={noteDetails} clients={clientChoices} />
                </section>
              )}

                </>
              ),
            },
            {
              key: "daily",
              label: activeDaily ? `Daily tasks · ${daily.tasks.filter((t) => t.group_id === activeDaily.id && !t.removed_at).length}` : "Daily tasks",
              blurb: "Things you do every day. Private to you: nobody else can see these, the CEO included.",
              content: <DailyTasks />,
            },
            {
              key: "data",
              label: "Daily data",
              blurb: "What your daily tasks add up to, month by month. Private to you.",
              content: <DailyData />,
            },
          ]}
        />
      </DailyProvider>
    </main>
  );
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}
