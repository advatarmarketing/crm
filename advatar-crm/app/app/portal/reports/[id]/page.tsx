import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ReportContent } from "@/lib/performance/read";
import { ReportView } from "@/components/reports/ReportView";
import { ReportButtons } from "@/app/app/clients/[id]/reports/[reportId]/report-buttons";

export const dynamic = "force-dynamic";

/**
 * A performance report the team has sent the client. Row level
 * security (0064) only lets a client read their own, and only once
 * it has been sent; anything else is "not found".
 */
export default async function PortalReportPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/portal/reports/${params.id}`);

  const { data } = await supabase.from("performance_reports").select("id, content, sent_at").eq("id", params.id).maybeSingle();
  const report = data as { id: string; content: ReportContent; sent_at: string | null } | null;
  if (!report || !report.sent_at) notFound();

  const c = report.content;
  return (
    <main className="page-narrow report-page" style={{ maxWidth: 900 }}>
      <div className="report-bar">
        <Link href="/app/portal/content" className="back-link">
          ← Content Hub
        </Link>
        <ReportButtons filename={`${c.clientName} - ${c.range} - performance report`} />
      </div>
      <ReportView content={c} />
    </main>
  );
}
