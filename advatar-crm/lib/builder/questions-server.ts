import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { logAiCall } from "@/lib/ai-usage";
import { MEETING_KEY_ENV } from "@/lib/onboarding/meeting";
import { buildInstruction, type InstructionInput } from "@/lib/builder/instruction";
import type { BuildQuestion } from "@/lib/builder/brief";

/**
 * "What else do you need to know?": one call to Claude with the brief
 * and the template(s). It returns the questions that still need an
 * answer before a great site/CRM can be built, a readiness score and a
 * short summary of what will be built.
 */

export const BUILDER_MODEL = "claude-opus-5-5";
export const builderAiOn = () => Boolean(process.env[MEETING_KEY_ENV]);

const Output = z.object({
  summary: z.string().describe("Two or three plain-English sentences: what will be built, for whom, and the main thing it must achieve."),
  readiness: z.number().describe("0 to 100: how ready this brief is to build something excellent without guessing."),
  questions: z
    .array(
      z.object({
        question: z.string().describe("One short, specific question in plain English, as you'd ask a busy business owner."),
        why: z.string().describe("Half a sentence: what this changes in the build."),
        type: z.enum(["text", "choice"]),
        choices: z.array(z.string()).describe("For type choice: 2 to 5 short options. Empty for text."),
      })
    )
    .describe("Only what is genuinely missing, most important first. At most 8. Empty if nothing important is missing."),
});

const SYSTEM = `You are the project lead at Advatar, a UK marketing agency that builds websites and CRMs for its clients from proven open-source templates.

You read a build brief and decide what is still missing before the build team can make something excellent without guessing.

Ask only about things that change the result: content the site needs (services, prices, proof, photos), how leads should be handled, who uses the CRM and what they see, legal must-haves (privacy policy owner, company number for UK businesses taking payments), booking and payment details, domain and email.

Do not ask:
- about technology, hosting, frameworks or code: Advatar decides those;
- anything the brief or earlier answers already cover, even partly;
- vague questions ("anything else?"), or several questions joined into one.

Write for a non-technical business owner: short, specific, friendly British English. Prefer a choice question when there are a few obvious answers.

Readiness: 90+ means build now; 60-89 means buildable but some guessing; under 60 means key content is missing.`;

export async function askWhatElse(input: InstructionInput & { clientId: string | null }): Promise<
  { ok: true; summary: string; readiness: number; questions: Omit<BuildQuestion, "id" | "answer">[] } | { ok: false; error: string }
> {
  if (!builderAiOn()) return { ok: false, error: "The builder needs the ANTHROPIC_API_KEY in Vercel’s settings." };

  const earlier = input.questions.filter((q) => q.answer.trim());
  const user = `<template_and_brief>
${buildInstruction({ ...input, questions: earlier, planSummary: null })}
</template_and_brief>
${input.template ? `\n<template_features>\n${input.template.name}: ${input.template.summary} Features: ${input.template.features.join(", ")}.${input.crmTemplate ? `\n${input.crmTemplate.name}: ${input.crmTemplate.summary} Features: ${input.crmTemplate.features.join(", ")}.` : ""}\n</template_features>\n` : ""}
What still needs answering before this can be built well?`;

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: BUILDER_MODEL,
      max_tokens: 6000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(Output) },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    const out = response.parsed_output;
    const ok = !!out && response.stop_reason !== "refusal" && response.stop_reason !== "max_tokens";
    await logAiCall({ feature: "builder", model: response.model, usage: response.usage, ok, clientId: input.clientId, error: ok ? null : String(response.stop_reason) });
    if (!ok || !out) return { ok: false, error: "Nothing came back that time. Try again in a moment." };
    return {
      ok: true,
      summary: out.summary.trim().slice(0, 1200),
      readiness: Math.max(0, Math.min(100, Math.round(Number(out.readiness) || 0))),
      questions: out.questions.slice(0, 8).map((q) => ({
        question: q.question.trim().slice(0, 300),
        why: q.why.trim().slice(0, 300),
        type: q.type === "choice" && q.choices.filter((c) => c.trim()).length >= 2 ? "choice" : "text",
        choices: q.type === "choice" ? q.choices.map((c) => c.trim().slice(0, 120)).filter(Boolean).slice(0, 5) : [],
      })),
    };
  } catch (error) {
    await logAiCall({ feature: "builder", model: BUILDER_MODEL, usage: null, ok: false, clientId: input.clientId, error: error instanceof Error ? error.message : "failed" });
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "The ANTHROPIC_API_KEY in Vercel was refused. Check it is copied in full and still active." };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Too many requests just now. Wait a minute and try again." };
    if (error instanceof Anthropic.APIConnectionError) return { ok: false, error: "Couldn’t reach the service. Try again in a moment." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: "It isn’t answering just now. Try again in a moment." };
    return { ok: false, error: "The answer didn’t come through properly that time. Nothing is lost. Try again." }; // cut short, or in the wrong shape
  }
}
