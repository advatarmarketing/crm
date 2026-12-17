import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionTabs } from "@/components/SectionTabs";
import { TemplateCard } from "@/components/builder/TemplateCard";
import { KIND_LABEL, STATUS_LABEL, missingRequired, unanswered, type BuildStatus } from "@/lib/builder/brief";
import { ceoSession, loadTemplates, notRunYet, PROJECT_COLUMNS, toProject, type BuildProject } from "@/lib/builder/server";
import { SetupPanel } from "@/components/builder/SetupPanel";
import { connections } from "@/lib/builder/config";
import { serviceKey } from "@/lib/seo/google";
import { psiReady } from "@/lib/seo/psi";

export const dynamic = "force-dynamic";

const TONE: Record<BuildStatus, string> = {
  draft: "pill",
  needs_info: "pill pill-warn",
  ready: "pill pill-ok",
  building: "pill pill-info",
  preview: "pill pill-info",
  live: "pill pill-ok",
  failed: "pill pill-danger",
  archived: "pill",
};

/**
 * Website & CRM Builder (0075). CEO only: middleware lets every
 * management login into /app, so the page checks the role itself.
 */
export default async function BuilderPage({ searchParams }: { searchParams: { tab?: string } }) {
  const session = await ceoSession();
  if (!session) redirect("/app");
  const { db } = session;

  const [{ templates, ready }, { data: rows, error }, { data: clients }] = await Promise.all([
    loadTemplates(db),
    db.from("build_projects").select(PROJECT_COLUMNS).order("updated_at", { ascending: false }),
    db.from("clients").select("id, name"),
  ]);
  const missingTable = !ready || notRunYet(error?.message);
  const projects: BuildProject[] = ((rows ?? []) as Record<string, unknown>[]).map(toProject);
  const clientName = new Map<string, string>((clients ?? []).map((c: { id: string; name: string }) => [c.id, c.name]));
  const templateName = new Map(templates.map((t) => [t.id, t.name]));
  const current = projects.filter((p) => p.status !== "archived");
  // Builder → Setup (0076). Before 0076 runs, the tab says so.
  const { data: settings, error: settingsError } = await db.from("builder_settings").select("agent_id, budget_usd").eq("id", true).maybeSingle();
  const conns = connections();
  const setupGaps = conns.filter((c) => !c.ready && !c.optional).length;
  const archived = projects.filter((p) => p.status === "archived");
  // How each was made (0078): automatic, with Claude Code, or a linked site.
  const { data: modeRows } = await db.from("build_projects").select("id, mode");
  const modeOf = new Map<string, string>(((modeRows ?? []) as { id: string; mode: string }[]).map((r) => [r.id, r.mode]));

  const card = (p: BuildProject) => {
    const missing = missingRequired(p.kind, p.brief).length;
    const open = unanswered(p.questions).length;
    const mode = modeOf.get(p.id) ?? "auto";
    const next =
      mode === "linked" && p.status === "live"
        ? p.live_url
          ? p.live_url.replace(/^https?:\/\//, "")
          : "Linked site"
        : p.status === "building" && mode === "manual"
          ? "Building with Claude Code"
          : p.status === "building"
        ? "Building now"
        : p.status === "preview"
          ? "Preview ready to check and publish"
          : p.status === "live"
            ? "Live"
            : p.status === "failed"
              ? "Stopped: open it to try again"
              : p.status === "ready"
        ? "Ready to build"
        : missing
          ? `${missing} needed ${missing === 1 ? "box" : "boxes"} to fill`
          : open
            ? `${open} ${open === 1 ? "question" : "questions"} to answer`
            : "Ask the builder what else it needs";
    return (
      <Link key={p.id} href={`/app/builder/${p.id}`} className="card card-link bd-proj">
        <div className="bd-proj-top">
          <span className={TONE[p.status]}>{STATUS_LABEL[p.status]}</span>
          <span className="bd-proj-kind">
            {KIND_LABEL[p.kind]}
            {mode === "linked" ? " · linked" : mode === "manual" ? " · Claude Code" : ""}
          </span>
        </div>
        <h3>{p.name}</h3>
        <p className="bd-proj-meta">
          {p.client_id ? clientName.get(p.client_id) ?? "Client" : "No client yet"}
          {p.template_id && ` · ${templateName.get(p.template_id) ?? "Template"}`}
          {p.crm_template_id && ` + ${templateName.get(p.crm_template_id) ?? "CRM"}`}
        </p>
        {p.readiness !== null && (
          <div className="bd-meter" aria-label={`Brief ${p.readiness}% ready`}>
            <span style={{ width: `${p.readiness}%` }} />
          </div>
        )}
        <p className="bd-proj-next">{p.status === "archived" ? "Archived" : next}</p>
      </Link>
    );
  };

  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">Builder</h1>
        {!missingTable && (
          <div className="bd-head-actions">
            <Link href="/app/builder/link" className="btn">
              Link an existing site
            </Link>
            <Link href="/app/builder/new" className="btn btn-primary">
              New build
            </Link>
          </div>
        )}
      </div>
      <p className="bd-intro">
        Websites and CRMs for clients. Pick a template, fill in the brief, and the builder tells you what else it needs. Then build it with Claude Code
        (step by step, with a ready prompt) or automatically. Sites built elsewhere can be linked too. Only you can see this.
      </p>

      {missingTable ? (
        <div className="card card-pad bd-empty">
          <h2>One step first</h2>
          <p>
            Run migration <b>0075</b> in Supabase (the SQL editor), then refresh this page.
          </p>
        </div>
      ) : (
        <SectionTabs
          start={searchParams.tab ?? null}
          tabs={[
            {
              key: "builds",
              label: current.length ? `Builds · ${current.length}` : "Builds",
              content: (
                <>
                  {current.length === 0 ? (
                    <div className="card card-pad bd-empty">
                      <h2>No builds yet</h2>
                      <p>Start with a template: website, CRM, or both.</p>
                      <Link href="/app/builder/new" className="btn btn-primary">
                        New build
                      </Link>
                    </div>
                  ) : (
                    <div className="card-grid">{current.map(card)}</div>
                  )}
                  {archived.length > 0 && (
                    <details className="bd-archived">
                      <summary>Archived · {archived.length}</summary>
                      <div className="card-grid">{archived.map(card)}</div>
                    </details>
                  )}
                </>
              ),
            },
            {
              key: "setup",
              label: setupGaps ? `Setup · ${setupGaps}` : "Setup",
              blurb: "The accounts the builder uses to build and host sites. A one-time job.",
              content: (
                <SetupPanel
                  conns={conns.map((c) => ({ key: c.key, label: c.label, ready: c.ready, needs: c.needs, why: c.why, optional: c.optional }))}
                  agentReady={!!settings?.agent_id}
                  budget={Number(settings?.budget_usd ?? 15)}
                  tablesReady={!settingsError}
                  google={{ email: serviceKey().key?.email ?? null, keyProblem: serviceKey().problem, psiReady: psiReady() }}
                />
              ),
            },
            {
              key: "templates",
              label: `Templates · ${templates.length}`,
              blurb: "Free, top-quality templates whose licences allow client work. Each one was checked before it was added.",
              content: (
                <div className="bd-gallery">
                  {templates.map((t) => (
                    <TemplateCard
                      key={t.id}
                      t={t}
                      action={
                        <Link href={`/app/builder/new?template=${t.id}`} className="btn btn-primary">
                          Use this
                        </Link>
                      }
                    />
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}
    </main>
  );
}
