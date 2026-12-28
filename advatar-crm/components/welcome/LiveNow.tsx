"use client";

import { plain } from "@/lib/plain-error";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { LiveMoment } from "@/lib/welcome/load";

/** "Something's happening now", for the client (0093). They tell us in a line, and get a yes or no the same day. */
export function LiveNow({ moments }: { moments: LiveMoment[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ what: "", when: "", where: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await (createClient() as any).rpc("live_moment_add", { p_what: f.what, p_when: f.when, p_where: f.where });
      if (e) throw new Error(e.message);
      setOpen(false);
      setF({ what: "", when: "", where: "" });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && !/fetch/i.test(e.message) ? plain(e) : "That didn't send. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section lv" id="live" aria-label="Something's happening">
      {moments.map((m) => (
        <div key={m.id} className="lv-row" data-answer={m.answer ?? "waiting"}>
          <strong>{m.answer === "yes" ? "Yes, let's do it" : m.answer === "no" ? "Not this one" : m.replied_at ? "We've seen it" : "Sent. We'll reply within the hour in working hours"}</strong>
          <p>&ldquo;{m.what}&rdquo;</p>
          {m.note && <p className="lv-note">{m.note}</p>}
          {!m.answer && m.replied_at && <p className="sl-hint">You&rsquo;ll have a clear yes or no today.</p>}
        </div>
      ))}
      {open ? (
        <form
          className="card card-pad lv-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <h2 className="cw-h">What&rsquo;s happening?</h2>
          <label className="wn-field">
            <span>Tell us in a line</span>
            <textarea rows={2} value={f.what} maxLength={600} required minLength={3} autoFocus onChange={(e) => setF({ ...f, what: e.target.value })} />
          </label>
          <div className="wn-two">
            <label className="wn-field">
              <span>When</span>
              <input value={f.when} maxLength={200} placeholder="Now, or 4pm today" onChange={(e) => setF({ ...f, when: e.target.value })} />
            </label>
            <label className="wn-field">
              <span>Where</span>
              <input value={f.where} maxLength={200} onChange={(e) => setF({ ...f, where: e.target.value })} />
            </label>
          </div>
          <div className="sl-row">
            <button type="submit" className="btn btn-primary" disabled={busy || f.what.trim().length < 3}>
              {busy ? "Sending…" : "Tell us now"}
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          {error && (
            <p className="sy-error" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <button type="button" className="btn lv-btn" onClick={() => setOpen(true)}>
          Something&rsquo;s happening now
          <small>An event, a big moment, good news? Tell us and we&rsquo;ll try to get it out fast.</small>
        </button>
      )}
    </section>
  );
}
