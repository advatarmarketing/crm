"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { emailIsConfigured, sendEmail } from "@/lib/email";
import { clientEmails, parseRecipients } from "@/lib/client-emails";
import { requestOrigin } from "@/lib/proposals/origin";
import { compact, percent } from "@/lib/performance";
import { honestLines } from "@/lib/performance/honest";
import type { Analysis, ReportContent } from "@/lib/performance/read";

/**
 * A performance report after it is made: the team can change its
 * words, then send it to the client. Sending is always a deliberate
 * step (the page asks to confirm), puts the report in the client's
 * portal (0064) and, when email is set up, emails it to them.
 */

export interface ReportResult {
  error: string | null;
}

const NEEDS_0064 = "Sending reports isn’t switched on yet: database update 0064 still needs running.";

function missing0064(message: string, code?: string) {
  return code === "42703" || code === "PGRST204" || /sent_at|sent_to|sent_by|edited_at/.test(message);
}

async function signedInTeam() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, error: "Not signed in." };
  const { data: me } = await supabase.from("profiles").select("role, full_name, notify_email").eq("id", user.id).maybeSingle();
  const p = me as { role?: string; full_name?: string | null; notify_email?: string | null } | null;
  if (!p?.role || !["ceo", "operations_manager", "staff"].includes(p.role)) return { supabase, user: null, error: "Only the team can do that." };
  return { supabase, user, error: null, name: p.full_name?.trim() || null, replyTo: p.notify_email?.trim() || user.email || null };
}

const clean = (t: unknown, max: number) => (typeof t === "string" ? t.replace(/\r/g, "").trim().slice(0, max) : "");
const cleanList = (l: unknown) =>
  (Array.isArray(l) ? l : [])
    .map((x) => clean(x, 600))
    .filter(Boolean)
    .slice(0, 20);

/** Saves the words of a report: the headline, the summary and the four lists. */
export async function updateReportTextAction(reportId: string, analysis: Analysis): Promise<ReportResult> {
  const who = await signedInTeam();
  if (!who.user) return { error: who.error };
  const next: Analysis = {
    headline: clean(analysis.headline, 200),
    overview: clean(analysis.overview, 5000),
    worked: cleanList(analysis.worked),
    improve: cleanList(analysis.improve),
    tested: cleanList(analysis.tested),
    next: cleanList(analysis.next),
  };
  if (!next.headline) return { error: "Add a headline." };

  const { data: row } = await who.supabase.from("performance_reports").select("id, client_id, content").eq("id", reportId).maybeSingle();
  const r = row as { id: string; client_id: string; content: ReportContent } | null;
  if (!r) return { error: "That report isn’t there, or you can’t change it." };

  const content: ReportContent = { ...r.content, analysis: next };
  let { data, error } = await who.supabase
    .from("performance_reports")
    .update({ content, edited_at: new Date().toISOString() } as never)
    .eq("id", reportId)
    .select("id");
  // Before 0064 there's nowhere to say it was edited; the words still save.
  if (error && missing0064(error.message, error.code)) {
    ({ data, error } = await who.supabase.from("performance_reports").update({ content } as never).eq("id", reportId).select("id"));
  }
  if (error) return { error: plain(error) };
  if (!Array.isArray(data) || data.length === 0) return { error: "You can’t change this report." };

  await logActivity(who.supabase, { clientId: r.client_id, kind: "report_edited", summary: "Performance report wording changed", actorId: who.user.id });
  revalidatePath(`/app/clients/${r.client_id}/reports/${reportId}`);
  return { error: null };
}

