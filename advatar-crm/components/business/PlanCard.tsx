"use client";

import { useState } from "react";
import { quarterName, type Plan } from "@/lib/business/types";
import { Tick } from "./Tick";
import { useBiz } from "./useBiz";

/** One goal, three things, who owns each, and what we'll stop doing. Checked every Monday. */
export function PlanCard({ quarter, plan, check, week, people }: { quarter: string; plan: Plan | null; check: { on_track: boolean; note: string | null } | null; week: string; people: { id: string; name: string }[] }) {
  const { run, busy, error } = useBiz();
  const [edit, setEdit] = useState(false);
  const [goal, setGoal] = useState(plan?.goal ?? "");
  const [stop, setStop] = useState(plan?.stop ?? "");
  const [things, setThings] = useState([0, 1, 2].map((i) => plan?.things[i] ?? { text: "", owner: "" }));
  const [note, setNote] = useState(check?.note ?? "");
  const [again, setAgain] = useState(false);
  const who = (id: string) => people.find((p) => p.id === id)?.name ?? "Nobody yet";
  const saveThings = (next: Plan["things"]) => run((db) => db.from("business_plans").update({ things: next, updated_at: new Date().toISOString() }).eq("quarter", quarter));
  const say = async (ok: boolean) => {
    if (await run((db) => db.from("business_plan_checks").upsert({ week, on_track: ok, note: note.trim() || null, checked_at: new Date().toISOString() }))) setAgain(false);
  };
  return (
    <section className="card card-pad-sm xs-card" aria-label="Our plan">
      <div className="bz-top">
        <h2 className="xs-h">Our plan, {quarterName(quarter)}</h2>
        {plan && !edit && (
          <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
            Change it
          </button>
        )}
      </div>
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      {edit || !plan ? (
        !edit ? (
          <div className="sl-row">
            <p className="cw-sub">One goal, three things that get us there, and what we&rsquo;ll stop doing.</p>
            <button type="button" className="btn btn-primary" onClick={() => setEdit(true)}>
              Write the plan
            </button>
          </div>
        ) : (
          <form
            className="xs-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const rows = things.filter((t) => t.text.trim()).map((t) => ({ ...t, text: t.text.trim() }));
              if (await run((db) => db.from("business_plans").upsert({ quarter, goal: goal.trim(), things: rows, stop: stop.trim() || null, updated_at: new Date().toISOString() }))) setEdit(false);
            }}
          >
            <label>
              <span>The one goal</span>
              <input required maxLength={300} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="8 clients, all scoring 8 or more" />
            </label>
            {things.map((t, i) => (
              <div key={i} className="bz-pair">
                <input maxLength={300} value={t.text} aria-label={`Thing ${i + 1}`} placeholder={`Thing ${i + 1} that gets us there`} required={i === 0} onChange={(e) => setThings(things.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)))} />
                <select value={t.owner} aria-label={`Who owns thing ${i + 1}`} required={Boolean(t.text.trim())} onChange={(e) => setThings(things.map((x, n) => (n === i ? { ...x, owner: e.target.value } : x)))}>
                  <option value="">Who owns it?</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <label>
              <span>What we&rsquo;ll stop doing</span>
              <input maxLength={500} value={stop} onChange={(e) => setStop(e.target.value)} />
            </label>
            <div className="sl-row">
              <button className="btn btn-primary" disabled={busy}>
                Save the plan
              </button>
              <button type="button" className="sy-linkbtn" onClick={() => setEdit(false)}>
                Cancel
              </button>
            </div>
          </form>
        )
      ) : (
        <>
          <p className="bz-goal">{plan.goal}</p>
          <ul className="bz-things">
            {plan.things.map((t, i) => (
              <li key={i}>
                <Tick on={Boolean(t.done)} save={(on) => saveThings(plan.things.map((x, n) => (n === i ? { ...x, done: on } : x)))}>
                  {t.text} <span className="sl-hint">{who(t.owner)}</span>
                </Tick>
              </li>
            ))}
          </ul>
          {plan.stop && (
            <p className="xs-why">
              <strong>We&rsquo;ve stopped:</strong> {plan.stop}
            </p>
          )}
          {check && !again ? (
            <p className="bz-check">
              <span className={`pill ${check.on_track ? "pill-ok" : "pill-warn"}`}>{check.on_track ? "On track" : "Not on track"}</span> {check.note ?? "Checked this week."}{" "}
              <button type="button" className="sy-linkbtn" onClick={() => setAgain(true)}>
                Change
              </button>
            </p>
          ) : (
            <div className="xs-form bz-check">
              <strong>This week&rsquo;s check: are we on track?</strong>
              <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Anything to change?" placeholder="Anything to change? (optional)" />
              <div className="sl-row">
                <button type="button" className="btn" disabled={busy} onClick={() => say(true)}>
                  Yes, on track
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => say(false)}>
                  No
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
