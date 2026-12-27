import type { ScriptRow, SalesCall, Review } from "./types";
import type { Line } from "./fathom";
import type { SaidLine } from "./ground";

/** Reading the sales side (0090). RLS decides what each person gets. Before 0090 is run, `available` is false. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const SCRIPT_COLUMNS = "id, call, part_id, position, title, say, tip, minutes, field, active";
export const CALL_COLUMNS = "id, client_id, call, started_by, started_at, finished_at, answers, notes, fit, outcome, decided_by";

export async function loadScript(supabase: Db, all = false): Promise<{ available: boolean; rows: ScriptRow[] }> {
  const q = supabase.from("sales_script").select(SCRIPT_COLUMNS).order("call").order("position");
  const { data, error } = await (all ? q : q.eq("active", true));
  return { available: !error, rows: (data ?? []) as ScriptRow[] };
}

export interface RecordingRow {
  id: string;
  title: string | null;
  url: string | null;
  summary: string | null;
  at: string;
  /** This person was on it, or they're the CEO: they may see how it went. */
  mine: boolean;
  matchedBy: string | null;
  readable: boolean;
}

export interface SalesView {
  available: boolean;
  scriptReady: boolean;
  calls: SalesCall[];
  recordings: RecordingRow[];
  reviews: Record<string, Review>;
  templates: { id: string; name: string }[];
  templateId: string | null;
  drafts: { id: string; dealId: string; version: number; status: string }[];
}

export async function loadSales(supabase: Db, clientId: string, me: { id: string; role: string }): Promise<SalesView> {
  const none: SalesView = { available: false, scriptReady: false, calls: [], recordings: [], reviews: {}, templates: [], templateId: null, drafts: [] };
  try {
    const [script, calls, recs, reviews, tpl, set, props] = await Promise.all([
      supabase.from("sales_script").select("id").eq("call", "discovery").eq("active", true).limit(1),
      supabase.from("sales_calls").select(CALL_COLUMNS).eq("client_id", clientId).order("started_at", { ascending: false }).limit(20),
      supabase.from("fathom_calls").select("id, title, meeting_url, summary, received_at, started_at, person_id, created_by, matched_by, words:transcript->0").eq("client_id", clientId).order("received_at", { ascending: false }).limit(20),
      supabase.from("call_reviews").select("call_id, missed, ours_pct, good, good_quote, improve, improve_quote").eq("client_id", clientId),
      supabase.from("proposal_templates").select("id, name").order("name"),
      supabase.from("system_settings").select("sales_template_id").maybeSingle(),
      supabase.from("proposals").select("id, deal_id, version, status, proposal_deals!inner(client_id)").eq("proposal_deals.client_id", clientId).order("created_at", { ascending: false }).limit(1),
    ]);
    if (script.error || calls.error) return none;
    const templates = (tpl.data ?? []) as { id: string; name: string }[];
    return {
      available: true,
      scriptReady: (script.data ?? []).length > 0,
      calls: (calls.data ?? []) as SalesCall[],
      recordings: ((recs.data ?? []) as Db[]).map((r) => ({
        id: r.id,
        title: r.title,
        url: r.meeting_url,
        summary: r.summary,
        at: r.started_at ?? r.received_at,
        mine: me.role === "ceo" || (r.person_id ?? r.created_by) === me.id,
        matchedBy: r.matched_by,
        readable: Boolean(r.summary?.trim() || r.words),
      })),
      reviews: Object.fromEntries(((reviews.data ?? []) as Review[]).map((r) => [r.call_id, r])),
      templates,
      templateId: templates.find((t) => t.id === set.data?.sales_template_id)?.id ?? templates[0]?.id ?? null,
      drafts: ((props.data ?? []) as Db[]).map((p) => ({ id: p.id, dealId: p.deal_id, version: p.version, status: p.status })),
    };
  } catch {
    return none;
  }
}

/** A recording as lines we can point back to. */
export function saidIn(r: { summary: string | null; transcript: Line[] | null }): SaidLine[] {
  const lines: SaidLine[] = (r.transcript ?? []).map((l) => ({ text: l.t, who: l.us ? "us" : "them" }));
  // A summary's sentences: small enough to quote, split where a person would.
  const summary: SaidLine[] = (r.summary ?? "")
    .split(/\n+|(?<=[.!?])\s+/)
    .map((t) => t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*#_>`]+/g, "").trim())
    .filter(Boolean)
    .map((text) => ({ text, who: "call" as const }));
  return [...lines, ...summary];
}
