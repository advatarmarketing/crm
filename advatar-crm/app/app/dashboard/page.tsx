import { early } from "@/lib/early";
import { ClientDeadlines } from "@/components/clientwork/ClientDeadlines";
import { loadClientMeters } from "@/lib/client-work";
import { internalClientIds } from "@/lib/internal-clients";
import { DueFromYou } from "@/components/videos/DueFromYou";
import Link from "next/link";
import { DailyPinned } from "@/components/daily/DailyPinned";
import { createClient } from "@/lib/supabase/server";
import { StatTile } from "@/components/StatTile";
import { DonutChart } from "@/components/DonutChart";
import { AttentionList, type AttentionItem } from "@/components/AttentionList";
import { RevenueChart, type PaidInvoice } from "@/components/RevenueChart";
import { SchedulePanel, type ScheduleEntry, type ClientChoice, type EventCategory } from "@/components/SchedulePanel";
import { TodoPanel, type TodoEntry } from "@/components/TodoPanel";
import { withTaskEverything, withTaskPriorities } from "@/lib/tasks";
import { PinnedTodos } from "@/components/PinnedTodos";
import { NeedsYou } from "@/components/happy/NeedsYou";
import { HoursServer } from "@/components/business/HoursServer";
import { MyStepsServer } from "@/components/system/MyStepsServer";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import { MonthCalendar } from "@/components/MonthCalendar";
import { BarChart } from "@/components/BarChart";
import { EmptyState } from "@/components/EmptyState";
import { formatMoney, daysSince, isPast, startOfToday } from "@/lib/format";

export const dynamic = "force-dynamic";

const QUIET_AFTER_DAYS = 21;

/**
 * The morning screen: what needs attention today, then how the
 * business is doing.
 *
 * There is not a single `role === ...` branch in here, deliberately.
 * Every query runs under the caller's own RLS, so staff get their
 * assigned clients' work and nothing else, and the money sections
 * simply have no rows to render for anyone who can't read `invoices`
 * or `client_finance`. The page shows whatever came back rather than
 * deciding who deserves what — which means it can't drift out of
 * agreement with the database about who sees what.
 */
