import Link from "next/link";
import { redirect } from "next/navigation";
import { ceoSession } from "@/lib/builder/server";
import { LinkSiteForm } from "@/components/builder/LinkSiteForm";

export const dynamic = "force-dynamic";

/** Builder → Link an existing site (0078). CEO only. */
export default async function LinkSitePage({ searchParams }: { searchParams: { client?: string } }) {
  const session = await ceoSession();
  if (!session) redirect("/app");
  const { data: clients } = await session.db.from("clients").select("id, name").order("name");
  const list = ((clients ?? []) as { id: string; name: string }[]).map((c) => ({ id: c.id, name: c.name }));
  const start = list.some((c) => c.id === searchParams.client) ? searchParams.client! : "";
  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">Link an existing site</h1>
        <Link href="/app/builder" className="btn">
          All builds
        </Link>
      </div>
      <p className="bd-intro">
        For a website or CRM that's already built (by us or anyone else). Linking it gives it its own page here: its visitors and leads come into the CRM, you can
        check it's connected, ask for changes as Claude Code prompts, and give the client a button to it on their portal.
      </p>
      <LinkSiteForm clients={list} startClient={start} />
    </main>
  );
}
