import type { Offer, OwedRow, Recording, SalesNumbers, SalesRow, SalesUpdate, ScriptPart, Terms } from "./types";

/** Reading the sales service (0096). RLS decides who sees what: terms and what we're owed are the CEO's only. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const SCRIPT_COLUMNS = "id, key, kind, position, title, say, tip, minutes";

export interface SalesService {
  row: SalesRow | null;
  /** "Sales team" is switched on for them. */
  on: boolean;
  ended: boolean;
  /** Real leads in the last 30 days. Null when this person can't see their leads. */
  recent: number | null;
  terms: Terms | null;
  /** From the proposal they paid, to save typing it again. CEO only. */
  fromProposal: { share: number; note: string | null } | null;
  offer: Offer | null;
  script: ScriptPart[];
  startScript: boolean;
  people: { id: string; name: string; part: "main" | "cover" | "also" }[];
  /** Trained people who could call for them. */
  canCall: { id: string; name: string }[];
  recordings: Recording[];
  ready: { key: string; ok: boolean; words: string }[];
  draft: { from_at: string; to_at: string; numbers: SalesNumbers } | null;
  updates: SalesUpdate[];
  owed: OwedRow[] | null;
  practice: { id: string; name: string; at: string; score: number | null; mine: boolean }[];
  practised: number;
  scores: { name: string; avg: number; n: number }[];
}

/** Null before 0096, so the tab isn't there. */
export async function loadSalesService(supabase: Db, clientId: string, role: string, me: string, names: Record<string, string>): Promise<SalesService | null> {
  const first = await supabase.from("client_sales").select("*").eq("client_id", clientId).maybeSingle();
  if (first.error) return null;
  const ceo = role === "ceo";
  const manages = ceo || role === "operations_manager";
  const month = new Date(Date.now() - 30 * 86400000).toISOString();
  const [sys, terms, offer, script, start, people, recordings, ready, draft, updates, owed, practice, recent, trained, tries] = await Promise.all([
    supabase.from("client_systems").select("services, ended").eq("client_id", clientId).maybeSingle(),
    ceo ? supabase.from("client_sales_terms").select("*").eq("client_id", clientId).maybeSingle() : { data: null },
    supabase.from("client_offers").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.from("client_scripts").select(SCRIPT_COLUMNS).eq("client_id", clientId).order("position"),
    supabase.from("client_scripts").select("id").is("client_id", null).limit(1),
    supabase.from("client_sales_people").select("person_id, part").eq("client_id", clientId),
    supabase.from("client_sales_recordings").select("*").eq("client_id", clientId).order("added_at"),
    supabase.rpc("sales_ready", { p_client: clientId }),
    supabase.rpc("sales_update_draft", { p_client: clientId }),
    supabase.from("client_sales_updates").select("id, from_at, to_at, numbers, words, sent_at").eq("client_id", clientId).order("to_at", { ascending: false }).limit(12),
    ceo ? supabase.rpc("sales_owed", { p_client: clientId }) : { data: null },
    supabase.from("practice_runs").select("id, person_id, started_at, finished_at, score").eq("for_client", clientId).order("started_at", { ascending: false }).limit(20),
    manages ? supabase.from("client_leads").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("is_test", false).gte("lead_at", month) : { count: null },
    manages ? supabase.rpc("sales_can_call") : { data: [] },
    manages ? supabase.from("client_lead_tries").select("person_id, score").eq("client_id", clientId).not("score", "is", null).order("at", { ascending: false }).limit(200) : { data: [] },
  ]);
  const nameOf = (id: string) => names[id] ?? ((trained.data ?? []) as { id: string; name: string }[]).find((p) => p.id === id)?.name ?? "Someone";
  const by = new Map<string, number[]>();
  for (const t of (tries.data ?? []) as { person_id: string; score: number }[]) by.set(t.person_id, [...(by.get(t.person_id) ?? []), t.score]);
  return {
    row: first.data as SalesRow | null,
    on: ((sys.data?.services ?? []) as string[]).includes("sales"),
    ended: Boolean(sys.data?.ended),
    recent: recent.count ?? null,
    terms: terms.data as Terms | null,
    fromProposal: null,
    offer: offer.data as Offer | null,
    script: (script.data ?? []) as ScriptPart[],
    startScript: (start.data ?? []).length > 0,
    people: ((people.data ?? []) as { person_id: string; part: "main" | "cover" | "also" }[]).map((p) => ({ id: p.person_id, name: nameOf(p.person_id), part: p.part })).sort((a, b) => order(a.part) - order(b.part)),
    canCall: (trained.data ?? []) as { id: string; name: string }[],
    recordings: (recordings.data ?? []) as Recording[],
    ready: (ready.data ?? []) as SalesService["ready"],
    draft: (draft.data ?? null) as SalesService["draft"],
    updates: (updates.data ?? []) as SalesUpdate[],
    owed: (owed.data ?? null) as OwedRow[] | null,
    practice: ((practice.data ?? []) as Db[]).filter((r) => r.finished_at || r.person_id === me).map((r) => ({ id: r.id, name: nameOf(r.person_id), at: r.started_at, score: r.finished_at ? r.score : null, mine: r.person_id === me })),
    practised: Number(((ready.data ?? []) as { key: string; words: string }[]).find((x) => x.key === "practice")?.words.match(/\((\d+)/)?.[1] ?? 0),
    scores: [...by].map(([id, s]) => ({ name: nameOf(id), avg: Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10, n: s.length })),
  };
}

const order = (p: string) => (p === "main" ? 0 : p === "cover" ? 1 : 2);

export interface SalesClient {
  id: string;
  name: string;
  started: boolean;
  paused: boolean;
  part: string | null;
  offer: string | null;
}
/** The clients this person calls for. Empty before 0096, and for everyone who doesn't. */
export async function mySalesClients(supabase: Db): Promise<SalesClient[]> {
  const { data, error } = await supabase.rpc("my_sales_clients");
  return error ? [] : ((data ?? []) as SalesClient[]);
}

/** Clients waiting for the CEO's yes before we offer the sales service. */
export async function loadSalesAsks(supabase: Db): Promise<{ id: string; name: string }[]> {
  if (!(await supabase.rpc("is_ceo_role")).data) return [];
  const { data, error } = await supabase.from("client_sales").select("client_id, clients(name)").not("asked_at", "is", null).is("approved_at", null).is("said_no", null).order("asked_at");
  return error ? [] : ((data ?? []) as Db[]).map((r) => ({ id: r.client_id, name: r.clients?.name?.trim() || "A client" }));
}

export interface OwedTotal {
  client_id: string;
  client: string;
  due: number;
  paid: number;
  sales: number;
  paid_when: string;
}
/** What every client owes us for sales we closed. CEO only: the database gives nobody else anything. */
export async function loadOwedTotals(supabase: Db): Promise<OwedTotal[]> {
  const { data, error } = await supabase.rpc("sales_owed_all");
  return error ? [] : ((data ?? []) as OwedTotal[]).filter((r) => Number(r.due) !== 0 || Number(r.paid) !== 0);
}
