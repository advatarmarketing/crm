"use client";

import { useState } from "react";
import { packAgreed, unpackAgreed, type Agreed } from "@/lib/happy/types";

const EMPTY: Agreed = { text: "", owner: "lead", due: "" };

/** What's been agreed: one row each, with who does it and by when. Saves as it's typed, like every other answer. */
export function AgreedEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rows, setRows] = useState<Agreed[]>(() => {
    const had = unpackAgreed(value);
    return had.length ? had : [EMPTY];
  });
  const set = (next: Agreed[]) => {
    setRows(next);
    const kept = next.filter((r) => r.text.trim() || r.due);
    onChange(kept.length ? packAgreed(kept) : "");
  };
  const edit = (i: number, p: Partial<Agreed>) => set(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="hp-agreed">
      {rows.map((r, i) => (
        <div key={i} className="hp-agree">
          <input value={r.text} onChange={(e) => edit(i, { text: e.target.value })} maxLength={280} placeholder="What will happen" aria-label={`Agreed ${i + 1}`} />
          <select value={r.owner} onChange={(e) => edit(i, { owner: e.target.value as Agreed["owner"] })} aria-label={`Who does ${i + 1}`}>
            <option value="lead">Client lead</option>
            <option value="videographer">Videographer</option>
            <option value="ceo">CEO</option>
          </select>
          <input type="date" value={r.due} onChange={(e) => edit(i, { due: e.target.value })} aria-label={`By when ${i + 1}`} data-need={(r.text.trim() && !r.due) || undefined} />
          {rows.length > 1 && (
            <button type="button" className="sy-linkbtn" onClick={() => set(rows.filter((_, j) => j !== i))}>
              Take off
            </button>
          )}
        </div>
      ))}
      <button type="button" className="btn" onClick={() => setRows([...rows, EMPTY])} disabled={rows.length >= 20}>
        Add another
      </button>
    </div>
  );
}
