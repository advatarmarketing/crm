"use client";

import { plain } from "@/lib/plain-error";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

export interface Check {
  id: string;
  text: string;
  hint: string | null;
}

/**
 * A ready-made checklist (0093), ticked for one shoot, video or client. Given
 * its lines it draws them; without, it fetches them itself. Draws nothing
 * until the lists have been loaded.
 */
export function CheckList({ list, clientId, subjectId, title, items, done, folded = false, readOnly = false, onAll }: { list: string; clientId: string; subjectId: string; title: string; items?: Check[]; done?: string[]; folded?: boolean; readOnly?: boolean; onAll?: () => void }) {
  const [rows, setRows] = useState<Check[]>(items ?? []);
  const [ticked, setTicked] = useState<Set<string>>(new Set(done ?? []));
  const [error, setError] = useState<string | null>(null);
  const given = Boolean(items);

  useEffect(() => {
    if (given) return;
    let off = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createClient() as any;
    Promise.all([db.from("system_checks").select("id, text, hint").eq("list", list).eq("active", true).order("position"), db.from("check_ticks").select("item_id").eq("subject_id", subjectId)])
      .then(([a, b]) => {
        if (off || a.error || b.error) return;
        setRows(a.data ?? []);
        setTicked(new Set((b.data ?? []).map((t: { item_id: string }) => t.item_id)));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [given, list, subjectId]);

  if (!rows.length) return null;
  const n = rows.filter((r) => ticked.has(r.id)).length;

  async function tick(id: string, on: boolean) {
    const flip = (yes: boolean) =>
      setTicked((t) => {
        const next = new Set(t);
        if (yes) next.add(id);
        else next.delete(id);
        return next;
      });
    flip(on);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await (createClient() as any).rpc("check_tick", { p_item: id, p_client: clientId, p_subject: subjectId, p_done: on });
      if (e) throw new Error(plainError(e.message));
      if (on && rows.every((r) => r.id === id || ticked.has(r.id))) onAll?.();
    } catch (e) {
      flip(!on);
      setError(e instanceof Error && !/fetch/i.test(e.message) ? plain(e) : "That didn't save. Check your internet and try again.");
    }
  }

  return (
    <details className="pk-check" open={!folded || undefined}>
      <summary>
        {title}
        <span className="pk-count" data-done={n === rows.length || undefined}>
          {n === rows.length ? "✓ All done" : `${n} of ${rows.length}`}
        </span>
      </summary>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <label className="sy-tick">
              <input type="checkbox" checked={ticked.has(r.id)} disabled={readOnly} onChange={(e) => void tick(r.id, e.target.checked)} />
              <span>
                {r.text}
                {r.hint && <small>{r.hint}</small>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
