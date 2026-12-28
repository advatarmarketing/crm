"use client";

import { useState } from "react";
import { useBiz } from "./useBiz";

/** Time spent on a client that isn't filming or editing: calls, planning, messages (0097). */
export function AddTime({ clientId, done }: { clientId: string; done: () => void }) {
  const { run, busy, error } = useBiz();
  const [h, setH] = useState("");
  const [what, setWhat] = useState("");
  return (
    <form
      className="xs-form bz-addtime"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run((db) => db.rpc("hours_other", { p_client: clientId, p_hours: Number(h), p_note: what }))) done();
      }}
    >
      <p className="sl-hint">Calls, planning and messages. Filming and editing are asked for when they&rsquo;re done.</p>
      <div className="bz-pair">
        <input required maxLength={200} value={what} aria-label="What did you do?" placeholder="What did you do?" onChange={(e) => setWhat(e.target.value)} />
        <input required type="number" min="0.25" max="24" step="0.25" inputMode="decimal" value={h} aria-label="Hours" placeholder="Hours" onChange={(e) => setH(e.target.value)} />
      </div>
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        Add it
      </button>
    </form>
  );
}
