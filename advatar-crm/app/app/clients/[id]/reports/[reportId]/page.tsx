import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ReportContent } from "@/lib/performance/read";
import { ReportButtons } from "./report-buttons";
import { ReportView } from "@/components/reports/ReportView";
import { honestLines } from "@/lib/performance/honest";
import { ReportTools } from "./ReportTools";

export const dynamic = "force-dynamic";

/**
 * One saved performance report, laid out to be read, printed, saved
 * as a PDF, or opened in Word. Headings, paragraphs, lists and plain
 * tables only, so it comes out the same in all four.
 *
 * Row level security (0046) decides who can open it: management and
 * the staff assigned to the client. Above it, the team can change its
 * wording and send it to the client (0064).
 */
export default async function ReportPage({ params }: { params: { id: string; reportId: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const pick = (cols: string) => supabase.from("performance_reports").select(cols).eq("id", params.reportId).eq("client_id", params.id).maybeSingle();
  // sent_at and edited_at come with 0064; before it, the report still opens.
  let { data, error } = await pick("id, client_id, title, content, created_at, sent_at, sent_to, edited_at, auto, checked_at");
  if (error) ({ data, error } = await pick("id, client_id, title, content, created_at, sent_at, sent_to, edited_at"));
  if (error) ({ data, error } = await pick("id, client_id, title, content, created_at"));
  if (!data) notFound();

  const report = data as unknown as {
    id: string;
    client_id: string;
    title: string;
    content: ReportContent;
    created_at: string;
    sent_at?: string | null;
    sent_to?: string | null;
    edited_at?: string | null;
    auto?: boolean;
    checked_at?: string | null;
  };
  const c = report.content;
  return (
    <main className="page-narrow report-page" style={{ maxWidth: 900 }}>
      <div className="report-bar">
        <Link href={`/app/clients/${report.client_id}?tab=performance`} className="back-link">
          ← Performance
        </Link>
        <ReportButtons filename={`${c.clientName} - ${c.range} - performance report`} />
      </div>

      <ReportTools
        reportId={report.id}
        analysis={c.analysis}
        sent={report.sent_at ? { at: report.sent_at, to: report.sent_to ?? null } : null}
        edited={report.edited_at ?? null}
        lines={c.lines ?? null}
        toCheck={Boolean(report.auto) && !report.checked_at}
        honest={honestLines(c)}
      />

      <ReportView content={c} internal />
    </main>
  );
}
