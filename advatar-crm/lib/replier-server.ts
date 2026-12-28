import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { aiSettings, costOf, logAiCall } from "@/lib/ai-usage";
import { MEETING_KEY_ENV } from "@/lib/onboarding/meeting";
import { loadClientWork } from "@/lib/client-work";
import { REVISION_LABELS, describePackage, describePosting, packageFromRow, type PackageSettings } from "@/lib/packages";
import { loadClientService } from "@/lib/proposals/service";
import { loadService } from "@/lib/client-service";
import { addDays, todayKey } from "@/lib/videos";
import { CHANNELS, REPLYING_AS, type Channel, type Playbook, type ReplierExample, type ReplierMode, type ReplierResult, type ReplyingAs } from "@/lib/replier";

/**
 * Professional Replier: one call to Claude with the CEO's playbook, a
 * few replies the CEO marked as good, and what the CRM knows about the
 * client (package, this month, the next videos and when they're
 * planned to be filmed, the recent portal conversation). It returns the
 * best reply, two other good ones, and whether the message needs the
 * CEO before anyone commits to anything.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const REPLIER_MODEL = "claude-opus-5-5";
export const replierOn = () => Boolean(process.env[MEETING_KEY_ENV]);

const Output = z.object({
  understanding: z.string().describe("One short sentence: what the client is really asking for or feeling."),
  needs_ceo: z.boolean().describe("True if the message touches anything on the needs-the-CEO list, or anything that commits Advatar to something not already agreed."),
  ceo_reason: z.string().nullable().describe("If needs_ceo: in a few words, which decision is the CEO's. Otherwise null."),
  note_to_ceo: z.string().nullable().describe("If needs_ceo: two or three plain sentences for the CEO saying what the client wants and what needs deciding. Otherwise null."),
  replies: z
    .array(
      z.object({
        label: z.string().describe("Two to four words naming the approach, e.g. 'Warm and direct'."),
        text: z.string().describe("The reply, exactly as it would be sent."),
        why: z.string().describe("One short sentence on when this one is the better choice."),
      })
    )
    .describe("Exactly three replies, the best first."),
  check_first: z.array(z.string()).describe("Things the person should check or fill in before sending, e.g. a date in [square brackets]. Empty if none."),
  not_included: z
    .array(
      z.object({
        request: z.string().describe("What the client asked for, in a few words, e.g. 'Approving videos before they're posted'."),
        why: z.string().describe("Why it isn't covered, citing the package, the agreement or the team's notes, e.g. 'Their package is \"We post for them\": no approval step. The agreement says approval isn't included.'"),
      })
    )
    .describe("Everything the client asked for that their package, agreement or the team's notes say isn't included, or that isn't recorded anywhere as included. Empty if everything they asked for is clearly covered."),
});

const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `- ${l.replace(/^[-•*]\s*/, "")}`)
    .join("\n");

/** The stable part of the prompt: changes only when the CEO edits the playbook or examples. */
export function systemPrompt(playbook: Playbook, examples: ReplierExample[]): string {
  const ex = examples
    .slice(0, 12)
    .map((e, i) => `<example index="${i + 1}">\n<client_message>${e.client_message}</client_message>\n<good_reply>${e.reply}</good_reply>${e.note ? `\n<why_it_is_good>${e.note}</why_it_is_good>` : ""}\n</example>`)
    .join("\n");
  return `You write replies to clients for Advatar, a UK short-form video agency. Someone on the Advatar team pastes in a message a client sent them, and you give them the best possible reply to copy and send, plus two other good ones.

What a great reply does:
- It answers what the client actually asked, in the first line, and reassures them where they sound unsure or worried.
- It sounds like a real, capable person at a premium agency: warm, confident, specific, and short enough for the channel.
- It moves things forward with one clear next step, and never leaves the client wondering what happens next.
- It only states facts that are in the CRM information or the playbook below. If a fact the reply needs is not there (a date, a price, a name), the reply either says the team will confirm it, or leaves a short placeholder in [square brackets] that is listed under check_first. Never invent dates, prices, numbers, results or promises.
- Planned dates in the CRM information are Advatar's internal plan. Use them to give a sensible answer ("we're planning to film the week of 8 December"), but don't present one as confirmed unless it says it is.

Check what they pay for before anything else. The CRM information lists the client's package (what is and isn't included), the service they signed up for, their agreement, and notes from the team about this client. The team's notes override everything else. Before writing, check every request in the message against them:
- If something they ask for isn't included, or the CRM doesn't record it as included, list it under not_included and never agree to it. "Sure, we'll do that from now on" to something they haven't paid for is the worst possible reply.
- Instead the replies clarify, politely and without making them feel told off: say what their package does include (for example "we quality-check every video and post it for you"), that the thing they asked for isn't part of their current package, and that it can be added as an extra if they'd like (the team will confirm the details). Don't quote a price unless the CRM gives one.
- If the package isn't set in the CRM, nothing is known to be included: don't agree to any change to how the work is done; say the team will confirm.
- Adding paid work is usually on the needs-the-CEO list; follow it.

