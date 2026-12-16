import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BriefEditor } from "@/components/builder/BriefEditor";
import { builderAiOn } from "@/lib/builder/questions-server";
import { ceoSession, PROJECT_COLUMNS, TEMPLATE_COLUMNS, toProject, toTemplate } from "@/lib/builder/server";
import { loadView, type SiteView } from "@/lib/builder/jobs";
import { missingFor } from "@/lib/builder/config";
import { projectMode } from "@/lib/builder/manual-server";
import { siteUrl } from "@/lib/site-url";
import { LinkedView } from "@/components/builder/LinkedView";

export const dynamic = "force-dynamic";

export default async function BuildPage({ params }: { params: { id: string } }) {
  const session = await ceoSession();
  if (!session) redirect("/app");
  const { db } = session;
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();

  const { data: row } = await db.from("build_projects").select(PROJECT_COLUMNS).eq("id", params.id).maybeSingle();
  if (!row) notFound();
  const project = toProject(row);

  const ids = [project.template_id, project.crm_template_id].filter(Boolean);
  const [{ data: tRows }, { data: client }] = await Promise.all([
    ids.length ? db.from("build_templates").select(TEMPLATE_COLUMNS).in("id", ids) : Promise.resolve({ data: [] }),
    project.client_id ? db.from("clients").select("id, name").eq("id", project.client_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const templates = new Map(((tRows ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), toTemplate(r)]));
  // Before 0076 there's nothing to load: the page still works as the brief.
  const sites: SiteView[] = await loadView(project.id).catch(() => []);
  const { data: dbRows } = ids.length ? await db.from("build_templates").select("id, needs_database").in("id", ids) : { data: [] };
  const needsDb = project.kind !== "website" || ((dbRows ?? []) as { needs_database?: boolean }[]).some((t) => t.needs_database);
  const mode = await projectMode(db, project.id);

  if (mode === "linked") {
    const { data: clients } = await db.from("clients").select("id, name").order("name");
    return (
      <main className="page">
        <div className="page-head">
          <h1 className="page-title page-title-accent">{project.name}</h1>
          <Link href="/app/builder" className="btn">
            All builds
          </Link>
        </div>
        <LinkedView
          project={{ id: project.id, name: project.name, kind: project.kind, status: project.status, clientId: project.client_id }}
          client={client ? { id: client.id, name: client.name } : null}
          clients={((clients ?? []) as { id: string; name: string }[]).map((c) => ({ id: c.id, name: c.name }))}
          sites={sites}
          origin={siteUrl()}
        />
      </main>
    );
  }

  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">{project.name}</h1>
        <Link href="/app/builder" className="btn">
          All builds
        </Link>
      </div>
      <BriefEditor
        project={project}
        template={project.template_id ? templates.get(project.template_id) ?? null : null}
        crmTemplate={project.crm_template_id ? templates.get(project.crm_template_id) ?? null : null}
        client={client ? { id: client.id, name: client.name } : null}
        aiOn={builderAiOn()}
        sites={sites}
        connectMissing={missingFor(needsDb)}
        mode={mode}
        origin={siteUrl()}
      />
    </main>
  );
}