/** The three lines at the top (0095). Saving them is how someone says "I've checked this report". */
export async function saveReportLinesAction(reportId: string, input: { win: string; learned: string; next: string }): Promise<ReportResult> {
  const who = await signedInTeam();
  if (!who.user) return { error: who.error };
  const lines = { win: clean(input.win, 300), learned: clean(input.learned, 300), next: clean(input.next, 300) };
  if (!lines.win || !lines.learned || !lines.next) return { error: "Write all three lines." };
  const { data: row } = await who.supabase.from("performance_reports").select("id, client_id, content").eq("id", reportId).maybeSingle();
  const r = row as { id: string; client_id: string; content: ReportContent } | null;
  if (!r) return { error: "That report isn’t there, or you can’t change it." };
  const content: ReportContent = { ...r.content, lines };
  let { data, error } = await who.supabase
    .from("performance_reports")
    .update({ content, checked_at: new Date().toISOString(), checked_by: who.user.id } as never)
    .eq("id", reportId)
    .select("id");
  // Before 0095 there's nowhere to say it was checked; the lines still save.
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ data, error } = await who.supabase.from("performance_reports").update({ content } as never).eq("id", reportId).select("id"));
  if (error) return { error: plain(error) };
  if (!Array.isArray(data) || data.length === 0) return { error: "You can’t change this report." };
  revalidatePath(`/app/clients/${r.client_id}/reports/${reportId}`);
  revalidatePath(`/app/clients/${r.client_id}`);
  return { error: null };
}

/** Drafted by the CRM and nobody has checked it. Before 0095, never. */
async function unchecked(supabase: ReturnType<typeof createClient>, reportId: string): Promise<boolean> {
  const { data } = await supabase.from("performance_reports").select("auto, checked_at" as never).eq("id", reportId).maybeSingle();
  const r = data as { auto?: boolean; checked_at?: string | null } | null;
  return Boolean(r?.auto && !r.checked_at);
}

export interface ReportSendDraft extends ReportResult {
  to: string[];
  subject: string;
  message: string;
  canSend: boolean;
  hasLogin: boolean;
  /** Where the client reads it. */
  link: string;
  sent: { at: string; to: string | null } | null;
}

async function loadReport(supabase: ReturnType<typeof createClient>, reportId: string) {
  const { data, error } = await supabase
    .from("performance_reports")
    .select("id, client_id, title, content, sent_at, sent_to")
    .eq("id", reportId)
    .maybeSingle();
  if (error && missing0064(error.message, error.code)) return NEEDS_0064;
  const r = data as { id: string; client_id: string; title: string; content: ReportContent; sent_at: string | null; sent_to: string | null } | null;
  if (!r) return "That report isn’t there, or you can’t see it.";
  const { data: client } = await supabase.from("clients").select("name, contact_name, contact_email").eq("id", r.client_id).maybeSingle();
  const c = client as { name: string; contact_name: string | null; contact_email: string | null } | null;
  if (!c) return "You can’t see this client.";
  return { report: r, client: c };
}

function draft(content: ReportContent, contactName: string | null, sender: string | null) {
  const first = contactName?.trim().split(/\s+/)[0] ?? null;
  const t = content.summary.totals;
  const lines = [
    first ? `Hi ${first},` : "Hi,",
    "",
    `Your performance report for ${content.range} is ready.`,
    "",
    ...(content.lines
      ? [`What went well: ${content.lines.win}`, `What we learned: ${content.lines.learned}`, `${honestLines(content).down ? "What we'll change" : "What we'll do next month"}: ${content.lines.next}`, ""]
      : []),
    `${content.analysis.headline}.`.replace(/\.\.$/, "."),
    `${compact(t.views)} views across ${t.videos} video${t.videos === 1 ? "" : "s"}, with ${percent(t.rate)} engagement.`,
    "",
    "The full report, with what worked and what we'll do next, is at the link below.",
    "",
    `Thanks,\n${sender ? `${sender}\n` : ""}Advatar`,
  ];
  return { subject: `Your performance report: ${content.range}`, message: lines.join("\n") };
}

