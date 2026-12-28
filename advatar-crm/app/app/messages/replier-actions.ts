"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { clientContext, writeReplies } from "@/lib/replier-server";
import {
  CHANNELS,
  MAX_EXTRA,
  MAX_MESSAGE,
  MAX_REPLY_NOTES,
  REPLYING_AS,
  RUN_COLUMNS,
  replyingAsFor,
  type Channel,
  type Playbook,
  type ReplierExample,
  type ReplierMode,
  type ReplierRun,
  type ReplyingAs,
} from "@/lib/replier";

/**
 * Professional Replier (0056). Row level security decides everything:
 * can_use_replier() for using it, is_ceo_role() for the playbook,
 * examples and who has access. These actions only tidy the input and
 * say what went wrong in plain words.
 */

async function signedIn() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const notRun = (m?: string) => /replier_|can_use_replier|does not exist|could not find/i.test(m ?? "");
const NOT_RUN = "The Professional Replier starts once database update 0056 has been run in Supabase.";

export async function generateRepliesAction(input: {
  message: string;
  clientId: string | null;
  replyingAs: ReplyingAs;
  channel: Channel;
  extra: string;
  /** 0072: write a new message from scratch rather than reply to one. */
  mode?: ReplierMode;
}): Promise<{ error: string | null; run?: ReplierRun }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const mode: ReplierMode = input.mode === "compose" ? "compose" : "reply";
  const message = input.message.trim();
  const extra = input.extra.trim() || null;
  if (!message) return { error: mode === "compose" ? "Say what the message should say first." : "Paste the client’s message first." };
  if (message.length > MAX_MESSAGE) return { error: mode === "compose" ? "That’s too long. Keep it to what the message needs to say." : "That message is too long. Paste the part that needs a reply." };
  if (extra && extra.length > MAX_EXTRA) return { error: "The note for the replier is too long." };
  if (!REPLYING_AS.some((r) => r.id === input.replyingAs) || !CHANNELS.some((c) => c.id === input.channel)) return { error: "Choose who is replying and where." };

  return runReplier(supabase, user.id, { ...input, message, extra, mode });
}

