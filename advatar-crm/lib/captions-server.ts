import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { logAiCall } from "@/lib/ai-usage";
import { MEETING_KEY_ENV } from "@/lib/onboarding/meeting";
import {
  CAPTION_CTAS,
  CAPTION_EMOJIS,
  CAPTION_HASHTAGS,
  CAPTION_LENGTHS,
  CAPTION_MAX,
  CAPTION_PLATFORMS,
  type CaptionOption,
  type CaptionOptions,
} from "@/lib/captions";

/**
 * Caption writer: one call to Claude with what the CRM knows about the
 * video (its script, pillar and the client's brand voice), the team's
 * brief for this caption, and the preset choices (length, hashtags,
 * hook, emojis, call to action, platform). Returns three different
 * captions to choose from.
 */

export const CAPTION_MODEL = "claude-opus-5-5";
export const captionsOn = () => Boolean(process.env[MEETING_KEY_ENV]);

const Output = z.object({
  options: z
    .array(
      z.object({
        angle: z.string().describe("Two to five words naming the angle this caption takes, e.g. 'Behind the scenes' or 'Bold question'."),
        caption: z.string().describe("The full caption, ready to paste, hashtags included at the end if asked for."),
      })
    )
    .describe("Exactly three captions, each taking a clearly different angle."),
});

const SYSTEM = `You write social media captions for videos that Advatar, a video marketing agency, makes and posts for its clients. The captions go out under the client's name, in the client's voice, never Advatar's.

Write three captions for the video you're given. Each takes a clearly different angle (for example: a bold opening question, a behind-the-scenes story, a straight-to-the-point benefit), so the team has a real choice.

Follow the team's brief first: it says what this caption must say or do. Then the format choices you're given (length, hashtags, emojis, call to action, opening line). Use the video's script and the client's brand voice for the facts and the tone. Never invent facts, prices, dates, offers, results or quotes that aren't in the brief or the script. If something you'd want to mention isn't given, leave it out.

Write for the platform named: how people read captions there and what works there. British English spelling. Plain, human and specific; no clichés like "in today's fast-paced world", no "Unlock", "Elevate" or "Dive in". Use line breaks between short lines where it helps reading. Hashtags, when asked for, go together on the last line, relevant to the video and the client, never generic filler like #viral or #fyp unless the brief asks.

Each caption must be under ${CAPTION_MAX} characters.`;

export interface CaptionVideo {
  clientName: string;
  title: string | null;
  pillar: string | null;
  script: { label: string; text: string | null }[];
  brand: { tone: string | null; dos: string | null; donts: string | null } | null;
  /** Captions already written for this client, newest first, for the voice. */
  recent: string[];
}

function describe(o: CaptionOptions): string {
  const rule = <T extends readonly { id: string; rule: string }[]>(list: T, id: string) => list.find((x) => x.id === id)?.rule ?? "";
  return [
    `Platform: ${CAPTION_PLATFORMS.find((p) => p.id === o.platform)?.label ?? "Instagram"}.`,
    `Length: ${rule(CAPTION_LENGTHS, o.length)}`,
    `Opening line: ${o.hooky ? "Hooky. The first line must stop someone scrolling (a bold claim, a surprising fact, a question or a tension) and make them read on. It must work on its own, before the 'more' cut-off." : "A natural, straightforward opening. No clickbait."}`,
    `Hashtags: ${rule(CAPTION_HASHTAGS, o.hashtags)}`,
    `Emojis: ${rule(CAPTION_EMOJIS, o.emojis)}`,
    `Call to action: ${rule(CAPTION_CTAS, o.cta)}`,
  ].join("\n");
}

export async function writeCaptions(input: {
  video: CaptionVideo;
  brief: string;
  options: CaptionOptions;
  clientId: string;
}): Promise<{ ok: true; options: CaptionOption[] } | { ok: false; error: string }> {
  if (!captionsOn()) return { ok: false, error: "The caption writer needs the ANTHROPIC_API_KEY in Vercel’s settings." };

  const v = input.video;
  const script = v.script.filter((s) => s.text?.trim()).map((s) => `${s.label}: ${s.text!.trim()}`);
  const brand = v.brand && (v.brand.tone || v.brand.dos || v.brand.donts)
    ? [v.brand.tone && `Tone of voice: ${v.brand.tone}`, v.brand.dos && `Do: ${v.brand.dos}`, v.brand.donts && `Don't: ${v.brand.donts}`].filter(Boolean).join("\n")
    : null;

  const user = `<client>${v.clientName}</client>
${brand ? `\n<brand_voice>\n${brand}\n</brand_voice>\n` : ""}
<video>
${v.title?.trim() ? `Title: ${v.title.trim()}\n` : ""}${v.pillar ? `Content pillar: ${v.pillar}\n` : ""}${script.length ? script.join("\n") : "No script written for this video."}
</video>
${v.recent.length ? `\n<earlier_captions_for_this_client>\nFor the voice only; don't repeat them.\n${v.recent.map((c) => `---\n${c}`).join("\n")}\n</earlier_captions_for_this_client>\n` : ""}
<format>
${describe(input.options)}
</format>

<brief_from_the_team>
${input.brief.trim() || "No extra brief: work from the video's script."}
</brief_from_the_team>

Write the three captions.`;

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: CAPTION_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Output) },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    const out = response.parsed_output;
    const ok = !!out && response.stop_reason !== "refusal" && response.stop_reason !== "max_tokens";
    await logAiCall({ feature: "caption", model: response.model, usage: response.usage, ok, clientId: input.clientId, error: ok ? null : String(response.stop_reason) });
    if (!ok || !out) return { ok: false, error: "No captions came back that time. Try again, or reword the brief slightly." };
    const options = out.options
      .map((o) => ({ angle: o.angle.trim().slice(0, 60) || "Caption", caption: o.caption.trim().slice(0, CAPTION_MAX) }))
      .filter((o) => o.caption)
      .slice(0, 3);
    if (!options.length) return { ok: false, error: "No captions came back that time. Try again." };
    return { ok: true, options };
  } catch (error) {
    await logAiCall({ feature: "caption", model: CAPTION_MODEL, usage: null, ok: false, clientId: input.clientId, error: error instanceof Error ? error.message : "failed" });
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "The ANTHROPIC_API_KEY in Vercel was refused. Check it is copied in full and still active." };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Too many requests just now. Wait a minute and try again." };
    if (error instanceof Anthropic.APIConnectionError) return { ok: false, error: "Couldn’t reach the service. Try again in a moment." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: "It isn’t answering just now. Try again in a moment." };
    return { ok: false, error: "The answer didn’t come through properly that time. Nothing is lost. Try again." }; // cut short, or in the wrong shape
  }
}
