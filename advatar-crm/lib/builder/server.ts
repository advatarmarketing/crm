import "server-only";
import { createClient } from "@/lib/supabase/server";
import { cleanQuestions, type Brief, type BuildKind, type BuildQuestion, type BuildStatus } from "@/lib/builder/brief";
import type { BuildTemplate } from "@/lib/builder/instruction";

/**
 * Website & CRM Builder (0075): loading, and the CEO-only check every
 * builder page and action makes. The tables are CEO-only at the
 * database level too; this check is what turns "nothing comes back"
 * into a clear redirect or message.
 */

// The builder tables aren't in the generated types; reached as `any`
// so they add nothing to the type-check baseline.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any;

export interface BuildProject {
  id: string;
  client_id: string | null;
  name: string;
  kind: BuildKind;
  template_id: string | null;
  crm_template_id: string | null;
  status: BuildStatus;
  brief: Brief;
  notes: string | null;
  questions: BuildQuestion[];
  plan_summary: string | null;
  readiness: number | null;
  checked_at: string | null;
  live_url: string | null;
  preview_url: string | null;
  created_at: string;
  updated_at: string;
}

export const PROJECT_COLUMNS =
  "id, client_id, name, kind, template_id, crm_template_id, status, brief, notes, questions, plan_summary, readiness, checked_at, live_url, preview_url, created_at, updated_at";

export const TEMPLATE_COLUMNS = "id, kind, name, summary, best_for, source_repo, licence, licence_note, framework, features, preview_url, sort";

/** Missing table (0075 not run) rather than a real failure. */
export function notRunYet(message: string | undefined | null): boolean {
  return !!message && /build_(projects|templates)|relation .* does not exist|schema cache/i.test(message);
}

export async function ceoSession(): Promise<{ db: Db; userId: string } | null> {
  const db = createClient() as Db;
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return null;
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "ceo") return null;
  return { db, userId: user.id };
}

export function toProject(row: Record<string, unknown>): BuildProject {
  return {
    ...(row as unknown as BuildProject),
    brief: row.brief && typeof row.brief === "object" && !Array.isArray(row.brief) ? (row.brief as Brief) : {},
    questions: cleanQuestions(row.questions),
  };
}

export function toTemplate(row: Record<string, unknown>): BuildTemplate {
  return { ...(row as unknown as BuildTemplate), features: Array.isArray(row.features) ? (row.features as string[]) : [] };
}

export async function loadTemplates(db: Db): Promise<{ templates: BuildTemplate[]; ready: boolean }> {
  const { data, error } = await db.from("build_templates").select(TEMPLATE_COLUMNS).eq("active", true).order("sort");
  if (error) return { templates: [], ready: !notRunYet(error.message) };
  return { templates: (data ?? []).map(toTemplate), ready: true };
}
