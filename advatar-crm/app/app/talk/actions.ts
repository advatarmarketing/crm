"use server";

import { plain } from "@/lib/plain-error";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { firstName } from "@/lib/names";
import { VIEW_AS_HEADER } from "@/lib/view-as";
import { readWords } from "@/lib/voice/ai";
import { build, hideOps, opsOf, signOf, type Built, type Result } from "@/lib/voice/build";
import { loadVoiceFacts, type VoiceFacts } from "@/lib/voice/facts";
import { ASKS, DOES, REFUSALS, type Done, type Preview, type Tell, type Wish } from "@/lib/voice/types";

/**
 * Talk to the CRM (0098), for the CEO. The AI's list and the browser's copy of it are only ever
 * a wish list: what would change is worked out here from the database each time, and again inside
 * the database when it's saved.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ceo(): Promise<{ db: any; id: string; name: string | null } | null> {
  if (headers().get(VIEW_AS_HEADER) !== null) return null;
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle();
  const p = data as { role?: string; full_name?: string | null } | null;
  return p?.role === "ceo" ? { db: supabase, id: user.id, name: p.full_name ?? null } : null;
}
const NOT = "Only the CEO can do this.";
const LOST = "We couldn't reach the CRM's database, so nothing has changed. Try again in a minute.";

const s = (n: number) => z.string().max(n).nullable();
const Wishes = z
  .array(
    z.object({
      id: z.string().max(12),
      do: z.enum(DOES),
      heard: z.string().max(2000),
      client: z.object({ said: s(200), ref: s(40) }),
      thing: z.object({ said: s(200), refs: z.array(z.string().max(40)).max(20) }),
      person: z.object({ said: s(200), ref: s(40) }),
      when: z.object({ said: s(200), date: s(20), time: s(8) }),
      shift: z.number().int().min(-180).max(180).nullable(),
      span: z.object({ from: s(20), to: s(20), what: z.enum(["videos", "calendar", "both"]) }).nullable(),
      kind: z.enum(["shoot", "call", "meeting", "other"]).nullable(),
      text: s(4000),
      number: z.number().int().nullable(),
      ask: z.enum(ASKS).nullable(),
      no: z.enum(REFUSALS).nullable(),
      picked: z.object({ client: z.string().max(40), thing: z.string().max(60), person: z.string().max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^(all|([01]\d|2[0-3]):[0-5]\d)$/) }).partial().optional(),
    })
  )
  .max(40);

const mark = (l: Built) => createHash("sha256").update(signOf(l)).digest("hex").slice(0, 20);
const show = (r: Result): Preview => ({ ...r, lines: r.lines.map((l) => ({ ...hideOps(l), mark: mark(l), ready: l.ops.length > 0 })) });

export async function talkAction(said: string[], wishes: Wish[]): Promise<{ error: string | null; preview?: Preview }> {
  const me = await ceo();
  if (!me) return { error: NOT };
  const words = said.map((x) => String(x).trim().slice(0, 3000)).filter(Boolean).slice(-12);
  if (!words.length) return { error: "Say or type what's changed first." };
  const list = Wishes.safeParse(wishes);
  if (!list.success) return { error: LOST };
  try {
    const facts = await loadVoiceFacts(me.db, me.id);
    const read = await readWords(words, list.data as Wish[], facts);
    if ("error" in read) return { error: read.error };
    return { error: null, preview: show(build(read.wishes, facts)) };
  } catch {
    return { error: LOST };
  }
}

/** After a button on the list: the same wishes with the answer in, checked again. No AI. */
export async function checkAction(wishes: Wish[]): Promise<{ error: string | null; preview?: Preview }> {
  const me = await ceo();
  if (!me) return { error: NOT };
  const list = Wishes.safeParse(wishes);
  if (!list.success) return { error: LOST };
  try {
    return { error: null, preview: show(build(list.data as Wish[], await loadVoiceFacts(me.db, me.id))) };
  } catch {
    return { error: LOST };
  }
}