export async function reportSendDraftAction(reportId: string): Promise<ReportSendDraft> {
  const empty: ReportSendDraft = { error: null, to: [], subject: "", message: "", canSend: false, hasLogin: false, link: "", sent: null };
  const who = await signedInTeam();
  if (!who.user) return { ...empty, error: who.error };
  const loaded = await loadReport(who.supabase, reportId);
  if (typeof loaded === "string") return { ...empty, error: loaded };
  const { report, client } = loaded;
  if (await unchecked(who.supabase, reportId)) return { ...empty, error: "Check it and write the three lines first." };
  const { to, hasLogin } = await clientEmails(report.client_id, client.contact_email);
  return {
    error: null,
    to,
    ...draft(report.content, client.contact_name, who.name ?? null),
    canSend: emailIsConfigured(),
    hasLogin,
    link: `${requestOrigin()}/app/portal/reports/${report.id}`,
    sent: report.sent_at ? { at: report.sent_at, to: report.sent_to } : null,
  };
}

/**
 * Sends it: into the client's portal, and by email when the CRM can
 * send email. Returns whether the email went, so the page can offer
 * the person's own email app when it didn't.
 */
export async function sendReportAction(
  reportId: string,
  input: { to: string; subject: string; message: string; email: boolean }
): Promise<ReportResult & { emailed?: boolean; sentTo?: string }> {
  const who = await signedInTeam();
  if (!who.user) return { error: who.error };
  const loaded = await loadReport(who.supabase, reportId);
  if (typeof loaded === "string") return { error: loaded };
  const { report } = loaded;
  if (await unchecked(who.supabase, reportId)) return { error: "Check it and write the three lines first." };

  let to: string[] = [];
  if (input.email) {
    const parsed = parseRecipients(input.to);
    if (typeof parsed === "string") return { error: parsed };
    to = parsed;
  }
  const subject = clean(input.subject, 200) || `Your performance report: ${report.content.range}`;
  const message = clean(input.message, 5000);
  if (input.email && emailIsConfigured() && !message) return { error: "Add a message." };

  const { data, error } = await who.supabase
    .from("performance_reports")
    .update({ sent_at: new Date().toISOString(), sent_by: who.user.id, sent_to: to.length ? to.join(", ") : "Portal only" } as never)
    .eq("id", reportId)
    .select("id");
  if (error) return { error: missing0064(error.message, error.code) ? NEEDS_0064 : plain(error) };
  if (!Array.isArray(data) || data.length === 0) return { error: "You can’t send this report." };

  let emailed = false;
  if (input.email && emailIsConfigured()) {
    const r = await sendEmail({
      to,
      subject,
      text: message,
      actionUrl: `${requestOrigin()}/app/portal/reports/${report.id}`,
      actionLabel: "Read your report",
      footer: `Sent by ${who.name ? `${who.name} at ` : ""}Advatar. Reply to this email to get in touch.`,
      replyTo: who.replyTo ?? undefined,
    });
    if (!r.sent) return { error: r.reason === "failed" ? `It’s in their portal, but the email didn’t send: ${r.detail}` : "It’s in their portal, but email isn’t set up in the CRM." };
    emailed = true;
  }

  await logActivity(who.supabase, {
    clientId: report.client_id,
    kind: "report_sent",
    summary: emailed ? `Performance report sent to ${to.join(", ")}: ${report.content.range}` : `Performance report shared in the client’s portal: ${report.content.range}`,
    meta: { report_id: report.id, to: to.join(", ") || null },
    actorId: who.user.id,
  });
  revalidatePath(`/app/clients/${report.client_id}/reports/${reportId}`);
  revalidatePath("/app/portal/content");
  return { error: null, emailed, sentTo: to.join(", ") };
}

/** Takes a sent report back out of the client's portal. */
export async function unsendReportAction(reportId: string): Promise<ReportResult> {
  const who = await signedInTeam();
  if (!who.user) return { error: who.error };
  const { data, error } = await who.supabase
    .from("performance_reports")
    .update({ sent_at: null } as never)
    .eq("id", reportId)
    .select("client_id");
  if (error) return { error: missing0064(error.message, error.code) ? NEEDS_0064 : plain(error) };
  const row = (data as { client_id: string }[] | null)?.[0];
  if (!row) return { error: "You can’t change this report." };
  revalidatePath(`/app/clients/${row.client_id}/reports/${reportId}`);
  revalidatePath("/app/portal/content");
  return { error: null };
}
