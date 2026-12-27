"use client";

import { useState } from "react";
import { shortDate } from "@/lib/system-format";
import type { Person } from "@/lib/packs";
import { usePack } from "./usePack";

/** Who can be filmed, and who said yes (0093). For anyone under 18, it needs their parent or guardian's name. */
export function People({ clientId, people }: { clientId: string; people: Person[] }) {
  const { save, busy, error } = usePack();
  const [name, setName] = useState("");
  const [child, setChild] = useState(false);
  return (
    <div className="pk-people">
      {people.length > 0 ? (
        <ul>
          {people.map((p) => (
            <PersonRow key={p.id} p={p} />
          ))}
        </ul>
      ) : (
        <p className="sl-hint">Nobody added yet.</p>
      )}
      <form
        className="sl-row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save((db) => db.from("camera_people").insert({ client_id: clientId, name: name.trim(), child }))) {
            setName("");
            setChild(false);
          }
        }}
      >
        <input value={name} maxLength={120} placeholder="Add a person" aria-label="Add a person" onChange={(e) => setName(e.target.value)} />
        <label className="sy-check">
          <input type="checkbox" checked={child} onChange={(e) => setChild(e.target.checked)} />
          Under 18
        </label>
        <button type="submit" className="btn" disabled={busy || !name.trim()}>
          Add
        </button>
      </form>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function PersonRow({ p }: { p: Person }) {
  const { save, busy, error } = usePack();
  const [parent, setParent] = useState(p.ok_by ?? "");
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<boolean | null>(null);
  const ok = said ?? Boolean(p.ok_at);
  const set = async (yes: boolean, by: string | null) => {
    setSaid(yes);
    const saved = await save((db) => db.from("camera_people").update({ ok_at: yes ? new Date().toISOString() : null, ok_by: yes ? by : null }).eq("id", p.id));
    if (!saved) setSaid(null);
    return saved;
  };
  return (
    <li>
      <label className="sy-tick">
        <input
          type="checkbox"
          checked={ok || asking}
          disabled={busy}
          onChange={(e) => {
            if (e.target.checked && p.child) return setAsking(true);
            setAsking(false);
            void set(e.target.checked, null);
          }}
        />
        <span>
          {p.name}
          {p.child && <span className="pill pill-warn">Under 18</span>}
          <small>{ok ? `Said yes${p.ok_by ? `: ${p.ok_by}` : ""}${p.ok_at ? `, ${shortDate(p.ok_at)}` : ""}` : p.child ? "Ask their parent or guardian first" : "Not asked yet"}</small>
        </span>
      </label>
      {asking && !ok && (
        <form
          className="sl-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await set(true, parent.trim())) setAsking(false);
          }}
        >
          <input value={parent} maxLength={160} autoFocus placeholder="Parent or guardian who said yes" aria-label={`Parent or guardian who said yes for ${p.name}`} onChange={(e) => setParent(e.target.value)} />
          <button type="submit" className="btn" disabled={busy || !parent.trim()}>
            Save
          </button>
        </form>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