/** Who to tell: a client whose dates moved, and anyone on the team whose diary did. */
async function tellFor(me: { db: Db; name: string | null; id: string }, lines: Built[], f: VoiceFacts): Promise<Tell[]> {
  const { data } = await me.db.from("system_messages").select("id, key, body").in("key", ["m46", "m47"]).eq("active", true);
  const msg = (k: string) => ((data ?? []) as { id: string; key: string; body: string }[]).find((m) => m.key === k);
  const out: Tell[] = [];
  const said = (l: Built) => (l.now === "cancelled" ? `${l.what}, ${l.was}, is cancelled.` : `${l.what.replace(/ (moves|goes out)$/, "").replace(/^New \w+: /, "")}: ${l.now.replace(/, with .*$/, "")}${l.was && l.was !== "no date" ? ` (it was ${l.was})` : ""}.`);
  const by = new Map<string, Built[]>();
  for (const l of lines) if (l.tell && l.clientId) by.set(l.clientId, [...(by.get(l.clientId) ?? []), l]);
  for (const [clientId, ls] of by) if (msg("m46")) out.push({ to: "client", name: ls[0].group, clientId, messageId: msg("m46")!.id, changes: ls.map(said).join("\n"), text: null, phone: null });
  const diary = new Map<string, Built[]>();
  for (const l of lines)
    for (const o of l.ops) {
      if (!o.op.startsWith("event_")) continue;
      const e = f.events.find((x) => x.id === o.id);
      const who = o.assigned_to ?? e?.person ?? (l.clientId && /shoot/i.test(e?.kind ?? l.what) ? f.clients.find((c) => c.id === l.clientId)?.videographer : null);
      if (who && who !== me.id) diary.set(who, [...(diary.get(who) ?? []), l]);
    }
  if (diary.size && msg("m47")) {
    const { data: phones } = await me.db.from("profiles").select("id, phone").in("id", [...diary.keys()]);
    for (const [id, ls] of diary) {
      const p = f.people.find((x) => x.id === id);
      if (!p) continue;
      const changes = ls.map(said).join("\n");
      out.push({ to: "team", name: p.name, clientId: null, messageId: null, changes, text: msg("m47")!.body.replace(/\{\{\s*first_name\s*\}\}/g, firstName(p.name)).replace(/\{\{\s*changes\s*\}\}/g, () => changes), phone: ((phones ?? []) as { id: string; phone: string | null }[]).find((x) => x.id === id)?.phone ?? null });
    }
  }
  return out;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function saveAction(input: { id: string; said: string[]; wishes: Wish[]; keys: { key: string; mark: string }[] }): Promise<{ error: string | null; changed?: Preview; done?: Done }> {
  const me = await ceo();
  if (!me) return { error: NOT };
  const list = Wishes.safeParse(input.wishes);
  if (!list.success || !/^[0-9a-f-]{36}$/i.test(input.id) || !input.keys?.length) return { error: LOST };
  try {
    // Pressed twice, or the answer got lost on the way back: it's already in.
    const { data: before } = await me.db.from("voice_runs").select("id, lines, done_at, undone_at").eq("id", input.id).maybeSingle();
    if (before) return { error: null, done: { id: before.id, at: before.done_at, lines: before.lines, undone: Boolean(before.undone_at), tell: [] } };
    const facts = await loadVoiceFacts(me.db, me.id);
    const now = build(list.data as Wish[], facts);
    const chosen = input.keys.map((k) => ({ k, l: now.lines.find((l) => l.key === k.key) }));
    const again = "Something changed while you were looking, so nothing was saved. Here's the list as it is now.";
    if (chosen.some(({ k, l }) => !l || !l.ops.length || mark(l) !== k.mark)) return { error: again, changed: show(now) };
    const lines = chosen.map((c) => c.l!);
    const plainLines = lines.map((l) => ({ group: l.group, what: l.what, was: l.was, now: l.now }));
    const { error } = await me.db.rpc("voice_apply", { p_id: input.id, p_said: input.said.join("\n").slice(0, 8000), p_lines: plainLines, p: opsOf(lines) });
    if (error) {
      if (/^CHANGED/.test(error.message)) return { error: again, changed: show(build(list.data as Wish[], await loadVoiceFacts(me.db, me.id))) };
      return { error: error.code === "P0001" ? `${plain(error)} Nothing was saved.` : LOST };
    }
    revalidatePath("/app", "layout");
    return { error: null, done: { id: input.id, at: new Date().toISOString(), lines: plainLines, undone: false, tell: await tellFor(me, lines, facts).catch(() => []) } };
  } catch {
    return { error: "That didn't come back, so check below. Press Confirm again if you're not sure: it can't be done twice." };
  }
}

export async function undoAction(id: string): Promise<string | null> {
  const me = await ceo();
  if (!me) return NOT;
  const { error } = await me.db.rpc("voice_undo", { p_id: id });
  if (error) return error.code === "P0001" ? error.message : LOST;
  revalidatePath("/app", "layout");
  return null;
}

export interface Past {
  id: string;
  said: string;
  lines: { group: string; what: string; was: string | null; now: string }[];
  at: string;
  undone: boolean;
  canUndo: boolean;
}
export async function pastAction(): Promise<Past[]> {
  const me = await ceo();
  if (!me) return [];
  const { data } = await me.db.from("voice_runs").select("id, said, lines, done_at, undone_at").order("done_at", { ascending: false }).limit(20);
  return ((data ?? []) as Db[]).map((r) => ({ id: r.id, said: r.said, lines: r.lines, at: r.done_at, undone: Boolean(r.undone_at), canUndo: !r.undone_at && Date.now() - Date.parse(r.done_at) < 86400000 }));
}
