"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { cash, dayMonth, type OwedRow, type Terms } from "@/lib/extra/types";

/** What a client owes us for the sales we closed (0096). CEO only, here and in the database. */
export function Owed({ clientId, rows, terms }: { clientId: string; rows: OwedRow[]; terms: Terms }) {
  const { call, busy, error } = useSystem();
  const [why, setWhy] = useState<{ id: string; on: boolean; words: string } | null>(null);
  const [sure, setSure] = useState(false);
  const due = rows.filter((r) => Number(r.due) !== 0);
  const total = due.reduce((t, r) => t + Number(r.due), 0);
  const currency = rows[0]?.currency ?? "GBP";
  const state = (r: OwedRow): string =>
    r.settled_at
      ? r.refunded_at && !r.given_back_at && terms.refund_off
        ? "Refunded after we were paid, so it comes off"
        : r.given_back_at
          ? "Refunded, and taken off"
          : `Paid to us ${dayMonth(r.settled_at)}`
      : r.existing
        ? "Already their customer, so it doesn't count"
        : r.refunded_at && terms.refund_off
          ? "Refunded, so it doesn't count"
          : !r.counts
            ? r.why ? `Doesn't count: ${r.why}` : "Not from us, so it doesn't count"
            : r.why ? `Counts: ${r.why}` : "From us";
  return (
    <div className="xs-form">
      <p className="xs-total" data-testid="owed-total">
        <strong>{cash(total, currency)}</strong> {total < 0 ? "to give back" : "owed to us"}
      </p>
      <p className="sl-hint">
        {terms.share ? `${Number(terms.share)}% of each sale` : `${cash(Number(terms.per_sale), currency)} for each sale`}. {terms.paid_when}. What counts: {terms.counts}
      </p>
      {rows.length === 0 && <p className="cw-empty">No sales yet.</p>}
      <ul className="xs-owed">
        {rows.map((r) => (
          <li key={r.lead_id} data-off={(Number(r.due) === 0 && !r.settled_at) || undefined}>
            <div>
              <strong>{r.name ?? "No name"}</strong>
              <span>
                {dayMonth(r.won_at)}, {r.value === null ? "no value yet" : cash(Number(r.value), r.currency)}
              </span>
              <span className="sl-hint">{state(r)}</span>
            </div>
            <b>{Number(r.due) !== 0 ? cash(Number(r.due), r.currency) : r.settled_at && !r.given_back_at ? cash(Number(r.settled_amount), r.currency) : "–"}</b>
            <div className="sl-row">
              {!r.settled_at && !r.existing && (
                <button type="button" className="sy-linkbtn" onClick={() => setWhy(why?.id === r.lead_id ? null : { id: r.lead_id, on: !r.counts, words: "" })}>
                  {r.counts ? "Doesn't count" : "It does count"}
                </button>
              )}
              {!r.settled_at && (
                <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("sales_owed_set", { p_lead: r.lead_id, p_what: "existing", p_on: !r.existing, p_why: null })}>
                  {r.existing ? "They weren't a customer before" : "Already their customer"}
                </button>
              )}
              {!r.given_back_at && (
                <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("sales_owed_set", { p_lead: r.lead_id, p_what: "refunded", p_on: !r.refunded_at, p_why: null })}>
                  {r.refunded_at ? "Not refunded" : "Refunded"}
                </button>
              )}
            </div>
            {why?.id === r.lead_id && (
              <form
                className="sl-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await call("sales_owed_set", { p_lead: r.lead_id, p_what: "counts", p_on: why.on, p_why: why.words })) setWhy(null);
                }}
              >
                <input required maxLength={300} aria-label="Why" placeholder="Why, in a few words" value={why.words} onChange={(e) => setWhy({ ...why, words: e.target.value })} />
                <button type="submit" className="btn" disabled={busy}>
                  Save
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {due.length > 0 && (
        <div className="sl-row">
          {sure ? (
            <>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={async () => (await call("sales_owed_paid", { p_client: clientId, p_leads: due.map((r) => r.lead_id) })) && setSure(false)}>
                Yes, {cash(total, currency)} is settled
              </button>
              <button type="button" className="sy-linkbtn" onClick={() => setSure(false)}>
                Not yet
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => setSure(true)}>
              They&rsquo;ve paid us
            </button>
          )}
          <span className="sl-hint">Once it&rsquo;s marked paid, the amounts can&rsquo;t change.</span>
        </div>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
