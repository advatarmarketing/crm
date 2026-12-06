"use client";

import { useEffect, useState } from "react";
import { chatRepliesAction, markCopiedAction } from "@/app/app/messages/replier-actions";
import type { ReplierRun } from "@/lib/replier";
import { NotIncludedBox, ReplyNotes } from "./ReplyChecks";

/**
 * Suggested replies beside the chat with a client. The client's latest
 * messages (everything since the team last wrote) are answered as the
 * signed-in person, with what the client pays for, their agreement and
 * the team's notes checked first. Nothing is ever sent from here: "Use
 * this" puts the reply in the message box to edit and send, or the
 * person just writes their own.
 */
export function ChatReplySuggestions({
  clientId,
  clientName,
  hasNewFromClient,
  onUse,
}: {
  clientId: string;
  clientName: string;
  /** The last message in the chat is the client's. */
  hasNewFromClient: boolean;
  onUse: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<ReplierRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [used, setUsed] = useState<number | null>(null);

  // A different client: start again.
  useEffect(() => {
    setRun(null);
    setError(null);
    setNote("");
    setUsed(null);
  }, [clientId]);

  async function suggest() {
    setBusy(true);
    setError(null);
    setUsed(null);
    const res = await chatRepliesAction(clientId, note).catch(() => ({ error: "That didn’t work. Try again.", run: undefined }));
    setBusy(false);
    if (res.error || !res.run) return setError(res.error ?? "No replies came back. Try again.");
    setRun(res.run);
  }

  function use(i: number) {
    if (!run) return;
    onUse(run.result.replies[i].text);
    setUsed(i);
    markCopiedAction(run.id, i).catch(() => {});
  }

  const r = run?.result;
  return (
    <section className={open ? "crs is-open" : "crs"} aria-label="Suggested replies">
      <div className="crs-bar">
        <button type="button" className="crs-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          ✦ Suggested replies{hasNewFromClient && !open ? <span className="crs-dot" aria-label="new message to answer" /> : null}
        </button>
        {open && (
          <button type="button" className="btn btn-primary crs-go" onClick={suggest} disabled={busy || !hasNewFromClient}>
            {busy ? "Writing… (about 20 seconds)" : run ? "Write new suggestions" : "Suggest replies"}
          </button>
        )}
      </div>

      {open && (
        <div className="crs-body">
          <ReplyNotes clientId={clientId} compact />
          {!hasNewFromClient && !run && <p className="vm-hint">Suggestions answer the client&rsquo;s latest messages. There&rsquo;s nothing new from {clientName} to answer.</p>}
          <details className="pr-extra">
            <summary>Anything it should know for this reply? (optional)</summary>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="e.g. We can only film Tuesdays this month." />
          </details>
          {error && (
            <p className="vm-error" role="alert">
              {error}
            </p>
          )}
          {r && (
            <div className="crs-result">
              <p className="pr-understanding">
                <span>What they&rsquo;re asking</span> {r.understanding}
              </p>
              <NotIncludedBox items={r.not_included} />
              {r.needs_ceo && (
                <div className="pr-ceo" role="status">
                  <strong>Needs the CEO first: {r.ceo_reason}</strong>
                  <p>These are holding replies: they don&rsquo;t agree to, price or promise anything. The CEO has been sent a to-do.</p>
                  {r.note_to_ceo && <p className="pr-ceo-note">{r.note_to_ceo}</p>}
                </div>
              )}
              <ol className="crs-replies">
                {r.replies.map((x, i) => (
                  <li key={i} className={i === 0 ? "crs-reply is-best" : "crs-reply"}>
                    <div className="crs-reply-head">
                      <span className="pr-badge">{i === 0 ? "Best reply" : `Option ${i + 1}`}</span>
                      <span className="pr-reply-label">{x.label}</span>
                      <button type="button" className={i === 0 ? "btn btn-primary" : "btn"} onClick={() => use(i)}>
                        {used === i ? "In the message box ✓" : "Use this"}
                      </button>
                    </div>
                    <p className="crs-text">{x.text}</p>
                    <p className="pr-why">{x.why}</p>
                  </li>
                ))}
              </ol>
              {r.check_first.length > 0 && (
                <div className="pr-check">
                  <strong>Check before sending</strong>
                  <ul>
                    {r.check_first.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="vm-hint">&ldquo;Use this&rdquo; puts it in the message box below. Edit it, then press Send. Or write your own.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
