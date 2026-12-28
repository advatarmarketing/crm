"use client";

import Link from "next/link";
import { useState } from "react";
import type { Fix, Word } from "@/lib/business/types";
import { useBiz } from "./useBiz";

const LIMIT: Record<string, string> = {
  "fix-leaving": "Clients leaving around month 3: a problem from",
  "fix-yes": "Meetings that say yes: a problem under",
  "fix-shows": "People who turn up: a problem under",
  "fix-calls": "Enquiries that become a call: a problem under",
  "fix-enquiries": "Enquiries in 30 days: a problem under",
};

/** The first problem on the way down the list. One at a time: fixing five things fixes nothing. */
export function OneThing({ fix, words }: { fix: Fix; words: Word[] }) {
  const list = words.filter((w) => w.kind === "fix");
  const word = list.find((w) => w.key === fix.key);
  const { run, busy, error } = useBiz();
  const limits = list.filter((w) => LIMIT[w.key]);
  const [n, setN] = useState<Record<string, string>>(Object.fromEntries(limits.map((w) => [w.key, String(w.meta?.n ?? "")])));
  const [saved, setSaved] = useState(false);
  return (
    <section className="card card-pad-sm xs-card bz-one" aria-label="The one thing to fix">
      <span className="bz-kicker">The one thing to fix</span>
      <h2 className="bz-big">{word?.title ?? "Nothing stands out"}</h2>
      <p>{fix.why}</p>
      {word?.body && <p className="xs-why">{word.body}</p>}
      {word?.meta?.first && (
        <p className="bz-first">
          <strong>First step:</strong> {word.meta.first}
        </p>
      )}
      {fix.who.length > 0 && (
        <div className="sl-row">
          {fix.who.map((c) => (
            <Link key={c.id} href={`/app/clients/${c.id}?tab=steps`} className="btn">
              Open {c.name}
            </Link>
          ))}
        </div>
      )}
      <details className="xs-more">
        <summary>How this was picked</summary>
        <ol className="bz-order">
          {list.map((w) => (
            <li key={w.key} data-on={w.key === fix.key || undefined}>
              {w.title}
            </li>
          ))}
        </ol>
        <p className="sl-hint">We go down this list and stop at the first problem.</p>
        {fix.unsure.length > 0 && (
          <>
            <strong>What we couldn&rsquo;t check</strong>
            <ul className="bz-unsure">
              {fix.unsure.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </>
        )}
        <form
          className="xs-form bz-limits"
          onSubmit={async (e) => {
            e.preventDefault();
            let ok = true;
            for (const w of limits) if (ok && Number(n[w.key]) !== Number(w.meta?.n)) ok = await run((db) => db.from("business_words").update({ meta: { ...w.meta, n: Number(n[w.key]) }, updated_at: new Date().toISOString() }).eq("id", w.id));
            setSaved(ok);
          }}
        >
          <strong>When it counts as a problem</strong>
          {limits.map((w) => (
            <label key={w.key} className="xs-inline">
              {LIMIT[w.key]}
              <span>
              <input required type="number" min="0" max={w.key === "fix-enquiries" ? 500 : 100} value={n[w.key]} onChange={(e) => setN({ ...n, [w.key]: e.target.value })} /> {w.key !== "fix-enquiries" && "%"}
              </span>
            </label>
          ))}
          {error && (
            <p className="cw-alert" role="alert">
              {error}
            </p>
          )}
          <div className="sl-row">
            <button className="btn" disabled={busy}>
              Save these numbers
            </button>
            {saved && <span className="xs-ok">Saved.</span>}
          </div>
        </form>
      </details>
    </section>
  );
}
