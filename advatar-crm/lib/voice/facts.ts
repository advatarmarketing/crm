import "server-only";
import { loadTeamDirectory } from "@/lib/people";
import { ukDay } from "./dates";
import { addDays } from "@/lib/videos";

/** Everything the voice list is checked against, read with the CEO's own login. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface VClient { id: string; ref: string; name: string; contact: string | null; active: boolean; stage: number | null; ended: boolean; lead: string | null; videographer: string | null; contacted: string | null; follow: string | null; team: string[]; system: boolean }
export interface VEvent { id: string; ref: string; title: string; kind: string; start: string; end: string | null; allDay: boolean; client: string | null; person: string | null; place: string | null; videos: string[] }
export interface VVideo { id: string; ref: string; client: string; title: string | null; pillar: string | null; day: string | null; description: string | null; posted: string | null; cycle: string | null; position: number | null; order: number; filmed: boolean; ready: boolean }
export interface VStep { id: string; ref: string; client: string; stage: string; stageId: number; text: string; owner: string; given: string | null; due: string | null; must: boolean }
export interface VTodo { id: string; ref: string; text: string; client: string | null; person: string | null; due: string | null }
export interface VPerson { id: string; ref: string; name: string; role: string; away: string | null }
export interface VoiceFacts {
  now: string;
  today: string;
  me: string;
  clients: VClient[];
  events: VEvent[];
  videos: VVideo[];
  steps: VStep[];
  todos: VTodo[];
  people: VPerson[];
  cycles: { id: string; client: string; number: number; from: string; to: string }[];
  stages: { id: number; name: string }[];
  categories: { id: string; name: string }[];
  /** Working days, 1 is Monday. Null when nobody has set them. */
  days: number[] | null;
}

