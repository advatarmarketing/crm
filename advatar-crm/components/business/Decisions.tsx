"use client";

import Link from "next/link";
import { useState } from "react";
import { ANSWER, DECIDE, type Decision } from "@/lib/business/types";
import { useBiz } from "./useBiz";

export const byWhen = (t: string) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export function DecisionWords({ d, client }: { d: Decision; client?: string | null }) {
  return (
    <dl className="bz-ask">
      {client && (
        <div>
          <dt>Client</dt>
          <dd>{client}</dd>
        </div>
      )}
      <div>
        <dt>Problem</dt>
        <dd>{d.problem}</dd>
      </div>
      <div>
        <dt>Suggestion</dt>
        <dd>{d.suggestion}</dd>
      </div>
      <div>
        <dt>Why</dt>
        <dd>{d.reason}</dd>
      </div>
    </dl>
  );
}

function One({ d, who, client, now }: { d: Decision; who: string; client: string | null; now: number }) {
  const { run, busy, error, setError } = useBiz();
  const [note, setNote] = useState("");
  const late = Date.parse(d.needed_by) < now;
  const answer = (a: keyof typeof ANSWER) => {
    if (a === "no" && !note.trim()) return setError("Say why in the box, so they know for next time.");
    run((db) => db.rpc("decision_answer", { p_id: d.id, p_answer: a, p_note: note }));
  };
  return (
    <li className="card card-pad-sm">
      <div className="bz-top">
        <strong>{DECIDE[d.kind]}</strong>
        <span className={`pill ${late ? "pill-danger" : ""}`}>{late ? "Was needed" : "Needed"} by {byWhen(d.needed_by)}</span>
      </div>
      <p className="sl-hint">From {who}</p>
      <DecisionWords d={d} client={client} />
      <div className="xs-form">
        <input value={note} maxLength={600} aria-label="Anything to add" placeholder="Anything to add (needed for a no)" onChange={(e) => setNote(e.target.value)} />
        {error && (
          <p className="cw-alert" role="alert">
            {error}
          </p>
        )}
        <div className="sl-row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => answer("yes")}>
            Yes
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => answer("no")}>
            No
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => answer("talk")}>
            Talk to me
          </button>
        </div>
      </div>
    </li>
  );
}

/** Everything only the CEO can decide: what the team has asked, and what's already waiting elsewhere. */
export function Decisions({ list, waiting, names, clients, now }: { list: Decision[]; waiting: { id: string; title: string; sub: string; href: string }[]; names: Record<string, string>; clients: Record<string, string>; now: number }) {
  // "Talk to me" stays here until it's a yes or a no.
  const open = list.filter((d) => !d.answer);
  const talk = list.filter((d) => d.answer === "talk");
  const done = list.filter((d) => d.answer === "yes" || d.answer === "no").sort((a, b) => (a.answered_at! < b.answered_at! ? 1 : -1));
  const who = (d: Decision) => (d.asked_by ? names[d.asked_by] ?? "Someone" : "Someone who’s left");
  const row = (d: Decision) => <One key={d.id} d={d} who={who(d)} client={d.client_id ? clients[d.client_id] ?? null : null} now={now} />;
  return (
    <div className="xs">
      {!open.length && !waiting.length && !talk.length && <p className="access-note">Nothing needs you right now. When someone presses &ldquo;Ask the CEO&rdquo;, it lands here.</p>}
      {waiting.length > 0 && (
        <section className="card card-pad-sm xs-card" aria-label="Waiting for you elsewhere">
          <h2 className="xs-h">Waiting for you</h2>
          <ul className="xs-owed">
            {waiting.map((w) => (
              <li key={w.id}>
                <div>
                  <strong>{w.title}</strong>
                  <span className="sl-hint">{w.sub}</span>
                </div>
                <Link href={w.href}>Open</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open.length > 0 && <ul className="bz-list">{open.map(row)}</ul>}
      {talk.length > 0 && (
        <>
          <h2 className="xs-h">To talk through</h2>
          <ul className="bz-list">{talk.map(row)}</ul>
        </>
      )}
      {done.length > 0 && (
        <details className="card card-pad-sm xs-card">
          <summary>What you&rsquo;ve decided</summary>
          {done.slice(0, 30).map((d) => (
            <div key={d.id} className="xs-old">
              <span>
                <strong>{ANSWER[d.answer!]}</strong> to {who(d)}, {byWhen(d.answered_at!)}
              </span>
              <DecisionWords d={d} client={d.client_id ? clients[d.client_id] ?? null : null} />
              {d.answer_note && <span className="xs-why">You said: {d.answer_note}</span>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
