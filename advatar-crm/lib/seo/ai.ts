import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAiCall } from "@/lib/ai-usage";
import { actions } from "@/lib/seo/score";
import { visibilityFor, type AiSummary, type AuditRow, type SeoSite } from "@/lib/seo/server";

/**
 * The optional monthly AI summary (off unless switched on per site):
 * the latest audit and Google's numbers turned into three plain-English
 * priorities. Logged to AI spend under "SEO".
 */

export const SEO_MODEL = "claude-opus-5-5";

const Output = z.object({
  priorities: z
    .array(
      z.object({
        title: z.string().describe("Short headline, under 70 characters, plain English"),
        why: z.string().describe("One or two sentences on why it matters for this business"),
        how: z.string().describe("One or two sentences on what to do"),
      })
    )
    .describe("Exactly three priorities, most valuable first"),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function summarise(site: SeoSite, audit: AuditRow): Promise<{ ok: true; summary: AiSummary } | { ok: false; error: string }> {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "Add ANTHROPIC_API_KEY in Vercel first." };
  const db = createAdminClient() as Db;
  const vis = await visibilityFor(db, site);
  const { data: top } = await db.rpc("search_top", { p_site: site.id, p_dim: "query", p_from: new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10), p_to: new Date().toISOString().slice(0, 10), p_limit: 25 });
  const todo = actions(audit).slice(0, 12).map((a) => ({ fix: a.title, points: a.gain, effort: a.effort, detail: a.detail }));
  const facts = {
    business: site.clientName,
    website: site.url,
    score: audit.score,
    parts: audit.parts.filter((p) => p.measured).map((p) => ({ part: p.label, earned: p.earned, out_of: p.max })),
    ways_to_increase: todo,
    google_last_28_days: vis ? { clicks: vis.clicksNow, clicks_28_days_before: vis.clicksBefore, impressions: vis.imprNow, impressions_before: vis.imprBefore, average_position: vis.position } : "Search Console not connected",
    top_search_terms: ((top ?? []) as { key: string; clicks: number; impressions: number; avg_position: number | null }[]).map((t) => ({ term: t.key, clicks: Number(t.clicks), impressions: Number(t.impressions), position: t.avg_position })),
  };
  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: SEO_MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Output) },
      system:
        "You are the SEO lead at Advatar, a UK marketing agency. You write for the agency's CEO, who is not technical. From a client website's audit and Google Search data, choose the three changes that would bring the business the most extra customers from Google this month. Be specific to this business and its search terms. UK English, plain words, no jargon (say 'page title', not 'title tag'). Never invent numbers that aren't in the data.",
      messages: [{ role: "user", content: `<audit_and_search_data>\n${JSON.stringify(facts, null, 1)}\n</audit_and_search_data>\n\nGive the three priorities.` }],
    });
    const out = response.parsed_output;
    const ok = !!out && out.priorities.length > 0 && response.stop_reason !== "refusal";
    await logAiCall({ feature: "seo", model: response.model, usage: response.usage, ok, clientId: site.clientId, error: ok ? null : String(response.stop_reason) });
    if (!ok || !out) return { ok: false, error: "No summary came back that time." };
    const summary: AiSummary = {
      model: response.model,
      priorities: out.priorities.slice(0, 3).map((p) => ({ title: p.title.trim().slice(0, 120), why: p.why.trim().slice(0, 500), how: p.how.trim().slice(0, 500) })),
    };
    await db.from("seo_audits").update({ ai_summary: summary, ai_at: new Date().toISOString() }).eq("id", audit.id);
    return { ok: true, summary };
  } catch (error) {
    await logAiCall({ feature: "seo", model: SEO_MODEL, usage: null, ok: false, clientId: site.clientId, error: error instanceof Error ? error.message : "failed" });
    return { ok: false, error: "The AI summary couldn't be made just now. Try again later." };
  }
}
