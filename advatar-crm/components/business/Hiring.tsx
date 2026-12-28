"use client";

import Link from "next/link";
import { useState } from "react";
import { HIRE_ROLE, plural, type Hire, type HirePerson, type HireRole, type Word } from "@/lib/business/types";
import { useBiz } from "./useBiz";

const EMPTY = { role: "videographer" as HireRole, title: "", job: "", pay: "", suits: "", not_for: "" };

function PageForm({ hire, done }: { hire: Hire | null; done: () => void }) {
  const { run, busy, error } = useBiz();
  const [v, setV] = useState(hire ? { role: hire.role, title: hire.title, job: hire.job ?? "", pay: hire.pay ?? "", suits: hire.suits ?? "", not_for: hire.not_for ?? "" } : EMPTY);
  const area = (k: "job" | "suits" | "not_for", label: string, rows = 2) => (
    <label>
      <span>{label}</span>
      <textarea required rows={rows} maxLength={k === "job" ? 2000 : 1000} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
    </label>
  );
  return (
    <form
      className="xs-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run((db) => (hire ? db.from("hires").update(v).eq("id", hire.id) : db.from("hires").insert(v)))) done();
      }}
    >
      <label>
        <span>Who for?</span>
        <select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as HireRole })}>
          {Object.entries(HIRE_ROLE).map(([k, w]) => (
            <option key={k} value={k}>
              {w}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Name of the job</span>
        <input required maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </label>
      {area("job", "What they’ll do", 3)}
      <label>
        <span>The pay</span>
        <input required maxLength={300} value={v.pay} onChange={(e) => setV({ ...v, pay: e.target.value })} />
      </label>
      {area("suits", "Who it suits")}
      {area("not_for", "Who it doesn’t suit")}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      <div className="sl-row">
        <button className="btn btn-primary" disabled={busy}>
          Save the page
        </button>
        <button type="button" className="sy-linkbtn" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Person({ p, role, steps }: { p: HirePerson; role: HireRole; steps: Word[] }) {
  const { run, busy, error } = useBiz();
  const at = steps.find((s) => !p.marks[s.key]);
  const [note, setNote] = useState("");
  const marks = Object.values(p.marks);
  const avg = marks.length ? marks.reduce((s, m) => s + m.score, 0) / marks.length : null;
  const save = (patch: Partial<HirePerson>) => run((db) => db.from("hire_people").update(patch).eq("id", p.id));
  return (
    <li className="card card-pad-sm" data-off={p.out_at ? true : undefined}>
      <div className="bz-top">
        <strong>{p.name}</strong>
        <span className="sl-hint">{avg === null ? "Not marked yet" : `${avg.toFixed(1)} out of 5, over ${plural(marks.length, "step")}`}</span>
      </div>
      {(p.contact || p.video_url) && (
        <p className="sl-hint">
          {p.contact}{" "}
          {p.video_url && /^https?:\/\//.test(p.video_url) && (
            <a href={p.video_url} target="_blank" rel="noreferrer">
              Their video
            </a>
          )}
        </p>
      )}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      {!p.out_at && at && (
        <div className="xs-form">
          <div>
            <strong>
              Step {at.position}: {at.title}
            </strong>
            <p className="sl-hint">
              {at.body} {at.meta?.[role]}
            </p>
          </div>
          <input value={note} maxLength={300} aria-label="What you saw" placeholder="What you saw them do" onChange={(e) => setNote(e.target.value)} />
          <div className="bz-score" role="group" aria-label={`Mark for ${at.title}, out of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="btn"
                disabled={busy}
                aria-label={`${n} out of 5`}
                onClick={async () => {
                  if (await save({ marks: { ...p.marks, [at.key]: { score: n, ...(note.trim() ? { note: note.trim() } : {}) } } })) setNote("");
                }}
              >
                {n}
              </button>
            ))}
            <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => save({ out_at: new Date().toISOString() })}>
              Not this time
            </button>
          </div>
        </div>
      )}
      {!p.out_at && !at && <p className="xs-ok">All seven steps done.</p>}
      {p.out_at && (
        <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => save({ out_at: null })}>
          Bring them back
        </button>
      )}
      {marks.length > 0 && (
        <details className="xs-more">
          <summary>Their marks</summary>
          <ul className="xs-lines">
            {steps
              .filter((s) => p.marks[s.key])
              .map((s) => (
                <li key={s.key}>
                  <strong>{s.title}:</strong> {p.marks[s.key].score} out of 5{p.marks[s.key].note ? `. ${p.marks[s.key].note}` : ""}
                  <button
                    type="button"
                    className="sy-linkbtn"
                    disabled={busy}
                    onClick={() => {
                      const { [s.key]: _, ...rest } = p.marks;
                      save({ marks: rest });
                    }}
                  >
                    Mark again
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Open({ hire, people, steps }: { hire: Hire; people: HirePerson[]; steps: Word[] }) {
  const { run, busy, error } = useBiz();
  const [edit, setEdit] = useState(false);
  const [end, setEnd] = useState(false);
  const [result, setResult] = useState("");
  const [copied, setCopied] = useState(false);
  const [v, setV] = useState({ name: "", contact: "", video_url: "" });
  const page = `${hire.title}\n\nWhat you’ll do\n${hire.job}\n\nThe pay\n${hire.pay}\n\nThis suits you if\n${hire.suits}\n\nThis isn’t for you if\n${hire.not_for}\n\nTo apply, send us a 60-second video about you.`;
  const inn = people.filter((p) => !p.out_at);
  return (
    <section className="card card-pad-sm xs-card" aria-label={`Hiring: ${hire.title}`}>
      <div className="bz-top">
        <h2 className="xs-h">Hiring: {hire.title}</h2>
        <span className="pill">{HIRE_ROLE[hire.role]}</span>
      </div>
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      {edit ? (
        <PageForm hire={hire} done={() => setEdit(false)} />
      ) : (
        <details className="xs-more">
          <summary>The page to share</summary>
          <p className="xs-say">{page}</p>
          <div className="sl-row">
            <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(page).then(() => setCopied(true))}>
              {copied ? "Copied" : "Copy it"}
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
              Change it
            </button>
          </div>
        </details>
      )}
      <form
        className="xs-form bz-add"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run((db) => db.from("hire_people").insert({ hire_id: hire.id, name: v.name.trim(), contact: v.contact.trim() || null, video_url: v.video_url.trim() || null }))) setV({ name: "", contact: "", video_url: "" });
        }}
      >
        <strong>Add someone who applied</strong>
        <input required maxLength={120} value={v.name} aria-label="Their name" placeholder="Their name" onChange={(e) => setV({ ...v, name: e.target.value })} />
        <div className="bz-pair">
          <input maxLength={200} value={v.contact} aria-label="Phone or email" placeholder="Phone or email" onChange={(e) => setV({ ...v, contact: e.target.value })} />
          <input type="url" maxLength={500} value={v.video_url} aria-label="Link to their video" placeholder="Link to their video" onChange={(e) => setV({ ...v, video_url: e.target.value })} />
        </div>
        <button className="btn" disabled={busy}>
          Add them
        </button>
      </form>
      <p className="sl-hint">Mark everyone on the same seven steps, on the work and nothing else. Only write what you need: it&rsquo;s all deleted when you finish.</p>
      <ul className="bz-list">
        {[...inn, ...people.filter((p) => p.out_at)].map((p) => (
          <Person key={p.id} p={p} role={hire.role} steps={steps} />
        ))}
      </ul>
      {end ? (
        <form
          className="xs-form"
          onSubmit={(e) => {
            e.preventDefault();
            run((db) => db.rpc("hire_finish", { p_hire: hire.id, p_result: result }));
          }}
        >
          <p>
            This deletes the details of {people.length ? `everyone who applied (${people.length})` : "everyone who applied"} for good. The job page stays.
          </p>
          <input value={result} maxLength={300} aria-label="How it ended" placeholder="How it ended, like “Hired one videographer”" onChange={(e) => setResult(e.target.value)} />
          <div className="sl-row">
            <button className="btn btn-primary" disabled={busy}>
              Finish and delete their details
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setEnd(false)}>
              Not yet
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="sy-linkbtn" onClick={() => setEnd(true)}>
          We&rsquo;re done hiring
        </button>
      )}
    </section>
  );
}

/** Hiring, off until it's needed (0097). Seven steps, the same for everyone. */
export function Hiring({ hires, people, words }: { hires: Hire[]; people: HirePerson[]; words: Word[] }) {
  const [start, setStart] = useState(false);
  const steps = words.filter((w) => w.kind === "hire").sort((a, b) => a.position - b.position);
  const open = hires.filter((h) => !h.closed_at);
  const past = hires.filter((h) => h.closed_at);
  return (
    <>
      {open.map((h) => (
        <Open key={h.id} hire={h} people={people.filter((p) => p.hire_id === h.id)} steps={steps} />
      ))}
      <section className="card card-pad-sm xs-card" aria-label="Hiring">
        <h2 className="xs-h">{open.length ? "Hiring for something else too?" : "Hiring"}</h2>
        {start ? (
          <PageForm hire={null} done={() => setStart(false)} />
        ) : (
          <>
            <details className="xs-more">
              <summary>The seven steps</summary>
              <ol className="xs-qa">
                {steps.map((s) => (
                  <li key={s.key}>
                    <strong>{s.title}</strong>
                    <br />
                    <span className="sl-hint">{s.body}</span>
                  </li>
                ))}
              </ol>
            </details>
            <div className="sl-row">
              <button type="button" className="btn btn-primary" onClick={() => setStart(true)}>
                We&rsquo;re hiring
              </button>
              <Link href="/app/journey">See who&rsquo;s ready to move up</Link>
            </div>
          </>
        )}
        {past.length > 0 && (
          <p className="sl-hint">
            Before: {past.map((h) => `${h.title}, ${plural(h.seen ?? 0, "person", "people")} applied${h.result ? `. ${h.result}` : ""}`).join("; ")}
          </p>
        )}
      </section>
    </>
  );
}
