"use client";

import { useState } from "react";
import { monthName, plural, pounds, type Num, type Win } from "@/lib/business/types";
import { dayWords } from "@/lib/happy/types";
import { useBiz } from "./useBiz";

/** This month and the last 3. Always the counts; a percentage only from 5 up. */
export function NumbersCard({ rows, months, unmarked }: { rows: Num[]; months: string[]; unmarked: { id: string; client: string; day: string }[] }) {
  const { run, busy, error } = useBiz();
  const few = rows.some((r) => r.cells.some((c) => c.few));
  return (
    <section className="card card-pad-sm xs-card" aria-label="The 8 numbers">
      <h2 className="xs-h">The 8 numbers</h2>
      <div className="bz-table" role="region" aria-label="The 8 numbers, month by month" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Number</span>
              </th>
              {months.map((m, i) => (
                <th key={m} scope="col">
                  {i ? monthName(m) : "This month"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i} data-label={i ? monthName(months[i]) : "This month"}>
                    <b>
                      {c.main}
                      {c.few && <sup aria-label="too few to tell yet">*</sup>}
                    </b>
                    {c.sub && <span>{c.sub}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {few && <p className="sl-hint">* Too few to tell yet. Under 5, one person changes everything.</p>}
      {unmarked.length > 0 && (
        <div className="bz-mark">
          <strong>Did they turn up?</strong>
          {error && (
            <p className="cw-alert" role="alert">
              {error}
            </p>
          )}
          <ul className="xs-owed">
            {unmarked.map((u) => (
              <li key={u.id}>
                <div>
                  <strong>{u.client}</strong>
                  <span className="sl-hint">Call on {dayWords(u.day)}</span>
                </div>
                <span className="xs-yesno">
                  {[true, false].map((came) => (
                    <button key={String(came)} type="button" className="btn" disabled={busy} onClick={() => run((db) => db.from("call_shows").upsert({ event_id: u.id, came, marked_at: new Date().toISOString() }))}>
                      {came ? "Yes" : "No"}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** What a new client costs to win. Blank until the CEO says what we spent. */
export function WinCost({ win }: { win: Win }) {
  const { run, busy, error } = useBiz();
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(win.months.map((m) => [m.month, m.amount === null ? "" : String(m.amount)])));
  const entered = win.months.some((m) => m.amount !== null);
  const save = async (m: string) => {
    const was = win.months.find((x) => x.month === m)!.amount;
    if (v[m].trim() === "" ? was === null : Number(v[m]) === was) return;
    await run((db) => (v[m].trim() === "" ? db.from("business_spend").delete().eq("month", m) : db.from("business_spend").upsert({ month: m, amount: Number(v[m]), updated_at: new Date().toISOString() })));
  };
  return (
    <section className="card card-pad-sm xs-card" aria-label="What a new client costs us">
      <h2 className="xs-h">What a new client costs us to win</h2>
      {entered ? (
        <dl className="xs-numbers">
          <div>
            <dt>Each new client cost</dt>
            <dd>{win.each === null ? "–" : pounds(win.each)}</dd>
          </div>
          <div>
            <dt>Paid in their first 30 days</dt>
            <dd>{win.first30 === null ? "–" : pounds(win.first30)}</dd>
          </div>
        </dl>
      ) : (
        <p className="cw-sub">Put in what we spent on getting clients (ads, tools, events) and it works itself out.</p>
      )}
      {entered && (
        <p className="sl-hint">
          {pounds(win.spent)} spent in the months you&rsquo;ve filled in, and {win.clients ? plural(win.clients, "new client") : "no new clients"}.{win.first30n ? ` The first 30 days are from ${plural(win.first30n, "client")}${win.first30n < 5 ? ", too few to tell yet" : ""}.` : ""}
        </p>
      )}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      <div className="bz-spend xs-form">
        {win.months.map((m, i) => (
          <label key={m.month}>
            <span>{i ? monthName(m.month) : "This month"}</span>
            <span className="bz-money">
              £
              <input type="number" min="0" step="0.01" inputMode="decimal" disabled={busy} value={v[m.month]} aria-label={`Spent in ${monthName(m.month, true)}`} onChange={(e) => setV({ ...v, [m.month]: e.target.value })} onBlur={() => save(m.month)} />
            </span>
            <span className="sl-hint">{plural(m.joined, "joined", "joined")}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
