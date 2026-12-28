"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { plainError } from "@/lib/system-format";
import { practiceReply, scorePractice } from "@/lib/training/practice";
import { ITEM_COLUMNS, RUN_COLUMNS } from "@/lib/training/load";
import type { PracticeRun, TalkLine } from "@/lib/training/types";
import { customerBrief } from "@/lib/training/customer";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const MAX_LINES = 100;

/** Their own practice call, still going. Read with their login, so RLS decides. */
async function myRun(id: string): Promise<{ db: Db; run: PracticeRun & { practice_client_id: string | null; for_client?: string | null } } | { error: string }> {
  const supabase = createClient() as Db;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const read = (cols: string) => supabase.from("practice_runs").select(cols).eq("id", id).eq("person_id", user.id).maybeSingle();
  // for_client arrives with 0096.
  let { data, error } = await read(`${RUN_COLUMNS}, practice_client_id, for_client`);
  if (error) ({ data, error } = await read(`${RUN_COLUMNS}, practice_client_id`));
  return data ? { db: supabase, run: data } : { error: "That practice call isn't there any more." };
}

/** One thing said to the practice client, and what they say back. */
export async function practiceSayAction(id: string, text: string): Promise<{ error: string | null; lines?: TalkLine[]; ended?: boolean }> {
  const say = text.replace(/\s+/g, " ").trim().slice(0, 1200);
  if (!say) return { error: "Say something first." };
  const r = await myRun(id);
  if ("error" in r) return { error: r.error };
  if (r.run.finished_at) return { error: "This call has finished." };
  if (r.run.lines.length >= MAX_LINES) return { error: "That's a long call. Finish it and see your score." };
  const admin = createAdminClient() as Db;
  // Practising one client's offer: the computer is somebody asking about it.
  const { data: offer } = r.run.for_client ? await admin.from("client_offers").select("name, line, who_for, for_children, questions").eq("client_id", r.run.for_client).maybeSingle() : { data: null };
  const { data: c } = r.run.for_client ? { data: offer ? { brief: customerBrief(offer, id) } : null } : await admin.from("practice_clients").select("brief").eq("id", r.run.practice_client_id).maybeSingle();
  if (!c) return { error: "This practice client has been taken out. Start a new call." };
  const heard: TalkLine[] = [...r.run.lines, { us: true, t: say }];
  const back = await practiceReply({ brief: c.brief, kind: r.run.kind, lines: heard, customer: Boolean(r.run.for_client) });
  if (!back.ok) return { error: back.error };
  const lines = [...heard, { us: false, t: back.text }];
  // Only if nothing else was said meanwhile (two tabs, a double tap).
  const { data: saved } = await admin.from("practice_runs").update({ lines }).eq("id", id).is("finished_at", null).is(`lines->${r.run.lines.length}`, null).select("id");
  if (!saved?.length) return { error: "This call moved on in another window. Refresh to carry on." };
  return { error: null, lines, ended: back.ended };
}

/** Finish and score. If the scoring can't be done, the call is kept and can be scored again. */
export async function practiceFinishAction(id: string): Promise<{ error: string | null; run?: PracticeRun }> {
  const r = await myRun(id);
  if ("error" in r) return { error: r.error };
  if (r.run.finished_at) return { error: null, run: r.run };
  if (r.run.lines.filter((l) => l.us).length < 3) return { error: "Say a bit more first, so there's something to score." };
  const { data: points } = await r.db.from("training_items").select(ITEM_COLUMNS).eq("kind", "point").eq("active", true).order("position").limit(10);
  if (points?.length !== 10) return { error: "The 10 points aren't loaded, so it can't be scored yet." };
  const s = await scorePractice({ lines: r.run.lines, kind: r.run.kind, points });
  if (!s.ok) return { error: s.error };
  const admin = createAdminClient() as Db;
  const { error } = await admin.rpc("practice_finish", { p_run: id, p_points: s.score.points, p_good: s.score.good, p_good_quote: s.score.good_quote, p_fix: s.score.fix, p_fix_quote: s.score.fix_quote });
  if (error) return { error: plainError(error.message) };
  const again = await myRun(id);
  revalidatePath("/app/journey/sales");
  return "error" in again ? { error: again.error } : { error: null, run: again.run };
}