Processes come first. Many messages can't just be answered with "sure, I'll get that done": they need the CEO to decide first. If the message touches anything on the needs-the-CEO list, or would commit Advatar to anything that isn't already agreed, set needs_ceo to true. Then every reply must be a holding reply: thank them, show the request has been heard and is being taken seriously, and say when they'll hear back (for example "today" or "shortly"), without agreeing to, refusing, pricing or promising anything. Write note_to_ceo so the CEO can decide in seconds. When in doubt, set needs_ceo to true: a short wait is better than a promise the business has to break.

The three replies should be genuinely different choices (for example: warm and direct, more detailed, shortest), not the same reply reworded. Put the one you'd send first. Write each reply exactly as it would be sent: no subject line unless the channel is email, no notes inside it, no "Hi [name]" if the name is known.

<needs_the_ceo>
${lines(playbook.needs_ceo) || "- Anything about contracts, prices, renewals, refunds, complaints or cancelling"}
</needs_the_ceo>

<house_style>
${lines(playbook.house_style) || "- British English. Warm, confident, short."}
</house_style>

<never_promise>
${lines(playbook.never_promise) || "- Any date, price or result that isn't confirmed"}
</never_promise>

<facts_about_advatar>
${playbook.facts.trim() || "Advatar makes short-form video content: planning, filming, editing and posting."}
</facts_about_advatar>
${ex ? `\nReplies the CEO marked as good, to match in tone and judgement (not to copy word for word):\n<examples>\n${ex}\n</examples>` : ""}`;
}

const CHANNEL_NOTE: Record<Channel, string> = {
  whatsapp: "WhatsApp: short, conversational, line breaks rather than paragraphs, at most one emoji.",
  instagram: "Instagram DM: short and friendly, like WhatsApp.",
  email: "Email: a greeting, a short body and a sign-off with the sender's first name. Still concise.",
  text: "Text message: very short, no emoji.",
  app: "The chat in the client's Advatar app: short and conversational like WhatsApp, at most one emoji.",
};

/** What the package does and doesn't include, spelled out so nothing is assumed. */
function included(p: PackageSettings): string {
  const review =
    p.revisions === "none"
      ? "Approving videos before they're posted: NOT INCLUDED. Advatar quality-checks every video and posts it for them; the client doesn't approve videos first. Approval before posting is a paid extra."
      : p.revisions === "approve"
        ? "Approving videos before they're posted: included (they approve or not), but asking for changes is NOT included."
        : `Approving videos and asking for changes: included${p.revision_rounds ? `, up to ${p.revision_rounds} round${p.revision_rounds === 1 ? "" : "s"} of changes per video (more is NOT included)` : ""}.`;
  return [
    `Package: ${describePackage(p)} (${REVISION_LABELS[p.revisions].title})`,
    "What's included and what isn't:",
    `- Posting: ${describePosting(p)}.`,
    `- ${review}`,
    `- Thumbnails: ${p.thumbnails ? "included" : "NOT INCLUDED"}.`,
    `- Graphics and posters: ${p.graphics ? "included" : "NOT INCLUDED"}.`,
    "- Anything not listed here isn't included unless the agreement or the team's notes say so.",
  ].join("\n");
}

/** What the CRM knows that helps answer: who the client is, their package, this month, what's coming up. */
export async function clientContext(supabase: Db, clientId: string | null): Promise<{ name: string | null; text: string }> {
  if (!clientId) return { name: null, text: "No client chosen: the person may be a new enquiry. Don't assume anything about them." };
  const today = todayKey();
  const [client, pkg, cycle, thread] = await Promise.all([
    supabase.from("clients").select("id, name, stage, service, internal_kind, posting_started_on").eq("id", clientId).maybeSingle(),
    supabase.from("client_packages").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.from("content_cycles").select("number, starts_on, ends_on").eq("client_id", clientId).lte("starts_on", addDays(today, 31)).gte("ends_on", today).order("starts_on").limit(2),
    supabase.from("message_threads").select("id").eq("client_id", clientId).maybeSingle(),
  ]);
  const c = client.data as { name: string | null; stage: string | null; service: string | null; posting_started_on: string | null } | null;
  if (!c) return { name: null, text: "The chosen client couldn't be found." };
  const out: string[] = [`Client: ${c.name ?? "Unnamed"}`];
  if (c.stage) out.push(`Stage: ${c.stage}`);
  if (c.service) out.push(`Service: ${c.service}`);
  let packageKnown = false;
  if (pkg.data) {
    try {
      out.push(included(packageFromRow(pkg.data)));
      packageKnown = true;
    } catch {
      // A package that doesn't parse is left out rather than guessed.
    }
  }
  if (!packageKnown) {
    out.push("Package: NOT SET in the CRM, so nothing is known to be included. Don't agree to any service or change to how the work is done; say the team will confirm.");
  }

  // What they signed up for, and the agreement they accepted.
  try {
    const service = await loadClientService(clientId);
    if (service) {
      const items = service.totals.slides.flatMap((sl) => sl.lines.map((l) => `- ${l.label} (${l.expect ? `${l.sum}, expect ${l.expect}` : l.sum})${l.extra ? " [extra they chose]" : ""}`));
      out.push(`Service they signed up for: ${service.packageName}, ${service.monthly} a month. ${service.planText}\nWhat it covers:\n${items.join("\n")}`);
      const agreement = service.agreement.length > 6000 ? `${service.agreement.slice(0, 6000)}\n[…the rest of the agreement is cut here]` : service.agreement;
      out.push(`<agreement_they_accepted>\n${agreement}\n</agreement_they_accepted>`);
    }
  } catch {
    // No proposal behind this client: the package above is what's known.
  }
  // 0080: the deliverables the team set up for their "Your service" page.
  try {
    const view = await loadService(clientId);
    if (view.origin === "saved" && view.deliverables) {
      const d = view.deliverables;
      const lines = d.sections.flatMap((s) => s.items.map((i) => `- ${s.title}: ${i.label}${i.detail ? ` (${i.detail})` : ""}${i.tag === "extra" ? " [extra]" : i.tag === "one-off" ? " [one-off]" : ""}`));
      out.push(`What we deliver (their "Your service" page, set up by the team): ${d.name}\n${lines.join("\n")}${d.note ? `\nNote: ${d.note}` : ""}`);
    }
  } catch {
    // Before 0080, or nothing set up.
  }

  // The team's notes: they override everything else.
  const { data: notes } = await supabase.from("client_reply_notes").select("notes").eq("client_id", clientId).maybeSingle();
  const teamNotes = (notes as { notes: string } | null)?.notes?.trim();
  if (teamNotes) out.push(`<team_notes_about_this_client>\nThese override anything else here.\n${teamNotes}\n</team_notes_about_this_client>`);
  if (c.posting_started_on) out.push(`Posting with Advatar since: ${c.posting_started_on}`);
  for (const cy of (cycle.data ?? []) as { number: number; starts_on: string; ends_on: string }[]) out.push(`Month ${cy.number}: ${cy.starts_on} to ${cy.ends_on}`);

  try {
    const work = await loadClientWork(supabase, clientId, today);
    const vids = work.videos.slice(0, 10).map((v) => {
      const step = (k: "film" | "edit" | "post") => `${k} ${v.steps[k]?.done ? "done" : `planned by ${v.steps[k]?.due ?? "?"}`}`;
      return `- ${v.label}, going out ${v.publish}${v.pillar ? ` (${v.pillar})` : ""}: ${step("film")}, ${step("edit")}, ${step("post")}`;
    });
    if (vids.length) out.push(`Upcoming videos (Advatar's internal plan, not confirmed with the client):\n${vids.join("\n")}`);
    else out.push("No upcoming videos are planned in the CRM yet.");
  } catch {
    // Work view unavailable before 0053.
  }

  const threadId = (thread.data as { id: string } | null)?.id;
  if (threadId) {
    const { data: msgs } = await supabase.from("messages").select("body, sender_role, created_at").eq("thread_id", threadId).order("created_at", { ascending: false }).limit(10);
    const recent = ((msgs ?? []) as { body: string; sender_role: string | null; created_at: string }[])
      .reverse()
      .map((m) => `- ${m.created_at.slice(0, 10)} ${m.sender_role === "client" ? "Client" : "Advatar"}: ${m.body.replace(/\s+/g, " ").slice(0, 300)}`);
    if (recent.length) out.push(`Recent messages in the client portal chat (oldest first):\n${recent.join("\n")}`);
  }
  return { name: c.name, text: out.join("\n") };
}

