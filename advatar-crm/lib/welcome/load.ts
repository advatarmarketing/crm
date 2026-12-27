import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { firstName } from "@/lib/names";
import { shortDate } from "@/lib/system-format";
import { missingNeeds, toldUs, type NeedAnswers } from "./needs";

/** Reading the welcome side (0093). RLS decides what each person gets; before 0093 everything here is null. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface NeedsState {
  answers: NeedAnswers;
  services: string[];
  started: boolean;
  finishedAt: string | null;
  leadName: string | null;
  /** They're being set up now, or they started it: worth showing on their home page. */
  asking: boolean;
}

export async function loadNeeds(supabase: Db, clientId: string): Promise<NeedsState | null> {
  const [row, services] = await Promise.all([
    supabase.from("client_needs").select("answers, finished_at").eq("client_id", clientId).maybeSingle(),
    supabase.rpc("needs_for", { p_client: clientId }),
  ]);
  if (row.error || services.error) return null;
  const lead = await leadOf(clientId);
  return {
    answers: (row.data?.answers ?? {}) as NeedAnswers,
    services: (services.data ?? []) as string[],
    started: Boolean(row.data),
    finishedAt: row.data?.finished_at ?? null,
    leadName: lead.name,
    asking: !row.data?.finished_at && (Boolean(row.data) || (lead.stage !== null && lead.stage >= 5 && lead.stage <= 7)),
  };
}

/** A client can't read our own notes on them. This passes on only their lead's first name and how far they've got. */
async function leadOf(clientId: string): Promise<{ name: string | null; stage: number | null }> {
  const db = createAdminClient() as Db;
  const { data } = await db.from("client_systems").select("lead_id, stage_id, ended").eq("client_id", clientId).maybeSingle();
  const stage = data && !data.ended ? (data.stage_id as number) : null;
  if (!data?.lead_id) return { name: null, stage };
  const { data: p } = await db.from("profiles").select("full_name").eq("id", data.lead_id).maybeSingle();
  return { name: p?.full_name?.trim() ? firstName(p.full_name) : null, stage };
}

export interface LiveMoment {
  id: string;
  what: string;
  when_text: string | null;
  where_text: string | null;
  created_at: string;
  replied_at: string | null;
  answer: "yes" | "no" | null;
  note: string | null;
  answered_at: string | null;
  video_id: string | null;
}
export const LIVE_COLUMNS = "id, what, when_text, where_text, created_at, replied_at, answer, note, answered_at, video_id";

export async function loadLive(supabase: Db, clientId: string, limit = 5): Promise<LiveMoment[] | null> {
  const { data, error } = await supabase.from("live_moments").select(LIVE_COLUMNS).eq("client_id", clientId).order("created_at", { ascending: false }).limit(limit);
  return error ? null : ((data ?? []) as LiveMoment[]);
}

export interface CheckItem {
  id: string;
  list: string;
  text: string;
  hint: string | null;
}

export interface Welcome {
  needs: { started: boolean; finishedAt: string | null; missing: string[]; asked: number; told: { label: string; text: string }[] } | null;
  live: LiveMoment[];
  kickoff: { ready: boolean; finishedAt: string | null; openCall: boolean };
  shoot: { id: string; when: string; place: string | null } | null;
  lists: { list: string; title: string; items: CheckItem[]; done: string[] }[];
  /** The message that chases what's missing. */
  chase: string | null;
}

/** What the team needs in front of them for stages 5 to 9, on the client's Steps tab. */
export async function loadWelcome(supabase: Db, clientId: string, stage: number, services: string[]): Promise<Welcome | null> {
  const [needs, live, script, calls, shoots, checks, ticks, chase] = await Promise.all([
    loadNeeds(supabase, clientId),
    loadLive(supabase, clientId),
    supabase.from("sales_script").select("id").eq("call", "kickoff").eq("active", true).limit(1),
    supabase.from("sales_calls").select("finished_at").eq("client_id", clientId).eq("call", "kickoff").order("started_at", { ascending: false }).limit(5),
    supabase.from("schedule_events").select("id, starts_at, all_day, location, event_categories!inner(name)").eq("client_id", clientId).ilike("event_categories.name", "%shoot%").gte("starts_at", new Date(Date.now() - 86400000).toISOString()).order("starts_at").limit(1),
    supabase.from("system_checks").select("id, list, text, hint").eq("active", true).in("list", ["handover", "walkthrough", "ads_before"]).order("position"),
    supabase.from("check_ticks").select("item_id").eq("subject_id", clientId),
    supabase.from("system_messages").select("id").eq("key", "m19").eq("active", true).maybeSingle(),
  ]);
  if (!needs || live === null) return null;
  const items = (checks.data ?? []) as CheckItem[];
  const done = ((ticks.data ?? []) as { item_id: string }[]).map((t) => t.item_id);
  const list = (key: string, title: string) => ({ list: key, title, items: items.filter((i) => i.list === key), done });
  const e = shoots.data?.[0];
  const finished = (calls.data ?? []).find((c: { finished_at: string | null }) => c.finished_at);
  return {
    needs: {
      started: needs.started,
      finishedAt: needs.finishedAt,
      missing: missingNeeds(needs.services, needs.answers).map((n) => n.title),
      asked: missingNeeds(needs.services, {}).length,
      told: toldUs(needs.answers),
    },
    live: live.filter((m) => !m.answer || Date.now() - Date.parse(m.created_at) < 3 * 86400000),
    kickoff: { ready: Boolean(script.data?.length), finishedAt: finished?.finished_at ?? null, openCall: (calls.data ?? []).some((c: { finished_at: string | null }) => !c.finished_at) },
    shoot: e ? { id: e.id, when: `${shortDate(e.starts_at)}${e.all_day ? "" : `, ${new Date(e.starts_at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}`}`, place: e.location } : null,
    lists: [
      ...(stage === 5 || stage === 6 ? [list("handover", "Before you hand over their app"), list("walkthrough", "The 10-minute walkthrough")] : []),
      ...(services.includes("ads") && stage >= 6 ? [list("ads_before", "Before any ads go live")] : []),
    ].filter((l) => l.items.length && l.items.some((i) => !done.includes(i.id))),
    chase: chase.data?.id ?? null,
  };
}
