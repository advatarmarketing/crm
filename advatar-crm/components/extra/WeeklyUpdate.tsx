"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { dayMonth, type SalesNumbers, type SalesUpdate } from "@/lib/extra/types";
import { Numbers } from "./Numbers";

/** The client's weekly sales update (0096). The numbers fill themselves in; a person writes the words and sends it. */
export function WeeklyUpdate({ clientId, draft, updates, canSend, now }: { clientId: string; draft: { from_at: string; numbers: SalesNumbers }; updates: SalesUpdate[]; canSend: boolean; now: number }) {
  const [words, setWords] = useState("");
  const [sent, setSent] = useState(false);
  const { call, busy, error } = useSystem();
  const last = updates[0];
  const fresh = last && now - Date.parse(last.sent_at) < 3 * 86400000;
  return (
    <div className="xs-form">
      <p className="cw-sub">Since {dayMonth(draft.from_at)}. It picks up where the last one stopped, so nobody is counted twice.</p>
      <Numbers n={draft.numbers} />
      {canSend && (
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("sales_update_send", { p_client: clientId, p_words: words })) {
              setWords("");
              setSent(true);
            }
          }}
        >
          <label>
            <span>One or two honest lines: what&rsquo;s working, and what&rsquo;s stopping people</span>
            <textarea required rows={3} minLength={10} maxLength={2000} value={words} onChange={(e) => (setSent(false), setWords(e.target.value))} />
          </label>
          <div className="sl-row">
            <button type="submit" className={fresh ? "btn" : "btn btn-primary"} disabled={busy || words.trim().length < 10}>
              Send it to the client
            </button>
            {sent && <span className="xs-ok">✓ Sent. It&rsquo;s in their app.</span>}
          </div>
          {fresh && !sent && <p className="sl-hint">You sent one on {dayMonth(last.sent_at)}.</p>}
        </form>
      )}
      {updates.length > 0 && (
        <details className="xs-more">
          <summary>Sent before ({updates.length})</summary>
          {updates.map((u) => (
            <div key={u.id} className="xs-old">
              <strong>
                {dayMonth(u.from_at)} to {dayMonth(u.to_at)}
              </strong>
              <Numbers n={u.numbers} />
              <p className="xs-say">{u.words}</p>
            </div>
          ))}
        </details>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
