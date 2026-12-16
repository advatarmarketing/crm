import Link from "next/link";
import { redirect } from "next/navigation";
import { NewBuild } from "@/components/builder/NewBuild";
import { ceoSession, loadTemplates } from "@/lib/builder/server";

export const dynamic = "force-dynamic";

export default async function NewBuildPage({ searchParams }: { searchParams: { template?: string; client?: string } }) {
  const session = await ceoSession();
  if (!session) redirect("/app");
  const { db } = session;

  const [{ templates, ready }, { data: clients }] = await Promise.all([
    loadTemplates(db),
    db.from("clients").select("id, name, stage").order("name"),
  ]);
  if (!ready) redirect("/app/builder");

  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">New build</h1>
        <Link href="/app/builder" className="btn">
          Back to builds
        </Link>
      </div>
      <NewBuild
        templates={templates}
        clients={(clients ?? []).map((c: { id: string; name: string; stage: string | null }) => ({ id: c.id, name: c.name, stage: c.stage }))}
        startTemplate={searchParams.template ?? null}
        startClient={searchParams.client ?? null}
      />
    </main>
  );
}
