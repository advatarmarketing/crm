"use client";

import { useState } from "react";
import { dayWords } from "@/lib/happy/types";
import { useBiz } from "./useBiz";

export interface ToTime {
  kind: "filming" | "editing";
  id: string;
  client: string;
  what: string;
  day: string;
  hint: number | null;
}

function One({ r }: { r: ToTime }) {
  const { run, busy, error } = useBiz();
  const [h, setH] = useState(r.hint ? String(r.hint) : "");
  return (
    <li>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run((db) => db.rpc("hours_add", { p_kind: r.kind, p_id: r.id, p_hours: Number(h) }));
        }}
      >
        <div>
          <strong>{r.what}</strong>
          <span className="sl-hint">
            {r.client}, {r.kind === "filming" ? "filmed" : "approved"} {dayWords(r.day)}
          </span>
        </div>
        <span className="bz-hours">
          <input required type="number" min="0" max="60" step="0.25" inputMode="decimal" value={h} aria-label={`Hours on ${r.what}`} placeholder="Hours" onChange={(e) => setH(e.target.value)} />
          <button className="btn" disabled={busy}>
            Save
          </button>
        </span>
        {error && (
          <p className="cw-alert" role="alert">
            {error}
          </p>
        )}
      </form>
    </li>
  );
}

/** How long did it take? Only shows when a shoot or video is done and has no hours yet. */
export function HoursCard({ rows }: { rows: ToTime[] }) {
  if (!rows.length) return null;
  return (
    <section className="card card-pad-sm xs-card bz-time" aria-label="How long did it take?" data-testid="hours-card">
      <h2 className="xs-h">How long did it take?</h2>
      <p className="cw-sub">Be honest: it helps us set fair prices and keep your workload right. Nobody is marked on it. For a video, count the editing and the changes.</p>
      <ul className="xs-owed">
        {rows.slice(0, 5).map((r) => (
          <One key={r.kind + r.id} r={r} />
        ))}
      </ul>
      {rows.length > 5 && <p className="sl-hint">And {rows.length - 5} more after these.</p>}
    </section>
  );
}
