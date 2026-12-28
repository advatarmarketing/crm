"use client";

import { useState } from "react";
import { ANSWER, DECIDE, type Decision, type DecideKind } from "@/lib/business/types";
import { byWhen, DecisionWords } from "./Decisions";
import { useBiz } from "./useBiz";

/** Ask the CEO: the problem, what you'd do, why, and when it's needed by. */
export function AskCeo({ clients, client, mine, today }: { clients: { id: string; name: string }[]; client: string | null; mine: Decision[]; today: string }) {
  const { run, busy, error, setError } = useBiz();
  const blank = { kind: "", client_id: client ?? "", problem: "", suggestion: "", reason: "", day: today, time: "17:00" };
  const [v, setV] = useState(blank);
  const [sent, setSent] = useState(false);
  const box = (k: "problem" | "suggestion" | "reason", label: string) => (
    <label>
      <span>{label}</span>
      <textarea required rows={2} minLength={3} maxLength={600} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
    </label>
  );
  return (
    <>
      <section className="card card-pad-sm xs-card" aria-label="Ask the CEO">
        <p className="cw-sub">Prices and discounts, partnerships, refunds, ending a client, hiring and moving someone up are the CEO&rsquo;s to decide. Ask for anything else you&rsquo;re stuck on too.</p>
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSent(false);
            // The time they typed is UK time, wherever this phone is.
            const guess = new Date(`${v.day}T${v.time}:00Z`);
            const shown = new Date(`${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "medium" }).format(guess).replace(" ", "T")}Z`);
            const at = new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
            if (at.getTime() < Date.now()) return setError("That time has already gone.");
            if (await run((db) => db.rpc("decision_ask", { p: { ...v, needed_by: at.toISOString() } }))) {
              setV(blank);
              setSent(true);
            }
          }}
        >
          <div className="bz-pair">
            <select required value={v.kind} aria-label="What’s it about?" onChange={(e) => setV({ ...v, kind: e.target.value })}>
              <option value="">What&rsquo;s it about?</option>
              {(Object.keys(DECIDE) as DecideKind[]).map((k) => (
                <option key={k} value={k}>
                  {DECIDE[k]}
                </option>
              ))}
            </select>
            <select value={v.client_id} aria-label="Which client?" onChange={(e) => setV({ ...v, client_id: e.target.value })}>
              <option value="">Not about one client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {box("problem", "What’s the problem?")}
          {box("suggestion", "What would you do?")}
          {box("reason", "Why?")}
          <label className="xs-inline">
            I need to know by
            <input required type="date" min={today} value={v.day} aria-label="Day" onChange={(e) => setV({ ...v, day: e.target.value })} />
            <input required type="time" value={v.time} aria-label="Time" onChange={(e) => setV({ ...v, time: e.target.value })} />
          </label>
          {error && (
            <p className="cw-alert" role="alert">
              {error}
            </p>
          )}
          <div className="sl-row">
            <button className="btn btn-primary" disabled={busy}>
              Ask the CEO
            </button>
            {sent && <span className="xs-ok">Sent. You&rsquo;ll be told when there&rsquo;s an answer.</span>}
          </div>
        </form>
      </section>
      {mine.length > 0 && (
        <section className="card card-pad-sm xs-card" aria-label="What you've asked">
          <h2 className="xs-h">What you&rsquo;ve asked</h2>
          {mine.map((d) => (
            <div key={d.id} className="xs-old">
              <span>
                <span className={`pill ${d.answer === "yes" ? "pill-ok" : d.answer === "no" ? "pill-danger" : d.answer ? "pill-warn" : ""}`}>{d.answer ? ANSWER[d.answer] : "Waiting"}</span> {DECIDE[d.kind]}, by {byWhen(d.needed_by)}
              </span>
              {d.answer_note && <strong>{d.answer_note}</strong>}
              <DecisionWords d={d} client={clients.find((c) => c.id === d.client_id)?.name} />
              {!d.answer && (
                <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => run((db) => db.rpc("decision_withdraw", { p_id: d.id }))}>
                  Take it back
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