/**
 * A new message from scratch (0072): nobody has written, so instead of a
 * client's message there's what the team member wants to say. The same
 * checks apply to what the message would offer or commit to.
 */
function composePrompt(
  input: { context: string; message: string; extra: string | null; senderName: string | null; channel: Channel },
  role: string
): string {
  return `<crm_information>
Today: ${todayKey()}
${input.context}
</crm_information>

<writing>
From: ${input.senderName ? `${input.senderName}, ` : ""}${role} at Advatar
Channel: ${CHANNEL_NOTE[input.channel]}
</writing>
${input.extra ? `\n<from_the_team>\n${input.extra}\n</from_the_team>\n` : ""}
<what_to_write>
${input.message}
</what_to_write>

This time nobody has messaged. The team member wants a new message to send to the client, written from scratch, that does what's in <what_to_write>. Write three versions of that message (the "replies" in your output are the three versions; the best first), each ready to send as it is.

The same rules apply as for replies: state only facts from the CRM information, the playbook or what the team member gave you; for anything missing (a date, a time, a price, a name) leave a short placeholder in [square brackets] and list it under check_first. In "understanding", say in one sentence what the message needs to get across.

Check what the message would offer or agree to against what the client pays for. If it would offer something their package, agreement or the team's notes don't include, leave that offer out of the message, list it under not_included ("request" is what it would have offered) and say why. If what the team member asked for touches the needs-the-CEO list or commits Advatar to something not already agreed, set needs_ceo and write note_to_ceo; still write the three versions as asked, so the CEO can approve one, without making any commitment sound final.

Write the three versions.`;
}