export default async function DashboardPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const today = startOfToday();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);

  // Phase 19: the schedule and to-do widgets need a fortnight of
  // calendar entries, and the people to label them with. Both follow
  // this page's existing rule — no role branch, RLS decides what comes
  // back, and a section with no rows simply doesn't render.
  const weekEnd = new Date(today);
  weekEnd.setDate(weekEnd.getDate() + 14);

  // Phase 24: the month grid below the widgets needs more than a
  // fortnight, and the six-week grid can reach into the month either
  // side — so one query covers last month through next, and the list
  // widget filters that down rather than fetching twice.
  const calendarFrom = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const calendarTo = new Date(today.getFullYear(), today.getMonth() + 2, 1);

  const internalSoon = early(internalClientIds(supabase));
  const metersSoon = early(loadClientMeters(supabase).catch(() => []));
  const [
    { data: clients },
    { data: invoices },
    { data: tasks },
    { data: finance },
    { count: prospectCount },
    { data: events },
    { data: people },
    { data: categories },
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("id, name, stage, service, follow_up_date, last_contacted_at, estimated_value, likelihood"),
    supabase.from("invoices").select("id, client_id, amount, due_date, paid_at, status, number, clients(name)"),
    supabase
      .from("tasks")
      .select("id, client_id, text, due_date, done, assigned_to, clients(name)")
      .eq("done", false),
    supabase.from("client_finance").select("client_id, monthly_value, clients(service)"),
    supabase
      .from("fathom_calls")
      .select("id", { count: "exact", head: true })
      .eq("applied", true)
      .is("reviewed_at", null),
    supabase
      .from("schedule_events")
      .select("id, title, starts_at, ends_at, all_day, location, category_id, client_id, assigned_to")
      .gte("starts_at", calendarFrom.toISOString())
      .lt("starts_at", calendarTo.toISOString())
      .order("starts_at"),
    supabase.from("profiles").select("id, full_name"),
    supabase.from("event_categories").select("id, name, colour").order("position"),
  ]);

  // 0053: your own brands are not clients for these figures.
  const internal = await internalSoon;
  const allClients = (clients ?? []).filter((c) => !internal.has(c.id));

  type InvoiceRow = {
    id: string;
    client_id: string;
    amount: number | null;
    due_date: string | null;
    paid_at: string | null;
    status: string | null;
    number: string | null;
    clients: { name: string } | null;
  };
  const allInvoices = (invoices ?? []) as unknown as InvoiceRow[];

  type TaskRow = {
    id: string;
    client_id: string | null;
    text: string;
    due_date: string | null;
    done: boolean;
    assigned_to: string | null;
    clients: { name: string } | null;
  };
  const openTasks = (tasks ?? []) as unknown as TaskRow[];

  // Whose is whose. Needed by both Needs attention and the to-do
  // widget below, so it is built once, here, before either.
  const nameById = new Map(
    ((people ?? []) as unknown as { id: string; full_name: string | null }[]).map((p) => [
      p.id,
      p.full_name?.trim() || null,
    ])
  );

  // ---------------- needs attention ----------------

  const overdueFollowUps: AttentionItem[] = allClients
    .filter((c) => c.stage !== "active" && isPast(c.follow_up_date))
    .map((c) => ({
      id: `follow-${c.id}`,
      href: `/app/clients/${c.id}`,
      label: c.name,
      detail: `follow-up due ${new Date(c.follow_up_date!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
      severity: "bad" as const,
    }));

  const overdueInvoices: AttentionItem[] = allInvoices
    .filter((i) => i.status === "sent" && i.due_date && new Date(i.due_date) < today)
    .map((i) => ({
      id: `inv-${i.id}`,
      href: `/app/finance/${i.id}`,
      label: `${i.clients?.name ?? "Client"} — ${formatMoney(i.amount)}`,
      detail: `invoice overdue since ${new Date(i.due_date!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
      severity: "bad" as const,
    }));

  /**
   * Overdue and due-today tasks, split by whose they are.
   *
   * A task assigned to nobody counts as yours: it has no owner to file
   * it under, and an unowned overdue task is the one most likely to be
   * forgotten, so it belongs where you will see it.
   */
  const dueTaskRows = openTasks.filter((t) => t.due_date && new Date(t.due_date) <= today);

  const asAttention = (t: TaskRow, withPerson: boolean): AttentionItem => ({
    id: `task-${t.id}`,
    href: t.client_id ? `/app/clients/${t.client_id}` : "/app/todo",
    label: t.text,
    detail: [
      // Whose it is comes first on a staff item, because that is the
      // thing you are reading the list for.
      withPerson ? nameById.get(t.assigned_to ?? "") ?? "someone" : null,
      t.clients?.name ?? null,
      isPast(t.due_date) ? "overdue" : "due today",
    ]
      .filter(Boolean)
      .join(" · "),
    severity: isPast(t.due_date) ? ("bad" as const) : ("warn" as const),
  });

  const dueTasks: AttentionItem[] = dueTaskRows
    .filter((t) => !t.assigned_to || t.assigned_to === user?.id)
    .map((t) => asAttention(t, false));

  const staffDueTasks: AttentionItem[] = dueTaskRows
    .filter((t) => t.assigned_to && t.assigned_to !== user?.id)
    .map((t) => asAttention(t, true))
    // Grouped by person, so one person's overdue work reads together.
    .sort((a, b) => a.detail.localeCompare(b.detail));

  const staffAttentionNames = new Set(
    dueTaskRows
      .filter((t) => t.assigned_to && t.assigned_to !== user?.id)
      .map((t) => t.assigned_to)
  ).size;

  // Active clients nobody has spoken to in a while. Only counts
  // clients with a contact logged at all — a brand-new client nobody
  // has called yet isn't "going quiet", it just hasn't started.
  const quietClients: AttentionItem[] = allClients
    .filter((c) => {
      if (c.stage !== "active") return false;
      const since = daysSince(c.last_contacted_at);
      return since !== null && since >= QUIET_AFTER_DAYS;
    })
    .map((c) => ({
      id: `quiet-${c.id}`,
      href: `/app/clients/${c.id}`,
      label: c.name,
      detail: `no contact for ${daysSince(c.last_contacted_at)} days`,
      severity: "warn" as const,
    }));

  const attention = [...overdueInvoices, ...overdueFollowUps, ...dueTasks, ...quietClients];

  // ---------------- money ----------------

  const paidThisMonth = allInvoices
    .filter((i) => i.status === "paid" && i.paid_at && new Date(i.paid_at) >= monthStart)
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);

  const paidLastMonth = allInvoices
    .filter(
      (i) =>
        i.status === "paid" &&
        i.paid_at &&
        new Date(i.paid_at) >= lastMonthStart &&
        new Date(i.paid_at) < monthStart
    )
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);

  const outstanding = allInvoices
    .filter((i) => i.status === "sent")
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);

  // Everything ever paid — the chart picks its own window from this,
  // so switching range doesn't need another round trip.
  const paidInvoices: PaidInvoice[] = allInvoices
    .filter((i) => i.status === "paid" && i.paid_at && typeof i.amount === "number")
    .map((i) => ({ paidAt: i.paid_at as string, amount: i.amount as number }));

  const financeRows = (finance ?? []) as unknown as {
    client_id: string;
    monthly_value: number | null;
    clients: { service: string | null } | null;
  }[];
  const mrr = financeRows.reduce((sum, r) => sum + (r.monthly_value ?? 0), 0);

  // Only meaningful with something to compare against — a first month
  // would otherwise read as an infinite increase.
  const monthDelta =
    paidLastMonth > 0 ? Math.round(((paidThisMonth - paidLastMonth) / paidLastMonth) * 100) : null;

  // ---------------- pipeline ----------------

  const open = allClients.filter((c) => c.stage === "lead" || c.stage === "proposal");
  const weighted = open.reduce((sum, c) => sum + (c.estimated_value ?? 0) * ((c.likelihood ?? 50) / 100), 0);
  const activeCount = allClients.filter((c) => c.stage === "active").length;
  const conversionBase = activeCount + open.length;
  const conversion = conversionBase > 0 ? Math.round((activeCount / conversionBase) * 100) : null;

  const stageCounts = new Map<string, number>();
  for (const c of allClients) stageCounts.set(c.stage, (stageCounts.get(c.stage) ?? 0) + 1);
  const stageData = ["lead", "proposal", "active"].map((stage) => ({
    label: stage.charAt(0).toUpperCase() + stage.slice(1),
    value: stageCounts.get(stage) ?? 0,
  }));

  const revenueByService = new Map<string, number>();
  for (const r of financeRows) {
    const service = r.clients?.service ?? "Other";
    revenueByService.set(service, (revenueByService.get(service) ?? 0) + (r.monthly_value ?? 0));
  }
  const revenueData = Array.from(revenueByService.entries()).map(([label, value]) => ({ label, value }));

  // ---------------- upcoming work ----------------

  const upcoming = openTasks
    .filter((t) => t.due_date && new Date(t.due_date) > today)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))
    .slice(0, 8);

  const myTasks = user ? openTasks.filter((t) => t.assigned_to === user.id).length : 0;

  // Six months of paid invoices, oldest first — the shape behind the
  // "paid this month" figure. A single number can't say whether a good
  // month is a recovery or a peak.
  const paidTrend: number[] = Array.from({ length: 6 }, (_, i) => {
    const from = new Date(today.getFullYear(), today.getMonth() - (5 - i), 1);
    const to = new Date(today.getFullYear(), today.getMonth() - (4 - i), 1);
    return allInvoices
      .filter((inv) => inv.status === "paid" && inv.paid_at && new Date(inv.paid_at) >= from && new Date(inv.paid_at) < to)
      .reduce((sum, inv) => sum + (inv.amount ?? 0), 0);
  });

  const overdueCount = overdueInvoices.length;
  const overdueTotal = allInvoices
    .filter((i) => i.status === "sent" && i.due_date && new Date(i.due_date) < today)
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);

  // ---------------- schedule + to-do widgets ----------------

  const clientNameById = new Map(allClients.map((c) => [c.id, c.name]));

  const clientChoices: ClientChoice[] = allClients
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const eventCategories = (categories ?? []) as unknown as EventCategory[];

  const scheduleEntries: ScheduleEntry[] = ((events ?? []) as unknown as ScheduleEntry[]).map((e) => ({
    ...e,
    clientName: e.client_id ? clientNameById.get(e.client_id) ?? null : null,
    personName: e.assigned_to ? nameById.get(e.assigned_to) ?? null : null,
  }));

  // The list widget is "what's coming"; the grid below is "the shape
  // of the month". Same rows, two questions.
  const fortnightEntries = scheduleEntries.filter((e) => {
    const at = new Date(e.starts_at);
    return at >= today && at < weekEnd;
  });

  const baseTodos: TodoEntry[] = openTasks.map((t) => ({
      id: t.id,
      text: t.text,
      due_date: t.due_date,
      done: t.done,
      client_id: t.client_id,
      assigned_to: t.assigned_to,
      clientName: t.clients?.name ?? null,
      personName: t.assigned_to ? nameById.get(t.assigned_to) ?? null : null,
    }));
  const mine = baseTodos.filter((t) => !t.assigned_to || t.assigned_to === user?.id);
  const [{ tasks: allTodos, priorityAvailable }, { tasks: todoEntries, pinsAvailable, orderAvailable }] = await Promise.all([withTaskPriorities<TodoEntry>(supabase, baseTodos), withTaskEverything<TodoEntry>(supabase, mine)]);

  /**
   * Yours, and everybody else's, as two lists rather than one.
   *
   * A dashboard that merges them answers "what is outstanding
   * anywhere", which is a question you ask occasionally. The one you
   * ask every morning is "what am I doing today", and that was being
   * buried under other people's work.
   *
   * A task assigned to nobody counts as yours. It has no owner to file
   * it under, and an unowned task is the thing most likely to be
   * forgotten -- putting it in the collapsed half would hide the one
   * item that most needs picking up.
   */
  // (`mine` and `todoEntries` above, in your own order: 0086, the same as on the To-do page.)

  const staffTodos = allTodos
    .filter((t) => t.assigned_to && t.assigned_to !== user?.id)
    // Grouped by person, then by when it is due, so one person's work
    // reads together instead of being interleaved with everyone's.
    .sort((a, b) => {
      const byPerson = (a.personName ?? "").localeCompare(b.personName ?? "");
      if (byPerson !== 0) return byPerson;
      return (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    });

  const staffNames = new Set(staffTodos.map((t) => t.personName ?? "someone")).size;

  return (
    <main className="page">
      <header style={{ marginBottom: 40 }}>
        <h1 className="page-title page-title-accent">Dashboard</h1>
      </header>

      {/* 0095: a client who's unhappy comes before everything. */}
      <NeedsYou supabase={supabase} />

      {/* The video schedule's deadlines, worst first, before anything
          else on the page. RLS scopes it to this person's clients. */}
      <DueFromYou role="team" />

      {/* 0088: the System steps they own that are late or due. */}
      {user && <MyStepsServer supabase={supabase} me={{ id: user.id }} />}

      {/* 0097: how long finished work took, and asking the CEO. */}
      {user && <HoursServer supabase={supabase} />}

      {/* 0073: the daily tasks group pinned from To-do > Daily tasks. */}
      <DailyPinned supabase={supabase} />
      {/* 0074: to-dos pinned from the to-do list. */}
      <PinnedTodos supabase={supabase} />

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Needs attention</h2>
          <p className="section-sub">
            {attention.length === 0
              ? "Nothing outstanding"
              : `${attention.length} thing${attention.length === 1 ? "" : "s"} to deal with`}
          </p>
        </div>
        <AttentionList items={attention} />

        {/* Everybody else's overdue work, folded away. It is worth
            being able to check, but it is not what this screen is
            opened to find out. */}
        <CollapsibleSection
          title="Staff items"
          count={staffDueTasks.length}
          countLabel={`overdue${staffAttentionNames > 1 ? ` across ${staffAttentionNames} people` : ""}`}
          emptyLabel="nothing outstanding"
        >
          <AttentionList items={staffDueTasks} />
        </CollapsibleSection>
      </section>

      {/* Phase 19: the day/week at a glance, and the to-do list, above
          the reporting sections — this is what the morning screen is
          actually opened for. New entries default to the signed-in
          person, which is the one value every role's RLS will accept
          on a write. */}
      {/* 0053: how far ahead each client's videos are. */}
      <ClientDeadlines meters={await metersSoon} base="/app/clients" />

      <section className="section">
        <div className="dashboard-widgets">
          <div style={{ minWidth: 0 }}>
            <div className="section-head">
              <h2 className="section-title">Schedule</h2>
              <p className="section-sub">
                Next two weeks ·{" "}
                <Link href="/app/settings/event-categories" style={{ color: "var(--accent)" }}>
                  categories
                </Link>
              </p>
            </div>
            <SchedulePanel
              initialEvents={fortnightEntries}
              editable
              defaultAssignee={user?.id ?? null}
              clients={clientChoices}
              categories={eventCategories}
              showPerson
              emptyMessage="Nothing scheduled in the next two weeks."
            />
          </div>

          <div style={{ minWidth: 0 }}>
            <div className="section-head">
              <h2 className="section-title">Your to-do list</h2>
              <p className="section-sub">
                {todoEntries.length === 0
                  ? "All clear"
                  : `${todoEntries.length} open`}
              </p>
            </div>
            <TodoPanel
              initialTasks={todoEntries}
              pinsAvailable={pinsAvailable}
              editable
              defaultAssignee={user?.id ?? null}
              clients={clientChoices}
              showPerson
              priorityAvailable={priorityAvailable}
              reorderable={orderAvailable}
              emptyMessage="Nothing outstanding."
            />

            {/* Everybody else's, folded away. Read and tick only --
                the one place on this page that ADDS a task is the
                panel above, which puts it on your own list, so there
                is never a question of which form you are typing into. */}
            <CollapsibleSection
              title="Staff to-do list"
              count={staffTodos.length}
              countLabel={`not done${staffNames > 1 ? ` across ${staffNames} people` : ""}`}
              emptyLabel="nothing outstanding"
            >
              <TodoPanel
                initialTasks={staffTodos}
                editable={false}
                // Read and tick only, for the same reason the panel
                // above is the only one that ADDS: reword somebody's
                // task from the To-do tab, where you have picked
                // whose list you are in.
                canEdit={false}
                showPerson
                emptyMessage="Nothing outstanding for anyone else."
              />
            </CollapsibleSection>
          </div>
        </div>
      </section>

      {/* Phase 24: the month at a glance. The two widgets above answer
          "what's next"; this answers "how busy is the month", which is
          the question a list can't. Read-only here on purpose —
          booking happens on the Calendar tab, where you choose whose
          diary the entry lands on. */}
      <section className="section">
        <div className="section-head">
          <h2 className="section-title">The month</h2>
          <p className="section-sub">
            Everyone&rsquo;s bookings ·{" "}
            <Link href="/app/calendar" style={{ color: "var(--accent)" }}>
              open the calendar
            </Link>
          </p>
        </div>
        <MonthCalendar events={scheduleEntries} categories={eventCategories} showPerson />
      </section>

      {/* Money. Renders only because rows came back — a staff session
          gets none, so this whole section disappears for them without
          a role check here. */}
      {(allInvoices.length > 0 || financeRows.length > 0) && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Money</h2>
            <p className="section-sub">Cash in, and what is still owed</p>
          </div>

          <div className="stat-row">
            <Link href="/app/finance" style={tileLink}>
              <StatTile
                label="Paid this month"
                value={formatMoney(paidThisMonth)}
                delta={monthDelta}
                spark={paidTrend}
                tone="ok"
                hint="last 6 months"
              />
            </Link>
            <Link href="/app/finance" style={tileLink}>
              {/* Outstanding only turns red when something has actually
                  gone past its due date — money that is merely unpaid
                  and not yet due is normal, not a problem. */}
              <StatTile
                label="Outstanding"
                value={formatMoney(outstanding)}
                tone={overdueCount > 0 ? "danger" : "warn"}
                hint={
                  overdueCount > 0
                    ? `${formatMoney(overdueTotal)} overdue across ${overdueCount} invoice${overdueCount === 1 ? "" : "s"}`
                    : "none overdue"
                }
              />
            </Link>
            {financeRows.length > 0 && (
              <StatTile label="Monthly recurring" value={formatMoney(mrr)} tone="accent" hint="across active clients" />
            )}
          </div>

          <RevenueChart invoices={paidInvoices} />
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Pipeline</h2>
          <p className="section-sub">Where the next work is coming from</p>
        </div>
        <div className="stat-row">
          <Link href="/app/leads" style={tileLink}>
            <StatTile
              label="Weighted pipeline"
              value={formatMoney(weighted)}
              tone="accent"
              hint={`${open.length} open opportunit${open.length === 1 ? "y" : "ies"}`}
            />
          </Link>
          <Link href="/app/clients" style={tileLink}>
            <StatTile label="Active clients" value={String(activeCount)} tone="ok" />
          </Link>
          {conversion !== null && (
            <StatTile label="Won rate" value={`${conversion}%`} tone="info" hint="active vs still open" />
          )}
          {!!prospectCount && (
            <Link href="/app/prospects" style={tileLink}>
              {/* Prospects waiting on review are time-sensitive — a
                  call sat unreviewed for a week is a lost deal. */}
              <StatTile label="Prospects to review" value={String(prospectCount)} tone="warn" hint="waiting on you" />
            </Link>
          )}
        </div>

        {allClients.length > 0 && (
          <div className="card card-pad" style={{ marginTop: 4 }}>
            <DonutChart data={stageData} centerLabel={`${allClients.length} clients`} />
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Coming up</h2>
          <p className="section-sub">
            {myTasks > 0 ? `${myTasks} assigned to you` : "Next deadlines across every client"}
          </p>
        </div>

        {upcoming.length === 0 ? (
          <EmptyState
            title="Nothing scheduled"
            body="No tasks with a future due date. Add one from a client's page or the to-do list above."
            compact
          />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {upcoming.map((t) => (
              <li
                key={t.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "13px 15px",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface)",
                  boxShadow: "var(--shadow-sm)",
                }}
              >
                <span style={{ fontFamily: "var(--font-body)", fontSize: 13.5, color: "var(--text-1)", minWidth: 0 }}>
                  {t.text}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-3)", maxWidth: "50%", overflowWrap: "anywhere", textAlign: "right" }}>
                  {t.clients?.name ? `${t.clients.name} · ` : ""}
                  {new Date(t.due_date!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {revenueData.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Revenue by service</h2>
            <p className="section-sub">Monthly recurring, split by what you sold</p>
          </div>
          {/* Bars rather than a second donut: service names are words,
              and two donuts on one page stop being distinguishable. */}
          <div className="card card-pad">
            <BarChart
              data={revenueData.sort((a, b) => b.value - a.value)}
              formatValue={(v) => `${formatMoney(v)}/mo`}
            />
          </div>
        </section>
      )}
    </main>
  );
}

const eyebrow = {
  fontFamily: "var(--font-mono)",
  fontSize: 10.5,
  letterSpacing: "0.06em",
  textTransform: "uppercase" as const,
  color: "var(--text-3)",
  margin: "0 0 16px",
};

const tileLink = { textDecoration: "none", flex: "1 1 160px", minWidth: 160 };
