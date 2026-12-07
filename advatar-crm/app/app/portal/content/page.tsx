import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadDashboard } from "@/lib/social/dashboard";
import { parseRange } from "@/lib/social";
import { SocialDashboard } from "@/components/social/SocialDashboard";

export const dynamic = "force-dynamic";

/**
 * Content Hub: how the client's social media is doing.
 *
 * Followers, likes, comments, posts and their best videos on Facebook,
 * Instagram, TikTok, YouTube, LinkedIn and X, read from the public
 * profiles the team linked, every day at 5pm (scraper/ in the
 * repository), and only for the platforms we post on for this client.
 */
export default async function PortalContentHubPage({
  searchParams,
}: {
  searchParams: { range?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("client_id").eq("id", user.id).single();
  if (!profile?.client_id) return null; // see PortalLayout

  const range = parseRange(searchParams.range);
  const data = await loadDashboard(supabase, profile.client_id, range);
  // Reports the team has sent them (0064). Before that update, or with
  // none sent, nothing shows.
  const { data: sentReports } = await supabase
    .from("performance_reports")
    .select("id, title, sent_at, content->>range")
    .not("sent_at", "is", null)
    .order("sent_at", { ascending: false })
    .limit(12);
  const reports = (sentReports ?? []) as unknown as { id: string; title: string; sent_at: string; range: string | null }[];

  return (
    <main className="page">
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: 34, margin: "0 0 6px" }}>Content Hub</h1>
      <p style={{ fontFamily: "var(--font-body)", fontSize: 14, color: "var(--text-2)", margin: "0 0 22px", maxWidth: "60ch", lineHeight: 1.6 }}>
        How your social media is performing, kept up to date by your team.
      </p>
      {reports.length > 0 && (
        <section id="reports" className="card card-pad portal-reports">
          <h2 className="vm-sub">Your reports</h2>
          <ul>
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={`/app/portal/reports/${r.id}`}>{r.range ? `Performance report: ${r.range}` : r.title}</Link>
                <span>{new Date(r.sent_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SocialDashboard
        data={data}
        clientId={profile.client_id}
        audience="client"
        basePath="/app/portal/content"
        range={range}
      />
    </main>
  );
}
