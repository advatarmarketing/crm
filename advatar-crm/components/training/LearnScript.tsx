"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { KNOWN, spoken } from "@/lib/training/types";
import type { ScriptRow } from "@/lib/sales/types";
import { rpc } from "./rpc";

const LEVELS = [0, 25, 50, 75, 100];
const GROUPS: { name: string; keys: (s: ScriptRow, first: string, last: string) => boolean }[] = [
  { name: "Intro", keys: (s, first) => s.id === first },
  { name: "Discovery", keys: (s, first) => s.call === "discovery" && s.id !== first },
  { name: "Pitch", keys: (s, _f, price) => s.call === "meeting" && s.id !== price },
  { name: "Close", keys: (s, _f, price) => s.id === price },
];

/** Always the same words for the same line, spread evenly, so each step hides a few more. */
const order = (i: number, w: string) => ((i * 37 + w.length * 17 + (w.charCodeAt(0) || 0)) % 100) + 1;

/** Learn a part by heart: more words disappear each time until it's all from memory. */
export function LearnScript({ script, learned: first, open }: { script: ScriptRow[]; learned: Record<string, { streak: number; best: number }>; open: string | null }) {
  const router = useRouter();
  const lines = useMemo(() => {
    const parts = script.filter((s) => !s.part_id && (s.call === "discovery" || s.call === "meeting"));
    return parts
      .map((s) => ({ s, text: s.say ? spoken(s.say) : s.call === "discovery" ? script.filter((q) => q.part_id === s.id).map((q) => spoken(q.title)).join("\n") : "" }))
      .filter((l) => l.text);
  }, [script]);
  const intro = lines.find((l) => l.s.call === "discovery")?.s.id ?? "";
  const price = lines.find((l) => l.s.call === "meeting" && /price/i.test(l.s.title))?.s.id ?? "";
  const [learned, setLearned] = useState(first);
  const [id, setId] = useState(lines.find((l) => l.s.id === open || l.s.key === open)?.s.id ?? intro);
  const [level, setLevel] = useState(0);
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const line = lines.find((l) => l.s.id === id);
  if (!line) return <p className="access-note">The scripts aren&rsquo;t loaded yet.</p>;
  const hide = peek ? 0 : LEVELS[level];
  const mine = learned[id] ?? { streak: 0, best: 0 };
  const pick = (x: string) => {
    setId(x);
    setLevel((learned[x]?.best ?? 0) > 0 ? 4 : 0);
    setPeek(false);
    setError(null);
  };

  async function said(ok: boolean) {
    setPeek(false);
    setError(null);
    if (level < 4) return setLevel(ok ? level + 1 : Math.max(0, level - 1));
    setBusy(true);
    const r = await rpc<number>("training_said", { p_script: id, p_ok: ok });
    setBusy(false);
    if (r.error) return setError(r.error);
    const streak = r.data ?? 0;
    setLearned({ ...learned, [id]: { streak, best: Math.max(mine.best, streak) } });
    if (!ok) setLevel(2);
    if (streak === KNOWN) router.refresh();
  }

  let n = 0;
  return (
    <div className="tr-learn">
      <label className="tr-pick">
        <span>Which part?</span>
        <select value={id} onChange={(e) => pick(e.target.value)}>
          {GROUPS.map((g) => {
            const own = lines.filter((l) => g.keys(l.s, intro, price));
            return own.length ? (
              <optgroup key={g.name} label={g.name}>
                {own.map((l) => (
                  <option key={l.s.id} value={l.s.id}>
                    {l.s.title}
                    {(learned[l.s.id]?.best ?? 0) >= KNOWN ? " (known)" : ""}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      <p className="sl-kicker">{level === 0 ? "Read it out loud" : level === 4 ? `From memory: ${Math.min(mine.streak, KNOWN)} of ${KNOWN} in a row` : `Say it out loud. Some words are hidden (${level} of 4)`}</p>
      <div className="sl-say" data-testid="learn-words">
        {line.text.split("\n").map((row, r) => (
          <p key={r} className="tr-line">
            {row.split(/(\s+)/).map((w, i) => {
              if (!w.trim()) return w;
              const gone = hide > 0 && order(n++, w) <= hide;
              return gone ? (
                <span key={i} className="tr-gone" style={{ width: `${Math.max(1.4, w.length * 0.56)}em` }} aria-label="hidden word" />
              ) : (
                w
              );
            })}
          </p>
        ))}
      </div>
      {line.s.tip && <p className="sl-tip">{line.s.tip}</p>}
      <div className="sl-row">
        <button type="button" className="btn btn-primary" disabled={busy || peek} onClick={() => said(true)}>
          {level === 0 ? "I've read it" : "Said it, no mistakes"}
        </button>
        {level > 0 && (
          <button type="button" className="btn" disabled={busy} onClick={() => said(false)}>
            I got stuck
          </button>
        )}
        {level > 0 && (
          <button type="button" className="sy-linkbtn" onClick={() => setPeek(!peek)}>
            {peek ? "Hide it again" : "Show me"}
          </button>
        )}
      </div>
      {mine.best >= KNOWN && <p className="tr-ok">You know this one by heart.</p>}
      {error && <p className="sy-error" role="alert">{error}</p>}
      <p className="sl-hint">Words in [brackets] are theirs, like their name. Be honest with yourself: it&rsquo;s your call it helps.</p>
    </div>
  );
}
