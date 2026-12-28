import { ACTION } from "@/lib/happy/load";
import type { Action } from "@/lib/happy/types";
import { loadTeamDirectory, type TeamMember } from "@/lib/people";
import { maySend, MESSAGE_COLUMNS } from "@/lib/system-messages";
import type { MessageGroup, StepMessage, SystemMessage } from "@/lib/message-format";
import { isOpenStep, type Owner, type RunRow, type RunState, type StepRow, type SystemStage, type SystemStep } from "@/lib/system-format";

/**
 * The System (0088): the stages every client goes through and the steps
 * in each. The database does the work (which steps apply, when they're
 * due, what ticks itself, what stops a stage finishing); this only reads
 * it. Never throws. Before 0088 is run, `available` is false and pages
 * leave the System out; `loaded` is false until the starting words are in.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** Every stage. Before 0096 none of them belong to a service. */
async function loadStages(supabase: Db): Promise<{ data: SystemStage[] | null; error: Db }> {
  const cols = "id, name, goal, done_when, always, repeats";
  const all = await supabase.from("system_stages").select(`${cols}, service`).order("id");
  return all.error ? supabase.from("system_stages").select(cols).order("id") : all;
}

export interface SystemWords {
  available: boolean;
  loaded: boolean;
  stages: SystemStage[];
  steps: SystemStep[];
  hours: { day_start: string; day_end: string; days: number[] } | null;
}

export async function loadSystemWords(supabase: Db): Promise<SystemWords> {
  const [st, sp, se] = await Promise.all([
    loadStages(supabase),
    supabase.from("system_steps").select("*").eq("active", true).order("stage_id").order("position"),
    supabase.from("system_settings").select("day_start, day_end, days").maybeSingle(),
  ]);
  if (st.error) return { available: false, loaded: false, stages: [], steps: [], hours: null };
  const stages = (st.data ?? []) as SystemStage[];
  return { available: true, loaded: stages.length > 0, stages, steps: (sp.data ?? []) as SystemStep[], hours: se.data ?? null };
}

export interface ClientSystemRow {
  client_id: string;
  stage_id: number;
  signed_on: string | null;
  joined_at: string;
  how_came: string | null;
  referred_by: string | null;
  services: string[];
  lead_id: string | null;
  videographer_id: string | null;
  ended: "lost" | "left" | null;
  ended_reason: string | null;
  ended_at: string | null;
  /** 0095: the client who sent them. */
  referred_by_client?: string | null;
}

export interface ClientSystem {
  available: boolean;
  loaded: boolean;
  stages: SystemStage[];
  state: ClientSystemRow | null;
  runs: RunRow[];
  /** Who can be named as client lead or videographer: the client's team, plus the CEO. */
  people: { id: string; name: string; role: string }[];
  names: Record<string, string>;
  /** 0089: every message this person may send them. */
  messages: MessageGroup[];
  /** Clients who could have sent them, once 0095 is in. */
  referrers?: { id: string; name: string }[];
}

const STEP_COLUMNS =
  "id, run_id, client_id, stage_id, step_id, due_at, done_at, done_by, auto_why, skip_reason, system_steps!inner(position, text, how, owner, must, due, link)";

/** The messages this person may send, and which step each one shows on (0089). Empty before 0089 is run. */
async function loadMessages(supabase: Db, role: string): Promise<SystemMessage[]> {
  const { data } = await supabase.from("system_messages").select("id, title, steps, stage_id, position, who").eq("active", true).order("stage_id").order("position");
  return ((data ?? []) as SystemMessage[]).filter((m) => maySend(m.who, role));
}

/** Puts each step's messages on it, marking the ones that already went out for that step. */
function withMessages<T extends StepRow>(steps: T[], stepIds: Map<string, string>, messages: SystemMessage[], sent: Set<string>): T[] {
  const by = new Map<string, SystemMessage[]>();
  for (const m of messages) for (const s of m.steps) by.set(s, [...(by.get(s) ?? []), m]);
  return steps.map((s) => {
    const list = by.get(stepIds.get(s.id) ?? "");
    return list ? { ...s, messages: list.map((m): StepMessage => ({ id: m.id, title: m.title, sent: sent.has(`${s.id}:${m.id}`) })) } : s;
  });
}

