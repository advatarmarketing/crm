"use client";

import { useState } from "react";
import type { PageKey, Section } from "@/lib/guide/types";
import { useSave } from "./useSave";

const toText = (s: Section) => (s.type === "table" ? (s.items as string[][]).map((r) => r.join(" | ")).join("\n") : s.type === "prompt" ? (s.items as string[]).join("\n\n") : (s.items as string[]).join("\n"));
function fromText(s: Section, t: string): Section["items"] {
  if (s.type === "prompt") return t.trim() ? [t.trim()] : [];
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 60);
  if (s.type !== "table") return lines.map((l) => l.slice(0, 600));
  const rows = lines.map((l) => l.split("|").map((c) => c.trim().slice(0, 300)));
  const wide = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array(wide - r.length).fill("")]);
}

export function SectionBody({ s }: { s: Section }) {
  if (s.type === "table") {
    const [head, ...rows] = s.items as string[][];
    if (!head) return null;
    return (
      <div className="vg-table">
        <table>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, k) => (k === 0 ? <th key={k} scope="row">{c}</th> : <td key={k}>{c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const List = s.type === "steps" ? "ol" : "ul";
  return (
    <List className="vg-bullets">
      {(s.items as string[]).map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </List>
  );
}

/** One page of the guide, section by section. The CEO changes any of its words. */
export function Sections({ page, sections, canManage, after = {} }: { page: PageKey; sections: Section[]; canManage: boolean; after?: Record<string, React.ReactNode> }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="vg-sections">
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="card card-pad-sm">
          <div className="vg-check-head">
            <h2 className="cw-h">{s.title}</h2>
            {canManage && (
              <button type="button" className="btn vg-small" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id} aria-label={`Edit ${s.title}`}>
                {open === s.id ? "Close" : "Edit"}
              </button>
            )}
          </div>
          {open === s.id ? <Edit page={page} sections={sections} s={s} onDone={() => setOpen(null)} /> : <SectionBody s={s} />}
          {after[s.id]}
        </section>
      ))}
    </div>
  );
}

export function Edit({ page, sections, s, onDone }: { page: PageKey; sections: Section[]; s: Section; onDone: () => void }) {
  const { save, busy, error, setError } = useSave();
  const [title, setTitle] = useState(s.title);
  const [text, setText] = useState(toText(s));
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !text.trim()) return setError("It needs a title and some words.");
    const next = sections.map((x) => (x.id === s.id ? { ...x, title: title.trim(), items: fromText(s, text) } : x));
    if (await save((db) => db.from("guide_pages").update({ sections: next, updated_at: new Date().toISOString() }).eq("key", page))) onDone();
  }
  return (
    <form className="pg-edit" onSubmit={go}>
      <label>
        <span>Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </label>
      <label>
        <span>{s.type === "table" ? "One row per line, with | between the boxes. The first line is the heading." : s.type === "prompt" ? "The words to copy. Keep anything inside {{ }} as it is: those get filled in." : "One per line, in order"}</span>
        <textarea rows={s.type === "prompt" ? 10 : 7} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      <div className="script-actions">
        <button className="btn btn-primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
