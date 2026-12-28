"use client";

import { useState } from "react";
import { GROUPS, linesToItems, type GroupId, type Item, type Style } from "@/lib/guide/types";
import { useSave } from "./useSave";

const text = (list: Item[]) => list.map((i) => i.text).join("\n");

/** Every word in a style, one line each. Lines that don't change keep their ticks. */
export function StyleEditor({ style, onDone }: { style: Style; onDone: () => void }) {
  const { save, busy, error, setError } = useSave();
  const [f, setF] = useState({
    title: style.title,
    used_for: style.used_for ?? "",
    query: style.query ?? "",
    guidelines: text(style.guidelines),
    plan: text(style.plan),
    film: text(style.film),
    edit: text(style.edit),
    deliver: text(style.deliver),
    ai_help: style.ai_help,
    active: style.active,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return setError("It needs a name.");
    const lists = Object.fromEntries(GROUPS.map((g) => [g.id, linesToItems(f[g.id], style[g.id])])) as Record<GroupId, Item[]>;
    const ok = await save((db) =>
      db
        .from("styles")
        .update({ title: f.title.trim(), used_for: f.used_for.trim() || null, query: f.query.trim() || null, guidelines: linesToItems(f.guidelines, style.guidelines), ...lists, ai_help: f.ai_help, active: f.active, updated_at: new Date().toISOString() })
        .eq("id", style.id)
    );
    if (ok) onDone();
  }
  const area = (k: GroupId | "guidelines", label: string) => (
    <label key={k}>
      <span>{label}: one per line, in order</span>
      <textarea rows={5} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  return (
    <form className="card card-pad-sm pg-edit" onSubmit={go}>
      <label>
        <span>Name</span>
        <input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={120} />
      </label>
      <label>
        <span>What it&rsquo;s for, in one line</span>
        <input value={f.used_for} onChange={(e) => set("used_for", e.target.value)} maxLength={300} />
      </label>
      {GROUPS.map((g) => area(g.id, g.label))}
      {area("guidelines", "Guidelines")}
      <label>
        <span>What to search YouTube for each week (leave empty to stop searching)</span>
        <input value={f.query} onChange={(e) => set("query", e.target.value)} maxLength={200} />
      </label>
      <div className="je-checks">
        <label>
          <input type="checkbox" checked={f.ai_help} onChange={(e) => set("ai_help", e.target.checked)} /> Link to AI help
        </label>
        <label>
          <input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} /> Staff can see it
        </label>
      </div>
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
