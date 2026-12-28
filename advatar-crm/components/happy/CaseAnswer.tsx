"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { answerCaseAction } from "@/app/app/portal/story/actions";

/** "Can we share your story?" Their choice, and they can change their mind. */
export function CaseAnswer({ status, name, live, preview }: { status: string; name: string; live: boolean; preview: boolean }) {
  const router = useRouter();
  const [who, setWho] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = async (yes: boolean) => {
    setBusy(true);
    setError(null);
    const r = await answerCaseAction(yes, who).catch(() => ({ error: "No connection. Try again." }));
    setBusy(false);
    if (r.error) return setError(r.error);
    router.refresh();
  };
  return (
    <section className="card card-pad hp-form" aria-label="Your answer">
      <h2 className="cw-h">{status === "yes" ? "You said yes. Thank you." : status === "no" ? "You said no, and that's fine." : "Can we share this?"}</h2>
      <p className="cw-sub">
        {status === "yes"
          ? live
            ? "It's on our website page for new customers. You can change your mind at any time."
            : "We may put it on our website page for new customers, word for word. You can change your mind at any time."
          : status === "no"
            ? "Nobody else will see it. If you change your mind, you can say yes here."
            : "We'd like to put these exact words on our website page for new customers. Nobody sees it unless you say yes. If anything's wrong, message us and we'll fix it first."}
      </p>
      {status !== "yes" && (
        <label className="sl-q">
          <span>Your name</span>
          <input value={who} onChange={(e) => setWho(e.target.value)} maxLength={120} autoComplete="name" />
        </label>
      )}
      <div className="sl-row">
        {status !== "yes" && (
          <button type="button" className="btn btn-primary" disabled={busy || preview || who.trim().length < 2} onClick={() => answer(true)}>
            Yes, you can share it
          </button>
        )}
        {status !== "no" && (
          <button type="button" className="btn" disabled={busy || preview} onClick={() => answer(false)}>
            {status === "yes" ? "I've changed my mind" : "No thanks"}
          </button>
        )}
      </div>
      {preview && <p className="sl-hint">Only the client can answer this.</p>}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
