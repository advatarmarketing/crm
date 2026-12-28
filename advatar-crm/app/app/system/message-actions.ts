"use server";

import { createClient } from "@/lib/supabase/server";
import { generateRepliesAction } from "@/app/app/messages/replier-actions";
import { parseRecipients } from "@/lib/client-emails";
import { emailIsConfigured, sendEmail } from "@/lib/email";
import { bracketsToDetails, isReady, type MessageDraft, type MsgChannel } from "@/lib/message-format";
import { replyingAsFor, type NotIncluded } from "@/lib/replier";
import { loadMessageDraft, maySend } from "@/lib/system-messages";
import { plainError } from "@/lib/system-format";

/**
 * The buttons on a message (0089). Nothing leaves by itself: a person
 * presses Copy, WhatsApp or Send. The database checks who may send what
 * and refuses a message with a gap in it.
 */

async function whoAmI() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role, full_name, notify_email").eq("id", user.id).maybeSingle();
  const p = data as { role?: string; full_name?: string | null; notify_email?: string | null } | null;
  if (!p?.role || p.role === "client") return null;
  return { supabase, id: user.id, role: p.role, name: p.full_name?.trim() || null, replyTo: p.notify_email?.trim() || user.email || null };
}

export async function messageDraftAction(clientId: string, messageId: string, stepId: string | null): Promise<{ error: string | null; draft?: MessageDraft }> {
  const me = await whoAmI();
  if (!me) return { error: "Not signed in." };
  try {
    const d = await loadMessageDraft(me.supabase, me, clientId, messageId, stepId);
    return typeof d === "string" ? { error: d } : { error: null, draft: d };
  } catch {
    return { error: "That message couldn’t be opened. Try again." };
  }
}

interface Sent {
  clientId: string;
  messageId: string;
  stepId: string | null;
  channel: MsgChannel;
  subject: string | null;
  body: string;
}

async function record(me: NonNullable<Awaited<ReturnType<typeof whoAmI>>>, s: Sent): Promise<string | null> {
  // The generated types don't know 0089 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (me.supabase as any).rpc("system_message_sent", {
    p_client: s.clientId,
    p_message: s.messageId,
    p_step: s.stepId,
    p_channel: s.channel,
    p_subject: s.subject,
    p_body: s.body,
  });
  return error ? plainError(error.message) : null;
}

/** "Did you send it?" Yes. */
export async function messageSentAction(s: Sent): Promise<{ error: string | null }> {
  const me = await whoAmI();
  if (!me) return { error: "Not signed in." };
  return { error: await record(me, s) };
}

export async function emailMessageAction(s: Sent & { to: string }): Promise<{ error: string | null; sentTo?: string; note?: string }> {
  const me = await whoAmI();
  if (!me) return { error: "Not signed in." };
  if (me.role === "videographer") return { error: "The client lead sends emails." };
  if (!emailIsConfigured()) return { error: "Email isn’t set up in the CRM yet. Copy it into your own email instead." };
  const to = parseRecipients(s.to);
  if (typeof to === "string") return { error: to };
  const subject = s.subject?.trim().slice(0, 200) ?? "";
  const body = s.body.trim().slice(0, 8000);
  if (!subject) return { error: "Add a subject." };
  if (!isReady(body) || !isReady(subject)) return { error: "Fill in the missing details first." };

  // They must be able to see the client and be allowed to send this one, before anything goes out.
  const [{ data: client }, { data: message }] = await Promise.all([
    me.supabase.from("clients").select("id").eq("id", s.clientId).maybeSingle(),
    me.supabase.from("system_messages" as never).select("who").eq("id", s.messageId).maybeSingle(),
  ]);
  const who = (message as { who: Parameters<typeof maySend>[0] } | null)?.who;
  if (!client || !who || !maySend(who, me.role)) return { error: "You can’t send this message to this client." };

  // Some messages can't go right now (a review ask in the middle of a rescue plan, 0095). Asked before it leaves.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: no } = await (me.supabase as any).rpc("message_check", { p_client: s.clientId, p_message: s.messageId, p_text: `${subject} ${body}` });
  if (typeof no === "string") return { error: no };

  const r = await sendEmail({
    to,
    subject,
    text: body,
    footer: `Sent by ${me.name ? `${me.name} at ` : ""}Advatar. Reply to this email to get in touch.`,
    replyTo: me.replyTo ?? undefined,
  });
  if (!r.sent) return { error: r.reason === "failed" ? "The email didn’t send. Check the address and try again." : "Email isn’t set up in the CRM yet." };
  const problem = await record(me, { ...s, channel: "email", subject, body });
  return { error: null, sentTo: to.join(", "), note: problem ? `It was sent, but the record didn’t save: ${problem}` : undefined };
}

export interface Personal {
  needsCeo: string | null;
  notIncluded: NotIncluded[];
  versions: { label: string; subject: string | null; body: string; why: string }[];
}

/** "Make it more personal": the Professional Replier, with its usual checks. */
export async function personaliseAction(input: { clientId: string; channel: MsgChannel; subject: string | null; body: string }): Promise<{ error: string | null; result?: Personal }> {
  const me = await whoAmI();
  if (!me) return { error: "Not signed in." };
  if (!isReady(input.body)) return { error: "Fill in the missing details first, then make it personal." };
  const run = await generateRepliesAction({
    mode: "compose",
    clientId: input.clientId,
    channel: input.channel === "dm" ? "instagram" : input.channel,
    replyingAs: replyingAsFor(me.role),
    extra: "",
    message: `Make this ready-written message more personal to this client. Keep its meaning, its order and roughly its length, and keep every link, name, date, time and number exactly as written. Work in one real detail about them from the CRM information. If the CRM information has no such detail, only smooth the wording. Don't add any new date, price, offer, result or promise. If it asks the client to choose or do something, still ask that.${
      input.channel === "email" ? "\nStart each version with a line \"Subject: …\"." : ""
    }\n\nThe message:\n${input.subject ? `Subject: ${input.subject}\n\n` : ""}${input.body}`.slice(0, 7900),
  });
  if (run.error || !run.run) return { error: run.error ?? "Nothing came back. Try again." };
  const r = run.run.result;
  return {
    error: null,
    result: {
      needsCeo: r.needs_ceo ? r.ceo_reason ?? "Needs the CEO’s decision" : null,
      notIncluded: r.not_included ?? [],
      versions: r.replies.map((v) => {
        const text = bracketsToDetails(v.text);
        const sub = text.match(/^\s*subject:\s*(.+?)\s*\n+/i);
        return { label: v.label, why: v.why, subject: sub?.[1] ?? null, body: sub ? text.slice(sub[0].length).trim() : text };
      }),
    },
  };
}
