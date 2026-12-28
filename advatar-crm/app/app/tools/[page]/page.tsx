import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AiHelp } from "@/components/guide/AiHelp";
import { SectionBody, Sections } from "@/components/guide/Sections";
import { SeveralServer } from "@/components/guide/SeveralServer";
import { loadAiDetails } from "@/lib/guide/ai";
import { loadPackagePoints, loadPage } from "@/lib/guide/load";
import { points, type PageKey } from "@/lib/guide/types";

export const dynamic = "force-dynamic";

const PAGES: Record<PageKey, { title: string; line: string }> = {
  basics: { title: "Craft basics", line: "The settings and habits every style is built on, and the check before you send." },
  several: { title: "Running several clients", line: "What to do each week, what comes first, and when you're ready for one more." },
  ai: { title: "AI help", line: "For sit-down videos. We film it well, AI does the slow parts, and a person makes every last decision." },
};

/** The shared pages of the videographer guide (0094). Team only. */
export default async function GuidePage({ params, searchParams = {} }: { params: { page: string }; searchParams?: { client?: string; video?: string } }) {
  const key = params.page as PageKey;
  if (!Object.prototype.hasOwnProperty.call(PAGES, key)) notFound();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const role = (me as { role?: string } | null)?.role ?? "";
  if (!["ceo", "operations_manager", "staff", "videographer"].includes(role)) redirect("/login");
  const canManage = role === "ceo" || role === "operations_manager";
  const sections = await loadPage(supabase, key);

  let body: React.ReactNode;
  if (key === "basics") {
    const { data } = await supabase.from("system_checks").select("text").eq("list", "quality").eq("active", true).order("position");
    const quality = ((data ?? []) as { text: string }[]).map((x) => x.text);
    body = (
      <>
        <Sections page="basics" sections={sections} canManage={canManage} />
        {quality.length > 0 && (
          <section id="quality" className="card card-pad-sm">
            <h2 className="cw-h">The quality check</h2>
            <p className="cw-sub">You tick these each time you send a video or a new version.</p>
            <SectionBody s={{ id: "quality", title: "", type: "steps", items: quality }} />
          </section>
        )}
      </>
    );
  } else if (key === "several") {
    // Names, videos and points only: what a package costs stays with the CEO.
    const ours = sections.some((s) => s.id === "load") ? await loadPackagePoints(createAdminClient()).catch(() => []) : [];
    body = (
      <>
        {!canManage && <SeveralServer supabase={supabase} me={{ id: user.id, role }} full />}
        <Sections
          page="several"
          sections={sections}
          canManage={canManage}
          after={{
            load: ours.length ? (
              <div className="vg-ours">
                <h3 className="cw-h">Our own packages</h3>
                <SectionBody s={{ id: "ours", title: "", type: "table", items: [["Package", "Videos a month", "Load points"], ...ours.map((p) => [p.name, `About ${p.videos}`, points(p.points)])] }} />
                <p className="cw-sub">Plan from these. They&rsquo;re worked out from the videos we really make: 1 point for every 8 a month.</p>
              </div>
            ) : (
              <p className="cw-sub">Your own load is worked out from each client&rsquo;s real package: 1 point for every 8 videos a month.</p>
            ),
          }}
        />
      </>
    );
  } else {
    let clientId = searchParams.client ?? null;
    if (!clientId && /^[0-9a-f-]{36}$/i.test(searchParams.video ?? "")) {
      const { data } = await supabase.from("content_videos").select("client_id").eq("id", searchParams.video!).maybeSingle();
      clientId = (data as { client_id: string } | null)?.client_id ?? null;
    }
    const [{ data: clients }, details] = await Promise.all([
      supabase.from("clients").select("id, name, stage").eq("stage", "active").order("name"),
      clientId && /^[0-9a-f-]{36}$/i.test(clientId) ? loadAiDetails(supabase, clientId) : null,
    ]);
    body = <AiHelp sections={sections} clients={((clients ?? []) as { id: string; name: string | null }[]).map((c) => ({ id: c.id, name: c.name?.trim() || "Untitled client" }))} clientId={details ? clientId : null} details={details ?? {}} canManage={canManage} />;
  }

  return (
    <main className="page page-md">
      <p style={{ margin: "0 0 12px" }}>
        <Link href="/app/tools?stage=styles">← Style guides</Link>
      </p>
      <h1 className="page-title page-title-accent">{PAGES[key].title}</h1>
      <p className="you-intro">{PAGES[key].line}</p>
      {sections.length === 0 && <p className="cw-empty">{canManage ? (key === "ai" ? "These words haven't been added yet." : "Load your guide file on Guide set-up to fill this in.") : "This part of the guide isn't ready yet."}</p>}
      <div className="vg">{body}</div>
    </main>
  );
}
