"use client";

import { useState } from "react";
import { plural, type Size, type Word } from "@/lib/business/types";
import { useBiz } from "./useBiz";

/** Where we are, and what has to be true for 2 months before the next size. */
export function NextSize({ size, words }: { size: Size; words: Word[] }) {
  const { run, busy, error } = useBiz();
  const sizes = words.filter((w) => w.kind === "size").sort((a, b) => a.position - b.position);
  const [v, setV] = useState<Record<string, { to: string; n: Record<string, string>; body: string }>>(
    Object.fromEntries(sizes.map((s) => [s.id, { to: s.meta?.to == null ? "" : String(s.meta.to), body: s.body ?? "", n: Object.fromEntries((s.meta?.move ?? []).filter((m: { n?: number }) => m.n != null).map((m: { key: string; n: number }) => [m.key, String(m.n)])) }]))
  );
  const [saved, setSaved] = useState(false);
  const range = (i: number) => (sizes[i].meta?.to == null ? `${sizes[i - 1]?.meta?.to ?? 0} clients and up` : i ? `${sizes[i - 1].meta.to} to ${sizes[i].meta.to} clients` : `Up to ${sizes[i].meta.to} clients`);
  return (
    <>
      <section className="card card-pad-sm xs-card" aria-label="Where we are">
        <span className="bz-kicker">
          {size.range}. You have {size.active}.
        </span>
        <h2 className="bz-big">{size.now.title}</h2>
        <p>{size.now.body}</p>
        {(size.now.meta?.who ?? []).length > 0 && (
          <ul className="bz-who">
            {(size.now.meta.who as string[]).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {error && (
          <p className="cw-alert" role="alert">
            {error}
          </p>
        )}
        {size.moves.length > 0 && size.next && (
          <>
            <h3 className="bz-h3">Before you move on to &ldquo;{size.next.title}&rdquo;</h3>
            <ul className="xs-ready">
              {size.moves.map((m) => (
                <li key={m.key} data-done={m.ok || undefined} className="bz-move">
                  <span className="xs-tick" data-done={m.ok || undefined} aria-label={m.ok ? "True today" : "Not yet"}>
                    {m.ok ? "✓" : ""}
                  </span>
                  <div>
                    <strong>{m.text}</strong>
                    <span className="sl-hint">
                      {m.detail}
                      {m.ok && ` ${m.days === null ? "Counting starts tomorrow." : m.days >= 60 ? "True for over 2 months." : `True for ${plural(m.days, "day")} so far.`}`}
                    </span>
                    {m.key === "away" && (
                      <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => run((db) => db.rpc("business_say", { p_key: "away", p_ok: !m.ok }))}>
                        {m.ok ? "Not any more" : "Yes, I could"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className={size.ready ? "xs-ok" : "sl-hint"}>{size.ready ? `Everything has been true for 2 months. You’re ready for “${size.next.title}”.` : "Move on when every line has been true for 2 months."}</p>
          </>
        )}
      </section>
      <details className="card card-pad-sm xs-card">
        <summary>All the sizes, and change the numbers</summary>
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            let ok = true;
            for (const s of sizes) {
              const x = v[s.id];
              const meta = { ...s.meta, to: x.to.trim() === "" ? null : Number(x.to), move: (s.meta?.move ?? []).map((m: { key: string; n?: number }) => (m.n != null ? { ...m, n: Number(x.n[m.key]) || m.n } : m)) };
              if (ok && (JSON.stringify(meta) !== JSON.stringify(s.meta) || x.body !== (s.body ?? ""))) ok = await run((db) => db.from("business_words").update({ meta, body: x.body.trim() || null, updated_at: new Date().toISOString() }).eq("id", s.id));
            }
            setSaved(ok);
          }}
        >
          {sizes.map((s, i) => (
            <fieldset key={s.id} className="bz-size" data-on={s.id === size.now.id || undefined}>
              <legend>
                {s.title} <span className="sl-hint">{range(i)}</span>
              </legend>
              <label>
                <span>Focus</span>
                <textarea rows={2} maxLength={2000} value={v[s.id].body} onChange={(e) => setV({ ...v, [s.id]: { ...v[s.id], body: e.target.value } })} />
              </label>
              {s.meta?.to != null && (
                <label className="xs-inline">
                  Up to
                  <input required type="number" min="1" max="500" value={v[s.id].to} onChange={(e) => setV({ ...v, [s.id]: { ...v[s.id], to: e.target.value } })} /> clients
                </label>
              )}
              {((s.meta?.move ?? []) as { key: string; t: string; n?: number }[]).map((m) =>
                m.n != null ? (
                  <label key={m.key} className="xs-inline">
                    {m.key === "scores" ? "Everyone scores at least" : "Meetings closed without you:"}
                    <input required type="number" min="1" max={m.key === "scores" ? 10 : 50} value={v[s.id].n[m.key]} onChange={(e) => setV({ ...v, [s.id]: { ...v[s.id], n: { ...v[s.id].n, [m.key]: e.target.value } } })} />
                  </label>
                ) : null
              )}
            </fieldset>
          ))}
          <div className="sl-row">
            <button className="btn" disabled={busy}>
              Save
            </button>
            {saved && <span className="xs-ok">Saved.</span>}
          </div>
        </form>
      </details>
    </>
  );
}
