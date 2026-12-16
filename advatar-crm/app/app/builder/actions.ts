"use server";

import { revalidatePath } from "next/cache";
import {
  cleanBrief,
  cleanQuestions,
  missingRequired,
  statusAfter,
  unanswered,
  type Brief,
  type BuildKind,
  type BuildQuestion,
  type BuildStatus,
} from "@/lib/builder/brief";
import type { BuildTemplate } from "@/lib/builder/instruction";
import { askWhatElse, builderAiOn } from "@/lib/builder/questions-server";
import { ceoSession, notRunYet, PROJECT_COLUMNS, TEMPLATE_COLUMNS, toProject, toTemplate, type BuildProject, type Db } from "@/lib/builder/server";

const KINDS: BuildKind[] = ["website", "crm", "both"];
const NOT_RUN = "Run migration 0075 in Supabase first (see WHICH_MIGRATIONS.sql).";
const CEO_ONLY = "Only the CEO can use the builder.";

/** Does this template suit this kind of build (as the main or the CRM template)? */
function suits(templateKind: BuildKind, buildKind: BuildKind, role: "main" | "crm"): boolean {
  if (role === "crm") return buildKind === "both" && templateKind === "crm";
  if (buildKind === "website") return templateKind === "website" || templateKind === "both";
  if (buildKind === "crm") return templateKind === "crm" || templateKind === "both";
  return true; // "both": a website or both-in-one template (plus a CRM one if it's a website template)
}

async function prefill(db: Db, clientId: string | null): Promise<Brief> {
  if (!clientId) return {};
  const [{ data: client }, { data: kit }] = await Promise.all([
    db.from("clients").select("name, contact_email, contact_phone").eq("id", clientId).maybeSingle(),
    db.from("client_brand_kits").select("colours, fonts, logo_urls, tone_of_voice").eq("client_id", clientId).maybeSingle(),
  ]);
  const brief: Brief = {};
  if (client?.name) brief.business_name = String(client.name);
  if (client?.contact_email) brief.email = String(client.contact_email);
  if (client?.contact_phone) brief.phone = String(client.contact_phone);
  if (kit) {
    if (Array.isArray(kit.colours) && kit.colours.length) brief.colours = kit.colours.join(", ");
    if (Array.isArray(kit.fonts) && kit.fonts.length) brief.fonts = kit.fonts.join(", ");
    if (Array.isArray(kit.logo_urls) && kit.logo_urls[0]) brief.logo = String(kit.logo_urls[0]);
    if (kit.tone_of_voice) brief.tone = String(kit.tone_of_voice);
  }
  return brief;
}

export async function createBuild(input: {
  kind: string;
  templateId: string;
  crmTemplateId?: string | null;
  clientId?: string | null;
  name: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const session = await ceoSession();
  if (!session) return { ok: false, error: CEO_ONLY };
  const { db } = session;

  const kind = input.kind as BuildKind;
  if (!KINDS.includes(kind)) return { ok: false, error: "Pick what you're building." };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Give the build a name." };

  const ids = [input.templateId, input.crmTemplateId].filter((x): x is string => !!x);
  const { data: rows, error: tErr } = await db.from("build_templates").select(TEMPLATE_COLUMNS).in("id", ids).eq("active", true);
  if (tErr) return { ok: false, error: notRunYet(tErr.message) ? NOT_RUN : "Couldn’t load the templates." };
  const byId = new Map<string, BuildTemplate>(((rows ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), toTemplate(r)]));
  const main = byId.get(input.templateId);
  const crm = input.crmTemplateId ? byId.get(input.crmTemplateId) : undefined;
  if (!main || !suits(main.kind, kind, "main")) return { ok: false, error: "That template doesn't suit this kind of build." };
  if (input.crmTemplateId && (!crm || !suits(crm.kind, kind, "crm"))) return { ok: false, error: "Pick a CRM template for the CRM part." };
  if (kind === "both" && main.kind === "website" && !crm) return { ok: false, error: "Pick a CRM template too, or a template that has both." };
  if (kind === "both" && main.kind === "crm") return { ok: false, error: "Pick the website template first." };

  let clientId: string | null = null;
  if (input.clientId) {
    const { data: client } = await db.from("clients").select("id").eq("id", input.clientId).maybeSingle();
    if (!client) return { ok: false, error: "That client wasn't found." };
    clientId = client.id;
  }

  const brief = cleanBrief(kind, await prefill(db, clientId));
  const { data, error } = await db
    .from("build_projects")
    .insert({ name, kind, template_id: main.id, crm_template_id: crm?.id ?? null, client_id: clientId, brief, status: "draft" })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: notRunYet(error?.message) ? NOT_RUN : "Couldn’t create the build." };
  revalidatePath("/app/builder");
  return { ok: true, id: data.id };
}

