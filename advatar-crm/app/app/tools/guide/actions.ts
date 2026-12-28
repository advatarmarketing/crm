"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { GuideFile } from "@/lib/guide/file";
import { planGuide, type GuideNow, type GuidePlan, type Op } from "@/lib/guide/plan";
import { readDrive, readYoutube } from "@/lib/guide/upkeep";

/**
 * Loading the guide file (0094). The CEO and operations managers only. The
 * file is read in memory and never kept: only its words go into the database.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function manager(): Promise<{ id: string } | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return ["ceo", "operations_manager"].includes((data as { role?: string } | null)?.role ?? "") ? { id: user.id } : null;
}

export type Preview = Omit<GuidePlan, "ops"> & { writes: number };
export type GuideResult = { ok: true; plan: Preview; saved?: number } | { ok: false; error: string };

function read(text: string): GuideFile | string {
  if (text.length > 2_000_000) return "That file is too big to be the guide.";
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return "That isn't the guide file. It should end in .json.";
  }
  const res = GuideFile.safeParse(json);
  if (res.success) return res.data;
  const at = res.error.issues[0]?.path.join(", ");
  return `That isn't the guide file, or part of it is missing${at ? ` (look at “${at}”)` : ""}. Nothing was changed.`;
}

async function current(db: Db): Promise<GuideNow | string> {
  const { data: path } = await db.from("journey_paths").select("id").eq("key", "videographer").maybeSingle();
  const [levels, ticks, people, styles, refs, recs, pages, priv, quality] = await Promise.all([
    path ? db.from("journey_levels").select("*").eq("path_id", path.id) : { data: [] },
    db.from("journey_ticks").select("profile_id, level_id, step_id").eq("status", "confirmed"),
    db.from("profiles").select("id, full_name"),
    db.from("styles").select("*"),
    db.from("style_refs").select("style_id, youtube_id"),
    db.from("recordings").select("id, key, filename, style_id, drive_id"),
    db.from("guide_pages").select("key, sections"),
    db.from("guide_private").select("drive_folder, ignore_files").maybeSingle(),
    db.from("system_checks").select("id", { count: "exact", head: true }).eq("list", "quality"),
  ]);
  if (styles.error || priv.error) return "Run database update 0094 in Supabase first.";
  const name = new Map(((people.data ?? []) as Db[]).map((p) => [p.id, p.full_name?.trim() || "Someone"]));
  return {
    levels: levels.data ?? [],
    signed: ((ticks.data ?? []) as Db[]).map((t) => ({ level_id: t.level_id, step_id: t.step_id, name: name.get(t.profile_id) ?? "Someone" })),
    styles: styles.data ?? [],
    refs: refs.data ?? [],
    recordings: recs.data ?? [],
    pages: pages.data ?? [],
    priv: priv.data,
    quality: quality.count ?? 0,
  };
}

const shown = ({ ops, ...rest }: GuidePlan): Preview => ({ ...rest, writes: ops.length });

export async function previewGuideAction(text: string): Promise<GuideResult> {
  if (!(await manager())) return { ok: false, error: "Only the CEO and operations managers can do this." };
  const file = read(text);
  if (typeof file === "string") return { ok: false, error: file };
  const now = await current(createAdminClient());
  if (typeof now === "string") return { ok: false, error: now };
  return { ok: true, plan: shown(planGuide(file, now)) };
}

export async function loadGuideAction(text: string, allow: string[]): Promise<GuideResult> {
  const me = await manager();
  if (!me) return { ok: false, error: "Only the CEO and operations managers can do this." };
  const file = read(text);
  if (typeof file === "string") return { ok: false, error: file };
  const db = createAdminClient() as Db;
  // Worked out again now, so anything edited since the list was shown is still kept.
  const now = await current(db);
  if (typeof now === "string") return { ok: false, error: now };
  const plan = planGuide(file, now, allow);
  let saved = 0;
  const failed: string[] = [];
  const styleId = new Map<string, string>(now.styles.map((s) => [s.key, s.id]));
  const run = async (op: Op) => {
    const values = { ...op.values };
    if (op.style) {
      const id = styleId.get(op.style);
      if (!id) return void failed.push(op.style);
      values.style_id = id;
    }
    let q = op.match ? db.from(op.table).update(values) : op.table === "style_refs" ? db.from(op.table).upsert(values, { onConflict: "style_id,youtube_id", ignoreDuplicates: true }) : db.from(op.table).insert(values);
    for (const [k, v] of Object.entries(op.match ?? {})) q = q.eq(k, v);
    const { data, error } = await q.select("*");
    if (error) return void failed.push(error.message);
    if (op.table === "styles" && !op.match && data?.[0]) styleId.set(data[0].key, data[0].id);
    saved++;
  };
  // The styles go first: their videos and recordings hang off them.
  for (const op of plan.ops.filter((o) => o.table === "styles")) await run(op);
  const rest = plan.ops.filter((o) => o.table !== "styles");
  for (let i = 0; i < rest.length; i += 8) await Promise.all(rest.slice(i, i + 8).map(run));
  await db.from("guide_private").update({ loaded_at: new Date().toISOString(), loaded_by: me.id }).eq("id", true);
  revalidatePath("/app/tools", "layout");
  revalidatePath("/app/journey", "layout");
  if (failed.length) return { ok: false, error: `${saved} saved, but ${failed.length} didn't. Press Load again: it carries on from where it stopped. (${failed[0]})` };
  return { ok: true, plan: shown(plan), saved };
}

export async function checkNowAction(what: "youtube" | "drive"): Promise<{ ok: boolean; note: string }> {
  if (!(await manager())) return { ok: false, note: "Only the CEO and operations managers can do this." };
  const db = createAdminClient();
  const res = what === "drive" ? await readDrive(db) : await readYoutube(db, Date.now() + 40_000);
  revalidatePath("/app/tools", "layout");
  return res;
}
