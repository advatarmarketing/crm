"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Analysis, ReportContent } from "@/lib/performance/read";
import {
  reportSendDraftAction,
  saveReportLinesAction,
  sendReportAction,
  unsendReportAction,
  updateReportTextAction,
  type ReportSendDraft,
} from "@/app/app/performance/report-actions";

/**
 * Above the report: whether the client has it yet, changing its words,
 * and sending it. Sending is a two-step thing on purpose: the button
 * opens a check ("this is going to the client"), and only the second
 * press sends.
 */

const LISTS: { key: "worked" | "improve" | "tested" | "next"; label: string }[] = [
  { key: "worked", label: "What worked" },
  { key: "improve", label: "What needs improving" },
  { key: "tested", label: "What we tested" },
  { key: "next", label: "What we’ll do next" },
];

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function ReportTools({
  reportId,
  analysis,
  sent,
  edited,
  lines,
  toCheck,
  honest,
}: {
  reportId: string;
  analysis: Analysis;
  sent: { at: string; to: string | null } | null;
  edited: string | null;
  /** The three lines at the top of it (0095). */
  lines: ReportContent["lines"];
  /** The CRM drafted it by itself and nobody has checked it yet. */
  toCheck: boolean;
  honest: { down: boolean; lines: string[] };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<null | "edit" | "send" | "lines">(toCheck ? "lines" : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Editing
  const [headline, setHeadline] = useState(analysis.headline);
  const [overview, setOverview] = useState(analysis.overview);
  const [lists, setLists] = useState<Record<string, string>>(Object.fromEntries(LISTS.map((l) => [l.key, analysis[l.key].join("\n")])));

  const [three, setThree] = useState({ win: lines?.win ?? "", learned: lines?.learned ?? "", next: lines?.next ?? "" });
  const ready = three.win.trim().length > 2 && three.learned.trim().length > 2 && three.next.trim().length > 2;

  async function saveLines() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await saveReportLinesAction(reportId, three).catch(() => ({ error: "It didn’t save. Try again." }));
    setBusy(false);
    if (res.error) return setError(res.error);
    setMode(null);
    setDone("Checked. The three lines are at the top of the report. Now send it.");
    router.refresh();
  }

  // Sending
  const [draft, setDraft] = useState<ReportSendDraft | null>(null);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  function startEdit() {
    setHeadline(analysis.headline);
    setOverview(analysis.overview);
    setLists(Object.fromEntries(LISTS.map((l) => [l.key, analysis[l.key].join("\n")])));
    setError(null);
    setDone(null);
    setMode("edit");
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const split = (t: string) =>
      t
        .split("\n")
        .map((x) => x.replace(/^\s*[-*•]\s*/, "").trim())
        .filter(Boolean);
    const res = await updateReportTextAction(reportId, {
      headline,
      overview,
      worked: split(lists.worked),
      improve: split(lists.improve),
      tested: split(lists.tested),
      next: split(lists.next),
    }).catch(() => ({ error: "It didn’t save. Try again." }));
    setBusy(false);
    if (res.error) return setError(res.error);
    setMode(null);
    setDone("Saved. The report below shows the new wording.");
    router.refresh();
  }

  async function startSend() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    const d = await reportSendDraftAction(reportId).catch(() => null);
    setBusy(false);
    if (!d) return setError("Couldn’t get the email ready. Try again.");
    if (d.error) return setError(d.error);
    setDraft(d);
    setTo(d.to.join(", "));
    setSubject(d.subject);
    setMessage(d.message);
    setMode("send");
  }

  const body = draft ? `${message}\n\nRead your report: ${draft.link}` : message;
  const mailto = `mailto:${encodeURIComponent(to.replace(/\s+/g, ""))}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  async function send() {
    if (busy) return;
    if (!draft) return;
    setBusy(true);
    setError(null);
    const res = await sendReportAction(reportId, { to, subject, message, email: draft.canSend }).catch(() => ({ error: "It didn’t send. Try again." }) as const);
    setBusy(false);
    if (res.error) return setError(res.error);
    setMode(null);
    if (draft.canSend) {
      setDone(`Sent to ${"sentTo" in res && res.sentTo ? res.sentTo : to}. It’s also in their portal, under Content Hub.`);
    } else {
      setDone("It’s in their portal, under Content Hub. Your email app is opening with the email ready to send.");
      window.location.href = mailto;
    }
    router.refresh();
  }

  async function unsend() {
    setBusy(true);
    setError(null);
    const res = await unsendReportAction(reportId).catch(() => ({ error: "That didn’t work. Try again." }));
    setBusy(false);
    if (res.error) return setError(res.error);
    setDone("Taken out of their portal. The email they were sent can’t be unsent.");
    router.refresh();
  }

  return (
    <section className="report-tools card card-pad" aria-label="Send or change this report">
      <div className="report-tools-head">
        <p className={sent ? "report-status is-sent" : "report-status"}>
          {sent ? (
            <>
              <strong>✓ Sent to the client</strong> {when(sent.at)}
              {sent.to && sent.to !== "Portal only" ? ` to ${sent.to}` : " (in their portal)"}
            </>
          ) : (
            <>
              <strong>{toCheck ? "Drafted, not checked yet." : "Not sent yet."}</strong> Only the team can see this. Check it over, change any wording, then send it.
            </>
          )}
          {edited && <span className="report-edited"> · Wording changed {when(edited)}</span>}
        </p>
        {mode === null && (
          <div className="report-tools-buttons">
            <button type="button" className="btn" onClick={startEdit} disabled={busy}>
              Edit the text
            </button>
            <button type="button" className="btn" onClick={() => (setError(null), setDone(null), setMode("lines"))} disabled={busy}>
              {lines ? "Change the three lines" : "Write the three lines"}
            </button>
            <button type="button" className="btn btn-primary" onClick={startSend} disabled={busy || toCheck} title={toCheck ? "Check it and write the three lines first" : undefined}>
              {busy ? "Getting it ready…" : sent ? "Send it again" : "Send to the client"}
            </button>
            {sent && (
              <button type="button" className="vm-link" onClick={unsend} disabled={busy}>
                Take it out of their portal
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "lines" && (
        <div className="report-form fade-in">
          <p className="report-confirm">
            <strong>{toCheck ? "Check this report, then write three lines." : "Three lines at the top."}</strong> Read it below first. Plain words, and only what the numbers show.
          </p>
          {honest.lines.length > 0 && (
            <ul className="report-honest">
              {honest.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          {honest.down && <p className="vd-email-warn">This wasn’t our best month. Say so, and say what we’ll change. It’s shown at the top of the report.</p>}
          <label>
            <span className="vm-label">What went well</span>
            <textarea rows={2} value={three.win} onChange={(e) => setThree({ ...three, win: e.target.value })} maxLength={300} />
          </label>
          <label>
            <span className="vm-label">What we learned</span>
            <textarea rows={2} value={three.learned} onChange={(e) => setThree({ ...three, learned: e.target.value })} maxLength={300} />
          </label>
          <label>
            <span className="vm-label">{honest.down ? "What we’ll change" : "What we’ll do next month"}</span>
            <textarea rows={2} value={three.next} onChange={(e) => setThree({ ...three, next: e.target.value })} maxLength={300} />
          </label>
          <div className="onboard-actions">
            <button type="button" className="btn btn-primary" onClick={saveLines} disabled={busy || !ready}>
              {busy ? "Saving…" : toCheck ? "I’ve checked it" : "Save the three lines"}
            </button>
            <button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>
              {toCheck ? "Change the wording first" : "Cancel"}
            </button>
          </div>
        </div>
      )}

      {mode === "edit" && (
        <div className="report-form fade-in">
          <label>
            <span className="vm-label">Headline</span>
            <input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={200} />
          </label>
          <label>
            <span className="vm-label">Summary</span>
            <textarea rows={5} value={overview} onChange={(e) => setOverview(e.target.value)} maxLength={5000} />
          </label>
          {LISTS.map((l) => (
            <label key={l.key}>
              <span className="vm-label">{l.label} (one point per line)</span>
              <textarea rows={4} value={lists[l.key]} onChange={(e) => setLists((p) => ({ ...p, [l.key]: e.target.value }))} />
            </label>
          ))}
          <p className="vm-hint">The numbers and tables come from the results and can’t be changed here.</p>
          <div className="onboard-actions">
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
              {busy ? "Saving…" : "Save the wording"}
            </button>
            <button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === "send" && draft && (
        <div className="report-form fade-in">
          <p className="report-confirm">
            <strong>Check before it goes.</strong> This puts the report below in {draft.hasLogin ? "their portal (under Content Hub)" : "their portal"}
            {draft.canSend ? " and emails them a link to it." : "."}
            {!draft.hasLogin && " They don’t have a login yet, so make one on the Logins tab for them to open it."}
          </p>
          {draft.sent && <p className="vd-email-warn">Already sent {when(draft.sent.at)}. Send again only if you mean to.</p>}
          <label>
            <span className="vm-label">To</span>
            <input className="report-to" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@business.co.uk" />
          </label>
          {draft.to.length === 0 && <p className="vm-hint">There’s no email saved for this client. Type it in, or add it on their Info tab.</p>}
          <label>
            <span className="vm-label">Subject</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </label>
          <label>
            <span className="vm-label">Message</span>
            <textarea rows={10} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} />
          </label>
          <p className="vm-hint">The email ends with a <strong>Read your report</strong> button.</p>
          {!draft.canSend && (
            <p className="vd-email-warn">The CRM can’t send emails itself yet, so this opens the email in your own email app, ready to send.</p>
          )}
          <div className="onboard-actions">
            <button type="button" className="btn btn-primary" onClick={send} disabled={busy || (draft.canSend && !to.trim())}>
              {busy ? "Sending…" : draft.canSend ? "Yes, send it to the client" : "Yes, share it and open my email"}
            </button>
            <button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {done && (
        <p className="report-done" role="status">
          {done}
        </p>
      )}
      {error && (
        <p className="vm-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