const sentKeys = (rows: Db[] | null | undefined) => new Set((rows ?? []).filter((r) => r.step_id).map((r) => `${r.step_id}:${r.message_id}`));

/** The whole library, for the Messages tab. The CEO also gets the ones taken out. */
export async function loadMessageLibrary(supabase: Db, role: string): Promise<{ available: boolean; messages: SystemMessage[]; rules: string | null; reviewLink: string | null }> {
  const [m, s] = await Promise.all([
    supabase.from("system_messages").select(MESSAGE_COLUMNS).order("stage_id").order("position"),
    supabase.from("system_settings").select("message_rules, review_link").maybeSingle(),
  ]);
  if (m.error) return { available: false, messages: [], rules: null, reviewLink: null };
  const messages = ((m.data ?? []) as SystemMessage[]).filter((x) => role === "ceo" || (x.active && maySend(x.who, role)));
  return { available: true, messages, rules: s.data?.message_rules ?? null, reviewLink: s.data?.review_link ?? null };
}

function toStep(r: Db): StepRow {
  const s = r.system_steps ?? {};
  return {
    id: r.id,
    runId: r.run_id,
    stageId: r.stage_id,
    clientId: r.client_id,
    position: s.position ?? 0,
    text: s.text ?? "",
    how: s.how ?? null,
    owner: (s.owner ?? "lead") as Owner,
    must: Boolean(s.must),
    due: s.due ?? null,
    link: s.link ?? null,
    dueAt: r.due_at,
    doneAt: r.done_at,
    doneBy: r.done_by,
    why: r.auto_why,
    skipReason: r.skip_reason,
  };
}

/** Steps given to one particular person (0098). Before that update, nobody has any. */
async function loadGiven(supabase: Db, clientId?: string): Promise<Map<string, { given: string; givenMe: boolean }>> {
  const q = supabase.from("client_steps").select("id, given_to").not("given_to", "is", null).is("done_at", null).limit(1000);
  const { data } = await (clientId ? q.eq("client_id", clientId) : q);
  if (!data?.length) return new Map();
  const me = (await supabase.auth.getUser()).data.user?.id;
  return new Map((data as { id: string; given_to: string }[]).map((r) => [r.id, { given: r.given_to, givenMe: r.given_to === me }]));
}