/** The shared part: access, playbook, what the CRM knows, the call, the saved run. */
async function runReplier(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  input: { message: string; clientId: string | null; replyingAs: ReplyingAs; channel: Channel; extra: string | null; mode?: ReplierMode }
): Promise<{ error: string | null; run?: ReplierRun }> {
  const mode: ReplierMode = input.mode ?? "reply";
  const { message, extra } = input;
  const user = { id: userId };
  const { data: allowed, error: accessError } = await supabase.rpc("can_use_replier");
  if (accessError) return { error: notRun(accessError.message) ? NOT_RUN : plain(accessError) };
  if (!allowed) return { error: "The CEO hasn’t given you the Professional Replier." };

  const [pb, ex, me] = await Promise.all([
    supabase.from("replier_playbook").select("needs_ceo, house_style, never_promise, facts, updated_at").maybeSingle(),
    supabase.from("replier_examples").select("id, client_message, reply, note, created_at").order("created_at", { ascending: false }).limit(12),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  if (pb.error) return { error: notRun(pb.error.message) ? NOT_RUN : plain(pb.error) };
  const playbook = (pb.data ?? { needs_ceo: "", house_style: "", never_promise: "", facts: "", updated_at: null }) as Playbook;
  const context = await clientContext(supabase, input.clientId);

  const written = await writeReplies({
    playbook,
    examples: (ex.data ?? []) as ReplierExample[],
    context: context.text,
    message,
    extra,
    replyingAs: input.replyingAs,
    senderName: (me.data as { full_name: string | null } | null)?.full_name?.trim().split(/\s+/)[0] ?? null,
    channel: input.channel,
    clientId: input.clientId,
    mode,
  });
  if (!written.ok) return { error: written.error };

  const row = {
      created_by: user.id,
      client_id: input.clientId,
      replying_as: input.replyingAs,
      channel: input.channel,
      client_message: message,
      extra,
      result: written.result,
      needs_ceo: written.result.needs_ceo,
      ceo_reason: written.result.ceo_reason,
      model: written.model,
      cost_usd: Number(written.costUsd.toFixed(6)),
  };
  // 0072 records which it was; before that update a new message is
  // still written and saved, just without the label.
  let { data, error } = await supabase.from("replier_runs").insert({ ...row, mode }).select(RUN_COLUMNS).single();
  if (error && /mode/.test(error.message)) ({ data, error } = await supabase.from("replier_runs").insert(row).select(RUN_COLUMNS).single());
  if (error || !data) return { error: (error && plain(error)) ?? "The replies couldn’t be saved." };
  const run = { ...(data as ReplierRun), mode };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (run.needs_ceo) await (supabase as any).rpc("replier_escalate", { target: run.id });
  revalidatePath("/app/messages");
  return { error: null, run };
}

export async function markCopiedAction(runId: string, index: number): Promise<{ error: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (![0, 1, 2].includes(index)) return { error: "Unknown reply." };
  const { error } = await supabase.from("replier_runs").update({ chosen: index, copied_at: new Date().toISOString() }).eq("id", runId);
  return { error: (error && plain(error)) ?? null };
}

export async function rateRunAction(runId: string, rating: -1 | 1 | null, feedback: string): Promise<{ error: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { error } = await supabase
    .from("replier_runs")
    .update({ rating, feedback: feedback.trim().slice(0, 2000) || null })
    .eq("id", runId);
  return { error: (error && plain(error)) ?? null };
}

export async function savePlaybookAction(p: Omit<Playbook, "updated_at">): Promise<{ error: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const row = {
    id: true,
    needs_ceo: p.needs_ceo.slice(0, 6000),
    house_style: p.house_style.slice(0, 6000),
    never_promise: p.never_promise.slice(0, 6000),
    facts: p.facts.slice(0, 12000),
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase.from("replier_playbook").upsert(row).select("id");
  if (error) return { error: /row-level security/i.test(error.message) ? "Only the CEO can change the playbook." : plain(error) };
  if (!data?.length) return { error: "Only the CEO can change the playbook." };
  revalidatePath("/app/messages");
  return { error: null };
}

export async function addExampleAction(clientMessage: string, reply: string, note: string): Promise<{ error: string | null; example?: ReplierExample }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  if (!clientMessage.trim() || !reply.trim()) return { error: "An example needs the client’s message and the reply." };
  const { data, error } = await supabase
    .from("replier_examples")
    .insert({ client_message: clientMessage.trim().slice(0, 4000), reply: reply.trim().slice(0, 4000), note: note.trim().slice(0, 1000) || null, created_by: user.id })
    .select("id, client_message, reply, note, created_at")
    .single();
  if (error) return { error: /row-level security/i.test(error.message) ? "Only the CEO can add examples." : plain(error) };
  revalidatePath("/app/messages");
  return { error: null, example: data as ReplierExample };
}

export async function deleteExampleAction(id: string): Promise<{ error: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data, error } = await supabase.from("replier_examples").delete().eq("id", id).select("id");
  if (error) return { error: plain(error) };
  if (!data?.length) return { error: "Only the CEO can remove examples." };
  return { error: null };
}

/**
 * Suggested replies inside the app's chat with a client: the client's
 * latest messages (everything since the team last wrote), answered as
 * the signed-in person in their role. Nothing is sent: the person
 * picks one, edits it in the message box, and sends it themselves.
 */
export async function chatRepliesAction(clientId: string, note: string): Promise<{ error: string | null; run?: ReplierRun; answering?: string }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role;
  if (!role || role === "client") return { error: "Only the team can use suggested replies." };

  const { data: thread } = await supabase.from("message_threads").select("id").eq("client_id", clientId).maybeSingle();
  const threadId = (thread as { id: string } | null)?.id;
  if (!threadId) return { error: "There’s no conversation with this client yet." };
  const { data: msgs } = await supabase.from("messages").select("body, sender_role, created_at").eq("thread_id", threadId).order("created_at", { ascending: false }).limit(20);
  const rows = (msgs ?? []) as { body: string; sender_role: string | null; created_at: string }[];
  const latest: string[] = [];
  for (const m of rows) {
    if (m.sender_role !== "client") break;
    latest.unshift(m.body.trim());
  }
  if (latest.length === 0) return { error: "Nothing new from the client to answer: the last message is the team’s." };
  const message = latest.slice(-6).join("\n\n").slice(0, MAX_MESSAGE);
  const extra = note.trim().slice(0, MAX_EXTRA) || null;

  const res = await runReplier(supabase, user.id, { message, clientId, replyingAs: replyingAsFor(role), channel: "app", extra });
  return { ...res, answering: message };
}

export async function loadReplyNotesAction(clientId: string): Promise<{ error: string | null; notes: string; updatedAt: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in.", notes: "", updatedAt: null };
  const { data, error } = await supabase.from("client_reply_notes").select("notes, updated_at").eq("client_id", clientId).maybeSingle();
  if (error) return { error: /client_reply_notes/.test(error.message) ? "Notes for replies start once database update 0067 has been run." : plain(error), notes: "", updatedAt: null };
  const row = data as { notes: string; updated_at: string } | null;
  return { error: null, notes: row?.notes ?? "", updatedAt: row?.updated_at ?? null };
}

export async function saveReplyNotesAction(clientId: string, notes: string): Promise<{ error: string | null }> {
  const { supabase, user } = await signedIn();
  if (!user) return { error: "Not signed in." };
  const text = notes.replace(/\r/g, "").trim().slice(0, MAX_REPLY_NOTES);
  const { data, error } = await supabase
    .from("client_reply_notes")
    .upsert({ client_id: clientId, notes: text, updated_by: user.id, updated_at: new Date().toISOString() } as never)
    .select("client_id");
  if (error) {
    if (/client_reply_notes/.test(error.message) && !/row-level/i.test(error.message)) return { error: "Notes for replies start once database update 0067 has been run." };
    return { error: /row-level security/i.test(error.message) ? "Only the CEO, operations and staff on this client can change these notes." : plain(error) };
  }
  if (!data?.length) return { error: "Only the CEO, operations and staff on this client can change these notes." };
  return { error: null };
}
