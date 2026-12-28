"use client";

import { plain } from "@/lib/plain-error";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

export interface CheckRow {
  id: string;
  list: string;
  position: number;
  text: string;
  hint: string | null;
  active: boolean;
}

const LISTS: { id: string; label: string; where: string }[] = [
  { id: "kit", label: "Kit, packed the night before", where: "On every shoot pack." },
  { id: "shoot", label: "On the day of a shoot", where: "On every shoot pack." },
  { id: "quality", label: "Quality check", where: "The editor ticks it before sending a video." },
  { id: "second", label: "The second look", where: "Someone who didn't make it ticks this before the client sees a video. With no lines on, videos can be approved without it." },
  { id: "before_post", label: "Before you post", where: "On every video." },
  { id: "after_post", label: "Just posted", where: "On every video, once it's ticked as posted." },
  { id: "handover", label: "Before you hand over their app", where: "On a new client's Steps." },
  { id: "walkthrough", label: "The 10-minute walkthrough", where: "On a new client's Steps." },
  { id: "ads_before", label: "Before any ads go live", where: "On the Steps of clients who have ads." },
  { id: "rescue", label: "Putting it right: the 7 steps", where: "Starts by itself when a client is unhappy. On their Steps." },
  { id: "win", label: "When something goes really well", where: "On a client's Steps, after a 9 or 10 or a big win." },
  { id: "referral", label: "When a client sends us someone", where: "On the new person's Steps: when their call is booked, and when they join." },
];

/** The ready-made checklists (0093). The team reads them; the CEO changes any words. */
export function Checklists({ rows, canEdit, inARow }: { rows: CheckRow[]; canEdit: boolean; inARow: number }) {
  const shown = LISTS.filter((l) => canEdit || rows.some((r) => r.list === l.id && r.active));
  return (
    <div className="sl-script">
      {shown.map((l) => {
        const mine = rows.filter((r) => r.list === l.id && (canEdit || r.active));
        if (!mine.length && ["quality", "rescue", "win", "referral"].includes(l.id)) return null;
        return (
          <details key={l.id} className="card card-pad-sm">
            <summary>
              {l.label} <small>{mine.filter((r) => r.active).length}</small>
            </summary>
            <p className="cw-sub">{l.where}</p>
            <ul className="ck-rows">
              {mine.map((r) => (
                <Row key={r.id + r.text + r.hint} row={r} canEdit={canEdit} />
              ))}
            </ul>
            {canEdit && <Add list={l.id} position={Math.max(0, ...rows.filter((r) => r.list === l.id).map((r) => r.position)) + 1} />}
          </details>
        );
      })}
      {canEdit && <InARow value={inARow} />}
    </div>
  );
}

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function save(go: (db: any) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error: e } = await go(createClient() as any);
      if (e || !data?.length) {
        setError(e ? plainError(e.message) : "Only the CEO can change these.");
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("No connection. Check your internet and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, error };
}

function Row({ row, canEdit }: { row: CheckRow; canEdit: boolean }) {
  const { save, busy, error } = useSave();
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ text: row.text, hint: row.hint ?? "" });
  if (editing)
    return (
      <li>
        <form
          className="sl-edit"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save((db) => db.from("system_checks").update({ text: f.text.trim(), hint: f.hint.trim() || null, updated_at: new Date().toISOString() }).eq("id", row.id).select("id"))) setEditing(false);
          }}
        >
          <label>
            <span>What to check</span>
            <input value={f.text} maxLength={300} required autoFocus onChange={(e) => setF({ ...f, text: e.target.value })} />
          </label>
          <label>
            <span>Help, if it needs it</span>
            <input value={f.hint} maxLength={600} onChange={(e) => setF({ ...f, hint: e.target.value })} />
          </label>
          <div className="sl-row">
            <button type="submit" className="btn btn-primary" disabled={busy || !f.text.trim()}>
              Save
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
          {error && <p className="sy-error">{error}</p>}
        </form>
      </li>
    );
  return (
    <li data-off={!row.active || undefined}>
      <span>
        {row.text}
        {row.hint && <small>{row.hint}</small>}
      </span>
      {canEdit && (
        <span className="ck-btns">
          <button type="button" className="sy-linkbtn" onClick={() => setEditing(true)} aria-label={`Change: ${row.text}`}>
            Change
          </button>
          <button type="button" className="sy-linkbtn" disabled={busy} aria-label={`${row.active ? "Turn off" : "Turn on"}: ${row.text}`} onClick={() => save((db) => db.from("system_checks").update({ active: !row.active }).eq("id", row.id).select("id"))}>
            {row.active ? "Turn off" : "Turn on"}
          </button>
        </span>
      )}
      {error && <p className="sy-error">{error}</p>}
    </li>
  );
}

function Add({ list, position }: { list: string; position: number }) {
  const { save, busy, error } = useSave();
  const [text, setText] = useState("");
  return (
    <form
      className="sl-row"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save((db) => db.from("system_checks").insert({ list, position, text: text.trim() }).select("id"))) setText("");
      }}
    >
      <input className="ck-add" value={text} maxLength={300} placeholder="Add a line" aria-label="Add a line" onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="btn" disabled={busy || !text.trim()}>
        Add
      </button>
      {error && <p className="sy-error">{error}</p>}
    </form>
  );
}

function InARow({ value }: { value: number }) {
  const { save, busy, error } = useSave();
  return (
    <label className="ck-set">
      Warn when the same person or shoot is in this many videos in a row
      <select value={value} disabled={busy} onChange={(e) => void save((db) => db.from("system_settings").update({ same_in_a_row: Number(e.target.value) }).eq("id", true).select("id"))}>
        {[2, 3, 4, 5, 6, 8, 10].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      {error && <span className="sy-error">{error}</span>}
    </label>
  );
}
