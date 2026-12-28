"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

/**
 * The quality check in an upload form (0094). A videographer ticks every line
 * before sending a video or a new version, and starts fresh each time. The
 * database checks it too, and keeps who ticked it and when.
 */
export function useQuality(on: boolean) {
  const [rows, setRows] = useState<{ id: string; text: string }[]>([]);
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => {
    if (!on) return;
    let off = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createClient() as any;
    // "styles" is only there once 0094 has been run: before that nothing is asked.
    Promise.all([db.from("system_checks").select("id, text").eq("list", "quality").eq("active", true).order("position"), db.from("styles").select("id").limit(1)])
      .then(([a, b]) => {
        if (!off && !a.error && !b.error) setRows(a.data ?? []);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [on]);
  const need = on && rows.length > 0;
  const ready = !need || rows.every((r) => ticked.includes(r.id));
  const reset = useCallback(() => setTicked([]), []);

  /** Saves the ticks. An error in plain words, or null when it's fine to send. */
  async function pass(clientId: string | null | undefined): Promise<string | null> {
    if (!need || !clientId) return null;
    if (!ready) return "Tick every line of the quality check first.";
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (createClient() as any).rpc("quality_done", { p_client: clientId, p_items: ticked });
      return error ? plainError(error.message) : null;
    } catch {
      return "No connection. Check your internet and try again.";
    }
  }

  const panel = need ? (
    <fieldset className="vg-quality">
      <legend>
        Quality check{" "}
        <span className="pk-count" data-done={ready || undefined}>
          {ready ? "✓ All done" : `${rows.filter((r) => ticked.includes(r.id)).length} of ${rows.length}`}
        </span>
      </legend>
      {rows.map((r) => (
        <label key={r.id} className="sy-tick">
          <input type="checkbox" checked={ticked.includes(r.id)} onChange={() => setTicked((t) => (t.includes(r.id) ? t.filter((x) => x !== r.id) : [...t, r.id]))} />
          <span>{r.text}</span>
        </label>
      ))}
    </fieldset>
  ) : null;
  return { panel, ready, pass, reset };
}