/** Short, and the same every time it is loaded, so a list from a minute ago still fits. */
const ref = (p: string, id: string) => `${p}${id.slice(0, 4)}${id.slice(-6)}`;
async function pages(q: (a: number, b: number) => PromiseLike<{ data: Db[] | null }>): Promise<Db[]> {
  const out: Db[] = [];
  for (let i = 0; i < 6; i++) {
    const { data } = await q(i * 1000, i * 1000 + 999);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function loadVoiceFacts(db: Db, me: string, now = new Date()): Promise<VoiceFacts> {
  const today = ukDay(now);
  const from = `${addDays(today, -21)}T00:00:00Z`;
  const [clients, systems, staff, events, videos, jobs, packs, cycles, steps, todos, team, away, stages, categories, settings] = await Promise.all([
    db.from("clients").select("id, name, contact_name, stage, last_contacted_at, follow_up_date").order("name"),
    db.from("client_systems").select("client_id, stage_id, ended, lead_id, videographer_id"),
    db.from("client_staff").select("client_id, staff_id"),
    db.from("schedule_events").select("id, title, starts_at, ends_at, all_day, client_id, assigned_to, location, event_categories(name)").gte("starts_at", from).lte("starts_at", `${addDays(today, 200)}T00:00:00Z`).order("starts_at").limit(1000),
    pages((a, b) => db.from("content_videos").select("id, client_id, title, pillar, publish_on, description, posted_at, cycle_id, position, day_order, submissions(status, current_version)").or(`posted_at.is.null,posted_at.gte.${addDays(today, -30)}`).order("id").range(a, b)),
    pages((a, b) => db.from("tasks").select("video_id, step, done").not("video_id", "is", null).eq("done", true).in("step", ["film", "edit"]).order("id").range(a, b)),
    db.from("video_packs").select("video_id, shoot_id, filmed_on"),
    db.from("content_cycles").select("id, client_id, number, starts_on, ends_on").gte("ends_on", addDays(today, -31)),
    pages((a, b) => db.from("client_steps").select("id, client_id, stage_id, due_at, given_to, system_steps!inner(text, owner, must, active, position), client_stage_runs!inner(state, system_stages(name))").eq("client_stage_runs.state", "open").is("done_at", null).is("skipped_at", null).order("due_at").order("id").range(a, b)),
    db.from("tasks").select("id, text, client_id, assigned_to, due_date").is("video_id", null).eq("done", false).order("due_date").limit(1000),
    loadTeamDirectory(db).catch(() => []),
    db.from("profiles").select("id, availability").not("availability", "is", null),
    db.from("system_stages").select("id, name").order("id"),
    db.from("event_categories").select("id, name"),
    db.from("system_settings").select("days").maybeSingle(),
  ]);
  const sys = new Map(((systems.data ?? []) as Db[]).map((s) => [s.client_id, s]));
  const filmed = new Set((jobs as Db[]).filter((j) => j.step === "film").map((j) => j.video_id));
  const edited = new Set((jobs as Db[]).filter((j) => j.step === "edit").map((j) => j.video_id));
  const pack = new Map(((packs.data ?? []) as Db[]).map((p) => [p.video_id, p]));
  const where = new Map(((away.data ?? []) as Db[]).map((p) => [p.id, String(p.availability).trim()]));
  return {
    now: now.toISOString(),
    today,
    me,
    clients: ((clients.data ?? []) as Db[]).filter((c) => c.name?.trim()).map((c) => {
      const s = sys.get(c.id);
      return { id: c.id, ref: ref("c", c.id), name: c.name.trim(), contact: c.contact_name, active: c.stage === "active", stage: s?.stage_id ?? null, ended: Boolean(s?.ended), lead: s?.lead_id ?? null, videographer: s?.videographer_id ?? null, contacted: c.last_contacted_at, follow: c.follow_up_date, team: ((staff.data ?? []) as Db[]).filter((x) => x.client_id === c.id).map((x) => x.staff_id), system: Boolean(s) };
    }),
    events: ((events.data ?? []) as Db[]).map((e) => ({ id: e.id, ref: ref("e", e.id), title: e.title, kind: e.event_categories?.name ?? "", start: e.starts_at, end: e.ends_at, allDay: e.all_day, client: e.client_id, person: e.assigned_to, place: e.location, videos: ((packs.data ?? []) as Db[]).filter((p) => p.shoot_id === e.id).map((p) => p.video_id) })),
    videos: (videos as Db[]).map((v) => ({ id: v.id, ref: ref("v", v.id), client: v.client_id, title: v.title?.trim() || null, pillar: v.pillar, day: v.publish_on, description: v.description, posted: v.posted_at, cycle: v.cycle_id, position: v.position, order: v.day_order, filmed: filmed.has(v.id) || Boolean(pack.get(v.id)?.filmed_on) || (v.submissions?.current_version ?? 0) > 0, ready: edited.has(v.id) || (v.submissions?.current_version ?? 0) > 0 })),
    steps: (steps as Db[]).filter((s) => s.system_steps.active).map((s) => ({ id: s.id, ref: ref("s", s.id), client: s.client_id, stage: s.client_stage_runs?.system_stages?.name ?? "", stageId: s.stage_id, text: s.system_steps.text, owner: s.system_steps.owner, given: s.given_to, due: s.due_at, must: s.system_steps.must })),
    todos: ((todos.data ?? []) as Db[]).map((t) => ({ id: t.id, ref: ref("t", t.id), text: t.text, client: t.client_id, person: t.assigned_to, due: t.due_date })),
    people: (team as Db[]).filter((p) => p.role !== "client" && p.full_name?.trim()).map((p) => ({ id: p.id, ref: ref("p", p.id), name: p.full_name.trim(), role: p.role, away: where.get(p.id) || null })),
    cycles: ((cycles.data ?? []) as Db[]).map((c) => ({ id: c.id, client: c.client_id, number: c.number, from: c.starts_on, to: c.ends_on })),
    stages: (stages.data ?? []) as { id: number; name: string }[],
    categories: (categories.data ?? []) as { id: string; name: string }[],
    days: settings.data?.days?.length ? settings.data.days : null,
  };
}