/** PostgREST stops at 1,000 rows, so read in pages. */
async function allRows(query: (from: number, to: number) => PromiseLike<{ data: Db[] | null; error: Db }>): Promise<Db[]> {
  const out: Db[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await query(page * 1000, page * 1000 + 999);
    if (error) return out;
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

const nameOf = (p: TeamMember) => p.full_name?.trim() || "Someone";

export async function loadClientSystem(supabase: Db, clientId: string, role: string): Promise<ClientSystem> {
  const none: ClientSystem = { available: false, loaded: false, stages: [], state: null, runs: [], people: [], names: {}, messages: [] };
  try {
    // Brings the steps up to date first. A read-only preview can't, and shows what's there.
    await supabase.rpc("system_refresh", { p_client: clientId });
    const [words, state, runs, steps, team, staff, messages, sent, clients, given] = await Promise.all([
      loadStages(supabase),
      supabase.from("client_systems").select("*").eq("client_id", clientId).maybeSingle(),
      supabase.from("client_stage_runs").select("*").eq("client_id", clientId).order("stage_id").order("starts_at"),
      allRows((a, b) => supabase.from("client_steps").select(STEP_COLUMNS).eq("client_id", clientId).order("id").range(a, b)),
      loadTeamDirectory(supabase).catch(() => [] as TeamMember[]),
      supabase.from("client_staff").select("staff_id").eq("client_id", clientId),
      loadMessages(supabase, role),
      supabase.from("client_messages").select("step_id, message_id").eq("client_id", clientId).order("sent_at", { ascending: false }).limit(1000),
      role === "videographer" ? { data: [] } : supabase.from("clients").select("id, name, internal_kind").eq("stage", "active").neq("id", clientId).order("name"),
      loadGiven(supabase, clientId),
    ]);
    if (words.error) return none;
    const byRun = new Map<string, StepRow[]>();
    const stepIds = new Map(steps.map((r) => [r.id as string, r.step_id as string]));
    for (const s of withMessages(steps.map((r) => ({ ...toStep(r), ...given.get(r.id) })), stepIds, messages, sentKeys(sent.data))) byRun.set(s.runId, [...(byRun.get(s.runId) ?? []), s]);
    const onClient = new Set(((staff.data ?? []) as { staff_id: string }[]).map((s) => s.staff_id));
    return {
      available: true,
      loaded: (words.data ?? []).length > 0,
      // A service's own stage only shows for clients who have it (0096).
      stages: (words.data ?? []).filter((s) => !s.service?.length || ((runs.data ?? []) as Db[]).some((r) => r.stage_id === s.id)),
      state: (state.data as ClientSystemRow | null) ?? null,
      runs: ((runs.data ?? []) as Db[]).map((r) => ({
        id: r.id,
        stageId: r.stage_id,
        label: r.label,
        state: r.state as RunState,
        note: r.note,
        startsAt: r.starts_at,
        finishedAt: r.finished_at,
        periodStart: r.period_start,
        steps: (byRun.get(r.id) ?? []).sort((a, b) => a.position - b.position),
      })),
      people: team.filter((p) => p.role === "ceo" || onClient.has(p.id)).map((p) => ({ id: p.id, name: nameOf(p), role: p.role })),
      names: Object.fromEntries(team.map((p) => [p.id, nameOf(p)])),
      messages: [...((words.data ?? []) as SystemStage[]).map((s) => ({ id: s.id as number | null, label: `${s.id}. ${s.name}` })), { id: null, label: "Any time" }]
        .map((g) => ({ label: g.label, items: messages.filter((m) => m.stage_id === g.id).map((m) => ({ id: m.id, title: m.title })) }))
        .filter((g) => g.items.length),
      ...(state.data && "referred_by_client" in state.data ? { referrers: ((clients.data ?? []) as Db[]).filter((c) => !c.internal_kind).map((c) => ({ id: c.id, name: c.name?.trim() || "Untitled client" })) } : {}),
    };
  } catch {
    return none;
  }
}

export interface OpenStep extends StepRow {
  clientName: string;
  runLabel: string | null;
  stageName: string;
  person: string | null;
}

interface OpenWork {
  available: boolean;
  steps: OpenStep[];
  systems: ClientSystemRow[];
  clients: { id: string; name: string; stage: string | null }[];
  stages: SystemStage[];
  names: Map<string, string>;
  openRuns: { id: string; client_id: string; stage_id: number; starts_at: string }[];
}

/** Every open step on every client this person can see. RLS decides which. */
async function loadOpenWork(supabase: Db): Promise<OpenWork> {
  const none: OpenWork = { available: false, steps: [], systems: [], clients: [], stages: [], names: new Map(), openRuns: [] };
  const words = await loadStages(supabase);
  if (words.error || !(words.data ?? []).length) return none;
  await supabase.rpc("system_refresh_all");
  const [systems, runs, steps, clients, team, given] = await Promise.all([
    supabase.from("client_systems").select("*"),
    supabase.from("client_stage_runs").select("id, client_id, stage_id, label, starts_at").eq("state", "open"),
    allRows((a, b) =>
      supabase
        .from("client_steps")
        .select(`${STEP_COLUMNS}, client_stage_runs!inner(state)`)
        .eq("client_stage_runs.state", "open")
        .is("done_at", null)
        .is("skipped_at", null)
        .order("id")
        .range(a, b)
    ),
    supabase.from("clients").select("id, name, stage, internal_kind"),
    loadTeamDirectory(supabase).catch(() => [] as TeamMember[]),
    loadGiven(supabase),
  ]);
  const clientRows = ((clients.data ?? []) as Db[]).filter((c) => !c.internal_kind).map((c) => ({ id: c.id, name: c.name?.trim() || "Untitled client", stage: c.stage }));
  const clientName = new Map(clientRows.map((c) => [c.id, c.name]));
  const stageName = new Map((words.data as SystemStage[]).map((s) => [s.id, s.name]));
  const byClient = new Map(((systems.data ?? []) as ClientSystemRow[]).map((s) => [s.client_id, s]));
  const label = new Map(((runs.data ?? []) as Db[]).map((r) => [r.id, r.label as string | null]));
  const open = steps
    .map(toStep)
    .filter((s) => isOpenStep(s) && clientName.has(s.clientId))
    .map((s) => {
      const sys = byClient.get(s.clientId);
      return {
        ...s,
        ...given.get(s.id),
        clientName: clientName.get(s.clientId)!,
        runLabel: label.get(s.runId) ?? null,
        stageName: stageName.get(s.stageId) ?? "",
        person: given.get(s.id)?.given ?? (s.owner === "lead" ? sys?.lead_id ?? null : s.owner === "videographer" ? sys?.videographer_id ?? null : null),
      };
    });
  return {
    available: true,
    steps: open,
    systems: [...byClient.values()],
    clients: clientRows,
    stages: words.data ?? [],
    names: new Map(team.map((p) => [p.id, nameOf(p)])),
    openRuns: runs.data ?? [],
  };
}

const byDue = (a: { dueAt: string | null; must: boolean }, b: { dueAt: string | null; must: boolean }) =>
  (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999") || Number(b.must) - Number(a.must);

export interface MyAction {
  action: Action;
  clientName: string;
  /** What kind of thing it is, in a word or two. */
  sub: string;
  messageId?: string;
}

/** What they've agreed to do for a client, and the next step of any rescue plan (0095). Empty before that update. */
export async function loadMyActions(supabase: Db, me: { id: string; role: string }, days = 2, now = Date.now()): Promise<MyAction[]> {
  const { data, error } = await supabase.from("client_actions").select(`${ACTION}, clients(name, stage)`).is("done_at", null).order("due_at").limit(500);
  if (error || !data?.length) return [];
  const rows = data as (Action & { clients: { name: string | null } | null })[];
  const [{ data: sys }, { data: msgs }] = await Promise.all([
    supabase.from("client_systems").select("client_id, lead_id, videographer_id, ended").in("client_id", [...new Set(rows.map((r) => r.client_id))]),
    supabase.from("system_messages").select("id, key").eq("active", true).not("key", "is", null),
  ]);
  const of = new Map(((sys ?? []) as { client_id: string; lead_id: string | null; videographer_id: string | null; ended: string | null }[]).map((s) => [s.client_id, s]));
  const message = new Map(((msgs ?? []) as { id: string; key: string }[]).map((m) => [m.key, m.id]));
  const until = now + days * 86400000;
  return rows
    .filter((a) => {
      const s = of.get(a.client_id);
      if (s?.ended) return false;
      const mine = a.owner === "ceo" ? me.role === "ceo" : a.owner === "videographer" ? s?.videographer_id === me.id : s?.lead_id === me.id || (me.role === "ceo" && !s?.lead_id);
      // One step of a rescue at a time: the next one.
      const next = a.kind !== "rescue" || !rows.some((b) => b.rescue_id === a.rescue_id && b.kind === "rescue" && b.position < a.position);
      return mine && next && (!a.due_at || Date.parse(a.due_at) <= until);
    })
    .map(({ clients: c, ...action }) => ({
      action,
      clientName: c?.name?.trim() || "Untitled client",
      sub: { agreed: "Agreed with them", rescue: "Put it right", win: "Good news", referral: "A referral", ceo: "Needs your call" }[action.kind],
      messageId: action.message_key && action.kind !== "rescue" && me.role !== "videographer" ? message.get(action.message_key) : undefined,
    }));
}

/**
 * The steps this person owns that are late or due in the next `days`.
 * The CEO also gets steps on leads nobody has been named for yet, so a
 * new lead can't sit there unseen.
 */
export async function loadMySteps(supabase: Db, me: { id: string; role: string }, days = 2, now = Date.now()): Promise<{ available: boolean; steps: OpenStep[] }> {
  try {
    const work = await loadOpenWork(supabase);
    const until = now + days * 86400000;
    const mine = work.steps.filter(
      (s) =>
        s.dueAt &&
        new Date(s.dueAt).getTime() <= until &&
        (s.given ? s.given === me.id : s.owner === "ceo" ? me.role === "ceo" : s.person === me.id || (me.role === "ceo" && !s.person && s.stageId <= 4))
    );
    if (!mine.length) return { available: work.available, steps: [] };
    // The message each step needs is ready on it. Asked for in small groups, so the address never gets too long.
    const ids = mine.map((s) => s.id);
    const groups = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
    const [messages, ...found] = await Promise.all([
      loadMessages(supabase, me.role),
      ...groups.map((g) => supabase.from("client_messages").select("step_id, message_id").in("step_id", g)),
      ...groups.map((g) => supabase.from("client_steps").select("id, step_id").in("id", g)),
    ]);
    const rows = (found as Db[]).flatMap((r) => r.data ?? []);
    const stepIds = new Map(rows.filter((r) => r.id).map((r) => [r.id as string, r.step_id as string]));
    return { available: work.available, steps: withMessages(mine.sort(byDue), stepIds, messages as SystemMessage[], sentKeys(rows.filter((r) => r.message_id))) };
  } catch {
    return { available: false, steps: [] };
  }
}

export interface OverviewRow {
  clientId: string;
  name: string;
  stageId: number;
  stageName: string;
  live: boolean;
  ended: ClientSystemRow["ended"];
  endedReason: string | null;
  late: number;
  /** Nothing has moved in this stage for a week. */
  stuckDays: number | null;
  next: { text: string; dueAt: string | null; who: string } | null;
  needsPerson: string[];
  lead: string | null;
  videographer: string | null;
}

export interface Overview {
  available: boolean;
  rows: OverviewRow[];
  /** Clients who were here before the System and haven't been given a stage. */
  waiting: { id: string; name: string; stage: string | null }[];
}

export async function loadOverview(supabase: Db, now = Date.now()): Promise<Overview> {
  try {
    const work = await loadOpenWork(supabase);
    if (!work.available) return { available: false, rows: [], waiting: [] };
    const { data: recent } = await supabase
      .from("client_steps")
      .select("client_id, done_at")
      .gte("done_at", new Date(now - 7 * 86400000).toISOString())
      .limit(1000);
    const moved = new Set(((recent ?? []) as { client_id: string }[]).map((r) => r.client_id));
    const byClient = new Map(work.systems.map((s) => [s.client_id, s]));
    const stageName = new Map(work.stages.map((s) => [s.id, s.name]));
    const rows = work.clients
      .filter((c) => byClient.has(c.id))
      .map((c): OverviewRow => {
        const sys = byClient.get(c.id)!;
        const steps = work.steps.filter((s) => s.clientId === c.id).sort(byDue);
        const next = steps[0] ?? null;
        const live = sys.stage_id >= 7;
        const run = work.openRuns.find((r) => r.client_id === c.id && r.stage_id === sys.stage_id);
        const since = run ? Math.floor((now - new Date(run.starts_at).getTime()) / 86400000) : 0;
        const needsPerson = sys.ended ? [] : [!sys.lead_id && "Client lead", !sys.videographer_id && sys.stage_id >= 5 && "Videographer"].filter((x): x is string => Boolean(x));
        const at = live && next ? next.stageId : sys.stage_id;
        return {
          clientId: c.id,
          name: c.name,
          stageId: at,
          stageName: stageName.get(at) ?? "",
          live,
          ended: sys.ended,
          endedReason: sys.ended_reason,
          late: steps.filter((s) => s.dueAt && new Date(s.dueAt).getTime() < now).length,
          stuckDays: !live && !sys.ended && since >= 7 && !moved.has(c.id) ? since : null,
          next: next ? { text: next.text, dueAt: next.dueAt, who: next.owner === "ceo" && !next.given ? "CEO" : next.person ? work.names.get(next.person) ?? "Someone" : "Nobody named yet" } : null,
          needsPerson,
          lead: sys.lead_id ? work.names.get(sys.lead_id) ?? null : null,
          videographer: sys.videographer_id ? work.names.get(sys.videographer_id) ?? null : null,
        };
      })
      .sort((a, b) => Number(Boolean(a.ended)) - Number(Boolean(b.ended)) || b.late - a.late || (b.stuckDays ?? 0) - (a.stuckDays ?? 0) || a.stageId - b.stageId || a.name.localeCompare(b.name));
    return { available: true, rows, waiting: work.clients.filter((c) => !byClient.has(c.id)).sort((a, b) => a.name.localeCompare(b.name)) };
  } catch {
    return { available: false, rows: [], waiting: [] };
  }
}