interface BriefSave {
  name: string;
  brief: unknown;
  notes: string;
  /** Answers by question id. Only answers are taken from the browser, never the questions. */
  answers: Record<string, string>;
}

async function loadOwn(db: Db, id: string): Promise<BuildProject | null> {
  const { data } = await db.from("build_projects").select(PROJECT_COLUMNS).eq("id", id).maybeSingle();
  return data ? toProject(data) : null;
}

function merge(project: BuildProject, input: BriefSave) {
  const brief = cleanBrief(project.kind, input.brief);
  const questions: BuildQuestion[] = project.questions.map((q) => ({
    ...q,
    answer: typeof input.answers?.[q.id] === "string" ? input.answers[q.id].slice(0, 2000) : q.answer,
  }));
  const notes = (input.notes ?? "").slice(0, 8000).trim() || null;
  const name = (input.name ?? "").trim().slice(0, 120) || project.name;
  return { brief, questions, notes, name };
}

function checkedOrNoAi(project: { checked_at: string | null }) {
  return !!project.checked_at || !builderAiOn();
}

export type SaveResult =
  | { ok: true; status: BuildStatus; missing: string[]; unanswered: number; savedAt: string }
  | { ok: false; error: string };

export async function saveBuild(id: string, input: BriefSave): Promise<SaveResult> {
  const session = await ceoSession();
  if (!session) return { ok: false, error: CEO_ONLY };
  const project = await loadOwn(session.db, id);
  if (!project) return { ok: false, error: "That build wasn't found." };

  const m = merge(project, input);
  const status = statusAfter(project.kind, m.brief, m.questions, checkedOrNoAi(project), project.status);
  const { error } = await session.db
    .from("build_projects")
    .update({ name: m.name, brief: m.brief, notes: m.notes, questions: m.questions, status })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn’t save. Try again." };
  revalidatePath("/app/builder");
  return { ok: true, status, missing: missingRequired(project.kind, m.brief), unanswered: unanswered(m.questions).length, savedAt: new Date().toISOString() };
}

export type CheckResult =
  | { ok: true; status: BuildStatus; questions: BuildQuestion[]; summary: string; readiness: number; missing: string[] }
  | { ok: false; error: string };

