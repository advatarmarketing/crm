"use client";

import { plain } from "@/lib/plain-error";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";
import type { Check } from "./CheckList";

interface Look {
  at: string;
  by: string | null;
  alone: boolean;
}

/**
 * The second look (0093): someone who didn't make this version watches it
 * before the client does. `children` is the approve button, which shows once
 * that's done. Until the list has been loaded, it shows straight away.
 */
export function SecondLook({ submissionId, version, children, onLooked }: { submissionId: string; version: number; children?: React.ReactNode; onLooked?: () => void }) {
  const [state, setState] = useState<"loading" | "off" | "on">("loading");
  const [items, setItems] = useState<Check[]>([]);
  const [look, setLook] = useState<Look | null>(null);
  const [mine, setMine] = useState(false);
  const [ceo, setCeo] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [alone, setAlone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createClient() as any;
    const uid = (await db.auth.getUser()).data.user?.id;
    const [list, looks, made, me] = await Promise.all([
      db.from("system_checks").select("id, text, hint").eq("list", "second").eq("active", true).order("position"),
      db.from("second_looks").select("looked_by, looked_at, alone").eq("submission_id", submissionId).eq("version", version).maybeSingle(),
      db.from("submission_versions").select("submitted_by").eq("submission_id", submissionId).eq("version", version).maybeSingle(),
      db.from("profiles").select("role").eq("id", uid).maybeSingle(),
    ]);
    if (list.error || !list.data?.length) return setState("off");
    setItems(list.data);
    setMine(made.data?.submitted_by === uid);
    setCeo(me.data?.role === "ceo");
    if (looks.data) {
      const { data: p } = looks.data.looked_by ? await db.from("team_directory").select("full_name").eq("id", looks.data.looked_by).maybeSingle() : { data: null };
      setLook({ at: looks.data.looked_at, alone: looks.data.alone, by: looks.data.looked_by === uid ? "you" : p?.full_name?.trim() || null });
    } else setLook(null);
    setState("on");
  }, [submissionId, version]);
  useEffect(() => {
    setTicked([]);
    setAlone(false);
    load().catch(() => setState("off"));
  }, [load]);

  if (state === "loading") return null;
  if (state === "off") return <>{children}</>;
  if (look)
    return (
      <>
        <p className="pk-looked">
          ✓ {look.alone ? "Checked by the CEO, who also added it" : `Second look done${look.by ? ` by ${look.by}` : ""}`}
        </p>
        {children}
      </>
    );
  if (mine && !(ceo && alone))
    return (
      <div className="pk-look">
        <strong>Someone else watches this one first</strong>
        <p>You added this version, so a second person checks it before the client sees it.</p>
        {ceo && (
          <button type="button" className="sy-linkbtn" onClick={() => setAlone(true)}>
            Nobody else can? Check it yourself
          </button>
        )}
      </div>
    );

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await (createClient() as any).rpc("second_look", { p_submission: submissionId, p_items: ticked, p_alone: alone });
      if (e) throw new Error(plainError(e.message));
      await load();
      onLooked?.();
    } catch (e) {
      setError(e instanceof Error && !/fetch/i.test(e.message) ? plain(e) : "That didn't save. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pk-look" role="group" aria-label="Second look">
      <strong>Second look, before the client sees it</strong>
      <p>Watch it all the way through, then tick each one.</p>
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            <label className="sy-tick">
              <input type="checkbox" checked={ticked.includes(i.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, i.id] : ticked.filter((x) => x !== i.id))} />
              <span>
                {i.text}
                {i.hint && <small>{i.hint}</small>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-primary" onClick={save} disabled={busy || ticked.length < items.length}>
        {busy ? "Saving…" : "I've watched it, it's right"}
      </button>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
