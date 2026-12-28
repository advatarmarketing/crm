"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { dayMonth, type Offer } from "@/lib/extra/types";

type Words = "name" | "line" | "who_for" | "gets" | "price" | "start_dates" | "refunds" | "next_steps" | "welcomed_by" | "complaints";
const BOXES: { key: Words; label: string; hint?: string; max: number; rows?: number }[] = [
  { key: "name", label: "The one thing people sign up for", hint: "e.g. Beginners' course", max: 120 },
  { key: "line", label: "In one sentence", max: 300 },
  { key: "who_for", label: "Who it's for", max: 1000, rows: 2 },
  { key: "gets", label: "What they get", max: 2000, rows: 3 },
  { key: "price", label: "The price", hint: "Exactly as the client charges it", max: 300 },
  { key: "start_dates", label: "Start dates", max: 500 },
  { key: "refunds", label: "Refunds", max: 1000, rows: 2 },
  { key: "next_steps", label: "What happens after someone joins", max: 1000, rows: 2 },
  { key: "welcomed_by", label: "Who from the client welcomes them", max: 200 },
  { key: "complaints", label: "Who handles complaints", max: 300 },
];
const NEED = 10;

/** The offer sheet (0096): what we may say about a client's offer. They approve every word. */
export function OfferForm({ clientId, offer }: { clientId: string; offer: Offer | null }) {
  const start = () => ({ ...Object.fromEntries(BOXES.map((b) => [b.key, offer?.[b.key] ?? ""])), for_children: offer?.for_children ?? false, questions: [...(offer?.questions ?? []), ...Array.from({ length: Math.max(0, NEED - (offer?.questions?.length ?? 0)) }, () => ({ q: "", a: "" }))] }) as Record<Words, string> & { for_children: boolean; questions: { q: string; a: string }[] };
  const [v, setV] = useState(start);
  const [dirty, setDirty] = useState(false);
  const [yes, setYes] = useState(false);
  const [who, setWho] = useState({ name: "", where: "" });
  const { call, busy, error } = useSystem();
  const change = (p: Partial<typeof v>) => (setDirty(true), setV({ ...v, ...p }));
  const done = v.questions.filter((q) => q.q.trim() && q.a.trim()).length;
  const full = BOXES.every((b) => v[b.key].trim()) && done >= NEED;
  const save = async () => {
    const ok = await call("offer_save", { p_client: clientId, p: v });
    if (ok) setDirty(false);
    return ok;
  };
  return (
    <div className="xs-form">
      {offer?.change_note && !offer.ok_at && (
        <p className="cw-alert">
          They asked for a change: {offer.change_note}
        </p>
      )}
      {offer?.ok_at && (
        <p className="xs-ok">
          ✓ Approved by {offer.ok_name}, {dayMonth(offer.ok_at)} ({offer.ok_where?.toLowerCase()}). If you change it, they&rsquo;ll need to approve it again.
        </p>
      )}
      {BOXES.map((b) => (
        <label key={b.key}>
          <span>{b.label}</span>
          {b.rows ? <textarea rows={b.rows} maxLength={b.max} value={v[b.key]} onChange={(e) => change({ [b.key]: e.target.value })} /> : <input maxLength={b.max} placeholder={b.hint} value={v[b.key]} onChange={(e) => change({ [b.key]: e.target.value })} />}
        </label>
      ))}
      <label className="tr-check">
        <input type="checkbox" checked={v.for_children} onChange={(e) => change({ for_children: e.target.checked })} /> <span>It&rsquo;s for children, so we speak to the parent or guardian</span>
      </label>
      <details className="xs-more" open={done < NEED}>
        <summary>
          The questions people ask most: {done} of {NEED} answered
        </summary>
        <ol className="xs-qa">
          {v.questions.map((q, i) => (
            <li key={i}>
              <input aria-label={`Question ${i + 1}`} placeholder="Question" maxLength={300} value={q.q} onChange={(e) => change({ questions: v.questions.map((x, n) => (n === i ? { ...x, q: e.target.value } : x)) })} />
              <textarea aria-label={`Answer ${i + 1}`} placeholder="The client's answer" rows={2} maxLength={1000} value={q.a} onChange={(e) => change({ questions: v.questions.map((x, n) => (n === i ? { ...x, a: e.target.value } : x)) })} />
            </li>
          ))}
        </ol>
        {v.questions.length < 30 && (
          <button type="button" className="sy-linkbtn" onClick={() => change({ questions: [...v.questions, { q: "", a: "" }] })}>
            Add another
          </button>
        )}
      </details>
      <div className="sl-row">
        <button type="button" className={dirty ? "btn btn-primary" : "btn"} disabled={busy || !dirty} onClick={save}>
          {dirty ? "Save" : "Saved"}
        </button>
        {!offer?.ok_at && (
          <button type="button" className={dirty ? "btn" : "btn btn-primary"} disabled={busy || !full} onClick={async () => (!dirty || (await save())) && call("offer_ask", { p_client: clientId })}>
            {offer?.sent_at && !dirty ? "Ask them again" : "Ask the client to approve it"}
          </button>
        )}
        {!offer?.ok_at && full && !dirty && (
          <button type="button" className="sy-linkbtn" onClick={() => setYes(!yes)}>
            They said yes another way
          </button>
        )}
      </div>
      {offer?.sent_at && !offer.ok_at && !dirty && <p className="sl-hint">Sent {dayMonth(offer.sent_at)}. It&rsquo;s in their app, under Your sales.</p>}
      {!full && <p className="sl-hint">Fill in every box and {NEED} questions, then ask them.</p>}
      {yes && !offer?.ok_at && <WrittenYes v={who} set={setWho} busy={busy} save={() => call("sales_answer", { p_client: clientId, p_what: "offer", p_ok: true, p_note: null, p_name: who.name, p_where: who.where })} />}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}

export function WrittenYes({ v, set, busy, save }: { v: { name: string; where: string }; set: (v: { name: string; where: string }) => void; busy: boolean; save: () => void }) {
  return (
    <form
      className="sl-row"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input required maxLength={200} aria-label="Who said yes" placeholder="Who said yes" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />
      <input required maxLength={300} aria-label="Where it's written" placeholder="Where, e.g. WhatsApp, 6 Jan" value={v.where} onChange={(e) => set({ ...v, where: e.target.value })} />
      <button type="submit" className="btn" disabled={busy}>
        Save their yes
      </button>
    </form>
  );
}
