"use client";

import { useMemo, useState } from "react";
import { spoken, worryOf } from "@/lib/training/types";
import type { ScriptRow } from "@/lib/sales/types";

/** Deal a worry at random, answer it, then see ours next to yours. */
export function Worries({ script, kinds }: { script: ScriptRow[]; kinds: string[] }) {
  const all = useMemo(
    () =>
      script
        .filter((s) => s.call === "worry" && !s.part_id && s.say)
        .map((s) => ({ s, w: worryOf(s.title) }))
        .filter((x): x is { s: ScriptRow; w: { kind: string; words: string } } => Boolean(x.w)),
    [script]
  );
  const names = [...new Set(all.map((x) => x.w.kind))];
  const [kind, setKind] = useState<string>(kinds.length ? kinds.join(",") : "");
  const [id, setId] = useState<string | null>(null);
  const [mine, setMine] = useState("");
  const [shown, setShown] = useState(false);
  const [count, setCount] = useState(0);
  const pool = all.filter((x) => !kind || kind.split(",").includes(x.w.kind));
  const now = all.find((x) => x.s.id === id);
  const deal = () => {
    const rest = pool.length > 1 ? pool.filter((x) => x.s.id !== id) : pool;
    setId(rest[Math.floor(Math.random() * rest.length)]?.s.id ?? null);
    setMine("");
    setShown(false);
  };
  if (!all.length) return <p className="access-note">The answers to worries aren&rsquo;t loaded yet.</p>;
  return (
    <div className="tr-learn">
      <p className="tr-shape">
        <b>1.</b> Agree with the feeling. <b>2.</b> Link it to something true. <b>3.</b> Ask a question.
      </p>
      <label className="tr-pick">
        <span>Which kind?</span>
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setId(null);
          }}
        >
          <option value="">All of them</option>
          {kinds.length > 1 && <option value={kinds.join(",")}>{kinds.join(", ").replace(/^./, (c) => c.toUpperCase())}</option>}
          {names.map((k) => (
            <option key={k} value={k}>
              {k[0].toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
      </label>
      {!now ? (
        <button type="button" className="btn btn-primary" onClick={deal} disabled={!pool.length}>
          Deal me one
        </button>
      ) : (
        <>
          <p className="sl-kicker">They say</p>
          <p className="sl-say" data-testid="worry">
            &ldquo;{now.w.words}&rdquo;
          </p>
          <label className="sl-q">
            <span>What do you say?</span>
            <textarea rows={3} value={mine} onChange={(e) => setMine(e.target.value)} disabled={shown} maxLength={1200} />
          </label>
          {shown ? (
            <div className="tr-two">
              <div>
                <b>You</b>
                <p>{mine}</p>
              </div>
              <div>
                <b>Us</b>
                <p>{spoken(now.s.say ?? "")}</p>
                {now.s.tip && <small>{now.s.tip}</small>}
              </div>
            </div>
          ) : null}
          <div className="sl-row">
            {shown ? (
              <button type="button" className="btn btn-primary" onClick={deal}>
                Next one
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={mine.trim().length < 5}
                onClick={() => {
                  setShown(true);
                  setCount(count + 1);
                }}
              >
                Show our answer
              </button>
            )}
            {count > 0 && <span className="sl-hint">{count} answered</span>}
          </div>
          {shown && <p className="sl-hint">Yours doesn&rsquo;t have to match. Did it agree, link and ask?</p>}
        </>
      )}
    </div>
  );
}