export async function writeReplies(input: {
  playbook: Playbook;
  examples: ReplierExample[];
  context: string;
  message: string;
  extra: string | null;
  replyingAs: ReplyingAs;
  senderName: string | null;
  channel: Channel;
  clientId: string | null;
  /** "compose": nobody has written; `message` is what the team wants to say (0072). */
  mode?: ReplierMode;
}): Promise<{ ok: true; result: ReplierResult; model: string; costUsd: number } | { ok: false; error: string }> {
  if (!replierOn()) return { ok: false, error: "The Professional Replier needs the ANTHROPIC_API_KEY in Vercel’s settings." };
  const role = REPLYING_AS.find((r) => r.id === input.replyingAs)?.label ?? "Advatar";
  const user = input.mode === "compose" ? composePrompt(input, role) : `<crm_information>
Today: ${todayKey()}
${input.context}
</crm_information>

<replying>
From: ${input.senderName ? `${input.senderName}, ` : ""}${role} at Advatar
Channel: ${CHANNEL_NOTE[input.channel]}
</replying>
${input.extra ? `\n<from_the_team>\n${input.extra}\n</from_the_team>\n` : ""}
<client_message>
${input.message}
</client_message>

Write the three replies to this message.`;

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: REPLIER_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(Output) },
      system: [{ type: "text", text: systemPrompt(input.playbook, input.examples), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    const out = response.parsed_output;
    const ok = !!out && response.stop_reason !== "refusal" && response.stop_reason !== "max_tokens";
    await logAiCall({ feature: "replier", model: response.model, usage: response.usage, ok, clientId: input.clientId, error: ok ? null : String(response.stop_reason) });
    if (!ok || !out) return { ok: false, error: "No replies came back that time. Try again, or reword the message slightly." };
    const replies = out.replies
      .map((r) => ({ label: r.label.trim().slice(0, 60) || "Reply", text: r.text.trim(), why: r.why.trim().slice(0, 300) }))
      .filter((r) => r.text)
      .slice(0, 3);
    if (!replies.length) return { ok: false, error: "No replies came back that time. Try again." };
    const s = await aiSettings();
    return {
      ok: true,
      model: response.model,
      costUsd: costOf(s, response.model, response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) * 0.1 + (response.usage.cache_creation_input_tokens ?? 0) * 1.25, response.usage.output_tokens),
      result: {
        understanding: out.understanding.trim(),
        needs_ceo: out.needs_ceo,
        ceo_reason: out.needs_ceo ? out.ceo_reason?.trim() || "Needs your decision" : null,
        note_to_ceo: out.needs_ceo ? out.note_to_ceo?.trim() || null : null,
        replies,
        check_first: out.check_first.map((x) => x.trim()).filter(Boolean).slice(0, 6),
        not_included: out.not_included
          .map((x) => ({ request: x.request.trim().slice(0, 200), why: x.why.trim().slice(0, 400) }))
          .filter((x) => x.request)
          .slice(0, 6),
      },
    };
  } catch (error) {
    await logAiCall({ feature: "replier", model: REPLIER_MODEL, usage: null, ok: false, clientId: input.clientId, error: error instanceof Error ? error.message : "failed" });
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "The ANTHROPIC_API_KEY in Vercel was refused. Check it is copied in full and still active." };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Too many requests just now. Wait a minute and try again." };
    if (error instanceof Anthropic.APIConnectionError) return { ok: false, error: "Couldn’t reach the service. Try again in a moment." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: "It isn’t answering just now. Try again in a moment." };
    return { ok: false, error: "The answer didn’t come through properly that time. Nothing is lost. Try again." }; // cut short, or in the wrong shape
  }
}

export { CHANNELS };
