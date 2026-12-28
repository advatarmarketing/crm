"use client";

import { plain } from "@/lib/plain-error";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";
import { CALL_NAME, type ScriptRow } from "@/lib/sales/types";

const GROUPS: { id: ScriptRow["call"]; label: string }[] = [
  { id: "discovery", label: CALL_NAME.discovery },
  { id: "fit", label: "What makes a good fit" },
  { id: "meeting", label: CALL_NAME.meeting },
  { id: "worry", label: "Answers to common worries" },
  { id: "kickoff", label: CALL_NAME.kickoff },
  { id: "monthly", label: CALL_NAME.monthly },
];

/** The scripts (0090). The team reads them; the CEO changes any words here. */
export function SalesScript({ rows, canEdit }: { rows: ScriptRow[]; canEdit: boolean }) {
  return (
    <div className="sl-script">
      {GROUPS.filter((g) => rows.some((r) => r.call === g.id)).map((g) => (
        <details key={g.id} className="card card-pad-sm" open={g.id === "discovery" || undefined}>
          <summary>{g.label}</summary>
          {rows
            .filter((r) => r.call === g.id && !r.part_id)
            .map((p) => (
              <div key={p.id} className="sl-line">
                <Row row={p} canEdit={canEdit} part />
                {rows.filter((q) => q.part_id === p.id).map((q) => <Row key={q.id} row={q} canEdit={canEdit} />)}
              </div>
            ))}
        </details>
      ))}
    </div>
  );
}

function Row({ row, canEdit, part = false }: { row: ScriptRow; canEdit: boolean; part?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ title: row.title, say: row.say ?? "", tip: row.tip ?? "", minutes: row.minutes?.toString() ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: e } = await (createClient() as any).from("sales_script").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", row.id).select("id");
    setBusy(false);
    if (e || !data?.length) return setError(e ? plainError(e.message) : "Only the CEO can change the script.");
    setEditing(false);
    router.refresh();
  }
  if (!row.active && !canEdit) return null;
  if (editing)
    return (
      <form
        className="sl-edit"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ title: f.title.trim(), say: f.say.trim() || null, tip: f.tip.trim() || null, ...(part && row.minutes !== null ? { minutes: Math.min(120, Math.max(1, Math.round(Number(f.minutes)) || 1)) } : {}) });
        }}
      >
        <label>
          <span>{part ? "Name" : "Question"}</span>
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={500} required />
        </label>
        {part && row.call !== "fit" && (
          <label>
            <span>What to say</span>
            <textarea rows={4} value={f.say} onChange={(e) => setF({ ...f, say: e.target.value })} maxLength={3000} />
          </label>
        )}
        <label>
          <span>Tip</span>
          <textarea rows={2} value={f.tip} onChange={(e) => setF({ ...f, tip: e.target.value })} maxLength={1000} />
        </label>
        {part && row.minutes !== null && (
          <label>
            <span>Minutes</span>
            <input type="number" min={1} max={120} value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} />
          </label>
        )}
        <div className="sl-row">
          <button type="submit" className="btn btn-primary" disabled={busy || !f.title.trim()}>
            Save
          </button>
          <button type="button" className="sy-linkbtn" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
        {error && <p className="sy-error" role="alert">{error}</p>}
      </form>
    );
  return (
    <div className="sl-read" data-part={part || undefined} data-off={!row.active || undefined}>
      <div>
        <b>{row.title}</b>
        {row.minutes ? <span className="sl-hint"> {row.minutes} min</span> : null}
        {row.say && <p className="sl-words">{row.say}</p>}
        {row.tip && <p className="sl-hint">{row.tip}</p>}
      </div>
      {canEdit && (
        <span className="sl-editbtns">
          <button type="button" className="sy-linkbtn" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => save({ active: !row.active })}>
            {row.active ? "Take out" : "Put back"}
          </button>
        </span>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
