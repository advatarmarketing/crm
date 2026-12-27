"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";

export interface ApprovalState {
  asked: string | null;
  approved: string | null;
  note: string | null;
}

/** The CEO's OK, before a link can go out (0090). The database holds the line; this shows where it's up to. */
export function Approval({ id, state, isCeo, special }: { id: string; state: ApprovalState; isCeo: boolean; special: string[] }) {
  const { call, busy, error } = useSystem();
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  if (state.approved)
    return (
      <p className="ap" data-ok>
        ✓ Approved by the CEO. The link can go out.
      </p>
    );
  return (
    <div className="ap">
      {special.length > 0 && <p>Special deal in this one: {special.join(", ")}.</p>}
      {state.note && <p>The CEO asked for a change: {state.note}</p>}
      {isCeo ? (
        changing ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await call("proposal_decide", { p_id: id, p_ok: false, p_note: note })) {
                setChanging(false);
                setNote("");
              }
            }}
          >
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs changing?" aria-label="What needs changing" maxLength={1000} autoFocus />
            <button type="submit" className="btn" disabled={busy || note.trim().length < 3}>
              Send it back
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setChanging(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="sl-row">
            <span>{state.asked ? "Waiting for you: check the package, the price and any special deal." : "Not approved yet. Making the link yourself approves it too."}</span>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => call("proposal_decide", { p_id: id, p_ok: true, p_note: null })}>
              Approve
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setChanging(true)}>
              Ask for a change
            </button>
          </div>
        )
      ) : state.asked ? (
        <p>Waiting for the CEO to approve. You&rsquo;ll be told when it&rsquo;s ready.</p>
      ) : (
        <div className="sl-row">
          <span>The CEO approves it before the link can go out.</span>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => call("proposal_ask", { p_id: id })}>
            Ask the CEO to approve
          </button>
        </div>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