/** Saves, then asks the builder what else it needs to know. */
export async function checkBuild(id: string, input: BriefSave): Promise<CheckResult> {
  const session = await ceoSession();
  if (!session) return { ok: false, error: CEO_ONLY };
  const { db } = session;
  const project = await loadOwn(db, id);
  if (!project) return { ok: false, error: "That build wasn't found." };

  const m = merge(project, input);
  const ids = [project.template_id, project.crm_template_id].filter(Boolean);
  const [{ data: tRows }, { data: client }] = await Promise.all([
    ids.length ? db.from("build_templates").select(TEMPLATE_COLUMNS).in("id", ids) : Promise.resolve({ data: [] }),
    project.client_id ? db.from("clients").select("name").eq("id", project.client_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const templates = new Map(((tRows ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), toTemplate(r)]));

  const result = await askWhatElse({
    name: m.name,
    kind: project.kind,
    clientName: client?.name ?? null,
    template: project.template_id ? templates.get(project.template_id) ?? null : null,
    crmTemplate: project.crm_template_id ? templates.get(project.crm_template_id) ?? null : null,
    brief: m.brief,
    notes: m.notes,
    questions: m.questions,
    planSummary: project.plan_summary,
    clientId: project.client_id,
  });

  if (!result.ok) {
    // Keep what was typed even when the check fails.
    await db.from("build_projects").update({ name: m.name, brief: m.brief, notes: m.notes, questions: m.questions }).eq("id", id);
    return result;
  }

  // Earlier answered questions stay; earlier unanswered ones are replaced
  // by the new list (the check saw the brief as it is now).
  const kept = m.questions.filter((q) => q.answer.trim());
  let n = kept.reduce((max, q) => Math.max(max, Number(q.id.replace(/\D/g, "")) || 0), 0);
  const fresh: BuildQuestion[] = result.questions.map((q) => ({ ...q, id: `q${++n}`, answer: "" }));
  const questions = cleanQuestions([...kept, ...fresh]);
  const status = statusAfter(project.kind, m.brief, questions, true, project.status);

  const { error } = await db
    .from("build_projects")
    .update({
      name: m.name,
      brief: m.brief,
      notes: m.notes,
      questions,
      plan_summary: result.summary,
      readiness: result.readiness,
      checked_at: new Date().toISOString(),
      status,
    })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn’t save the questions. Try again." };
  revalidatePath("/app/builder");
  return { ok: true, status, questions, summary: result.summary, readiness: result.readiness, missing: missingRequired(project.kind, m.brief) };
}

export async function archiveBuild(id: string, archived: boolean): Promise<{ ok: true; status: BuildStatus } | { ok: false; error: string }> {
  const session = await ceoSession();
  if (!session) return { ok: false, error: CEO_ONLY };
  const project = await loadOwn(session.db, id);
  if (!project) return { ok: false, error: "That build wasn't found." };
  if (!archived && project.status !== "archived") return { ok: true, status: project.status };
  // Brought back: a site that's live (or being built) goes back to that,
  // not to the brief.
  const { data: siteRows } = archived ? { data: [] } : await session.db.from("build_sites").select("live_url, preview_url").eq("project_id", id);
  const parts = (siteRows ?? []) as { live_url: string | null; preview_url: string | null }[];
  const status: BuildStatus = archived
    ? "archived"
    : parts.some((p) => p.live_url)
      ? "live"
      : parts.some((p) => p.preview_url)
        ? "preview"
        : parts.length
          ? "building"
          : statusAfter(project.kind, project.brief, project.questions, checkedOrNoAi(project), "draft");
  const { error } = await session.db.from("build_projects").update({ status }).eq("id", id);
  if (error) return { ok: false, error: "Couldn’t update it. Try again." };
  revalidatePath("/app/builder");
  return { ok: true, status };
}

export async function deleteBuild(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await ceoSession();
  if (!session) return { ok: false, error: CEO_ONLY };
  const project = await loadOwn(session.db, id);
  if (!project) return { ok: false, error: "That build wasn't found." };
  // Manual and linked builds made nothing on GitHub or Vercel themselves,
  // so deleting one only removes it from here (0078).
  const { data: modeRow } = await session.db.from("build_projects").select("mode").eq("id", id).maybeSingle();
  const handMade = modeRow?.mode === "manual" || modeRow?.mode === "linked";
  if (!handMade && (project.status === "live" || project.status === "building")) return { ok: false, error: "A live or building site can't be deleted from here. Archive it instead." };
  const { data: sites } = await session.db.from("build_sites").select("repo_full_name").eq("project_id", id);
  if ((sites ?? []).some((s: { repo_full_name: string | null }) => s.repo_full_name)) {
    return { ok: false, error: "This build already has its code on GitHub and hosting on Vercel. Archive it instead, or delete those there first." };
  }
  const { error } = await session.db.from("build_projects").delete().eq("id", id);
  if (error) return { ok: false, error: "Couldn’t delete it. Try again." };
  revalidatePath("/app/builder");
  return { ok: true };
}
