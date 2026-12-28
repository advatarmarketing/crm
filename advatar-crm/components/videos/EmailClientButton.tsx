"use client";

import { useState } from "react";
import {
  sendVideoEmailAction,
  videoEmailDraftAction,
  type VideoEmailDraft,
  type VideoEmailKind,
} from "@/app/app/videos/email-actions";

/**
 * "Email the client": opens a ready-written email saying the video is
 * ready to watch, or that it's been posted. The wording and address
 * can be changed, and nothing goes until Send is pressed. When the CRM
 * can't send email itself, "Open in my email" hands the same email to
 * the person's own email app instead.
 */

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function EmailClientButton({ videoId, kind }: { videoId: string; kind: VideoEmailKind }) {
  const [draft, setDraft] = useState<VideoEmailDraft | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const label = kind === "ready" ? "Email the client that it’s ready" : "Email the client that it’s posted";

  async function start() {
    setLoading(true);
    setError(null);
    setSentTo(null);
    const d = await videoEmailDraftAction(videoId, kind).catch(() => null);
    setLoading(false);
    if (!d) return setError("Couldn’t load the email. Try again.");
    if (d.error) return setError(d.error);
    setDraft(d);
    setTo(d.to.join(", "));
    setSubject(d.subject);
    setMessage(d.message);
    setOpen(true);
  }

  async function send() {
    if (sending) return;
    setSending(true);
    setError(null);
    const r = await sendVideoEmailAction(videoId, kind, { to, subject, message }).catch(() => ({ error: "The email didn’t send. Try again." }) as const);
    setSending(false);
    if (r.error) return setError(r.error);
    setSentTo("sentTo" in r && r.sentTo ? r.sentTo : to);
    setOpen(false);
    setDraft((d) => (d ? { ...d, lastSent: { at: new Date().toISOString(), to } } : d));
  }

  const body = draft?.link ? `${message}\n\n${draft.linkLabel}: ${draft.link}` : message;
  const mailto = `mailto:${encodeURIComponent(to.replace(/\s+/g, ""))}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <div className="vd-email">
      {!open && (
        <button type="button" className="btn vd-email-btn" onClick={start} disabled={loading}>
          <span aria-hidden>✉</span> {loading ? "Getting the email ready…" : label}
        </button>
      )}

      {sentTo && !open && (
        <p className="vd-email-done" role="status">
          ✓ Sent to {sentTo}
        </p>
      )}
      {!sentTo && !open && draft?.lastSent && (
        <p className="vm-hint">
          Last emailed {when(draft.lastSent.at)}
          {draft.lastSent.to ? ` to ${draft.lastSent.to}` : ""}.
        </p>
      )}

      {open && draft && (
        <div className="vd-link vd-email-form fade-in">
          <p className="vm-sub" style={{ margin: 0 }}>
            {kind === "ready" ? "Tell the client their video is ready" : "Tell the client their video is posted"}
          </p>
          {draft.lastSent && (
            <p className="vd-email-warn">
              Already emailed {when(draft.lastSent.at)}
              {draft.lastSent.to ? ` to ${draft.lastSent.to}` : ""}. Send again only if you mean to.
            </p>
          )}
          <label>
            <span className="vm-label">To</span>
            <input className="vd-email-to" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@business.co.uk" />
          </label>
          {draft.to.length === 0 && (
            <p className="vm-hint">There’s no email saved for this client. Type it in, or add it on their Info tab for next time.</p>
          )}
          <label>
            <span className="vm-label">Subject</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </label>
          <label>
            <span className="vm-label">Message</span>
            <textarea rows={9} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} />
          </label>
          {draft.link && (
            <p className="vm-hint">
              The email has a <strong>{draft.linkLabel}</strong> button that opens{" "}
              <a href={draft.link} target="_blank" rel="noopener noreferrer" className="vm-link">
                {draft.link.replace(/^https?:\/\//, "").slice(0, 60)}
              </a>
              .
            </p>
          )}
          {!draft.canSend && (
            <p className="vd-email-warn">
              The CRM can’t send emails itself yet, so this opens the email in your own email app, ready to send.
            </p>
          )}
          <div className="onboard-actions">
            {draft.canSend ? (
              <button type="button" className="btn btn-primary" onClick={send} disabled={sending || !to.trim()}>
                {sending ? "Sending…" : "Send the email"}
              </button>
            ) : (
              <a className="btn btn-primary" href={mailto} onClick={() => setOpen(false)}>
                Open in my email
              </a>
            )}
            {draft.canSend && (
              <a className="vm-link" href={mailto}>
                Or open in my email
              </a>
            )}
            <button type="button" className="btn" onClick={() => setOpen(false)} disabled={sending}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="vm-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
