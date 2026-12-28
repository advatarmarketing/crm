"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";

/** The client says yes, or what to change (0096). */
export function ClientAnswer({ what, yes, preview, note }: { /** "offer", or a recording's id. */ what: string; yes: string; preview: boolean; note: string | null }) {
  const [changing, setChanging] = useState(false);
  const [words, setWords] = useState("");
  const { call, busy, error } = useSystem();
  const send = (ok: boolean) => call("sales_answer", { p_client: null, p_what: what, p_ok: ok, p_note: ok ? null : words, p_name: null, p_where: null });
  return (
    <div className="xs-form">
      {note && <p className="access-note">You asked us to change: {note}. We&rsquo;re on it. You can still say yes, or add something.</p>}
      <div className="sl-row">
        <button type="button" className="btn btn-primary" disabled={busy || preview} onClick={() => send(true)}>
          {yes}
        </button>
        <button type="button" className="btn" disabled={busy || preview} onClick={() => setChanging(!changing)}>
          Change something
        </button>
      </div>
      {changing && (
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send(false)) {
              setChanging(false);
              setWords("");
            }
          }}
        >
          <textarea required rows={3} maxLength={2000} value={words} aria-label="What to change" placeholder="What should we change?" onChange={(e) => setWords(e.target.value)} />
          <div className="sl-row">
            <button type="submit" className="btn" disabled={busy || preview}>
              Send
            </button>
          </div>
        </form>
      )}
      {preview && <p className="sl-hint">Only the client can answer this.</p>}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
