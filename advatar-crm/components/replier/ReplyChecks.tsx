"use client";

import { useEffect, useState } from "react";
import { loadReplyNotesAction, saveReplyNotesAction } from "@/app/app/messages/replier-actions";
import type { NotIncluded } from "@/lib/replier";

/**
 * Two pieces shared by the Professional Replier page and the
 * suggestions in the client chat.
 *
 * ReplyNotes: the team's notes for replying to this client (0067). The
 * reply writer reads them every time, and they override everything
 * else it knows: "Not paying for approval before posting" here stops it
 * ever agreeing to approvals.
 *
 * NotIncludedBox: what the client asked for that their package,
 * agreement or these notes don't cover. Shown above the replies, so it's
 * read before anything is sent.
 */

export function ReplyNotes({ clientId, compact = false }: { clientId: string; compact?: boolean }) {
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let off = false;
    setLoading(true);
    setMsg(null);
    loadReplyNotesAction(clientId).then((r) => {
      if (off) return;
      setNotes(r.notes);
      setSaved(r.notes);
      setLoading(false);
      if (r.error) setMsg(r.error);
    });
    return () => {
      off = true;
    };
  }, [clientId]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const r = await saveReplyNotesAction(clientId, notes).catch(() => ({ error: "It didn’t save. Try again." }));
    setBusy(false);
    if (r.error) return setMsg(r.error);
    setSaved(notes.trim());
    setMsg("✓ Saved. Every reply for this client now follows these notes.");
  }

  const empty = !saved.trim();
  return (
    <details className={compact ? "rn rn-compact" : "rn"} open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <strong>Notes for replies</strong>
        <span className="vm-hint">{loading ? "…" : empty ? " · none yet: add what this client does and doesn’t pay for" : ` · ${saved.split("\n")[0].slice(0, 70)}${saved.length > 70 ? "…" : ""}`}</span>
      </summary>
      <p className="vm-hint" style={{ margin: "8px 0" }}>
        Key facts the reply writer must follow for this client. They override everything else it knows. One per line.
      </p>
      <textarea
        rows={4}
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setMsg(null);
        }}
        maxLength={4000}
        disabled={loading}
        placeholder={"e.g.\nNot paying for approval before posting: we quality-check and post everything ourselves. Approval is a paid extra and the contract says it isn't included.\nThumbnails aren't part of their package."}
      />
      <div className="rn-actions">
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || loading || notes.trim() === saved.trim()}>
          {busy ? "Saving…" : "Save notes"}
        </button>
        {msg && (
          <span className={msg.startsWith("✓") ? "rn-ok" : "vm-error"} role="status" style={{ margin: 0 }}>
            {msg}
          </span>
        )}
      </div>
    </details>
  );
}

export function NotIncludedBox({ items }: { items: NotIncluded[] | undefined }) {
  if (!items?.length) return null;
  return (
    <div className="pr-notinc" role="alert">
      <strong>Check before replying: not in their package</strong>
      <ul>
        {items.map((x, i) => (
          <li key={i}>
            <b>{x.request}.</b> {x.why}
          </li>
        ))}
      </ul>
      <p>The replies below don&rsquo;t agree to these. They explain what&rsquo;s included and offer it as an extra. Change them if you&rsquo;ve agreed otherwise.</p>
    </div>
  );
}
