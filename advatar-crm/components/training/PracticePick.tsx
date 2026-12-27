"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PRACTICE_NAME, type PracticeClient, type PracticeKind, type PracticeRun, type TrainingItem } from "@/lib/training/types";
import { rpc, saveRow } from "./rpc";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/** Who to practise with, and the calls so far. */
export function PracticePick({ clients, runs, test, isCeo }: { clients: PracticeClient[]; runs: PracticeRun[]; /** Taking a test: only then. */ test: TrainingItem | null; isCeo: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState<PracticeKind>(test?.test ?? "discovery");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const open = runs.find((r) => !r.finished_at && (!test || r.test_item === test.id));
  async function start(c: PracticeClient) {
    setBusy(true);
    setError(null);
    const r = await rpc<string>("practice_start", { p_client: c.id, p_kind: kind, p_item: test?.id ?? null });
    if (r.data) return router.push(`/app/journey/sales/practice/${r.data}`);
    setBusy(false);
    setError(r.error ?? "Couldn't start the call.");
  }
  if (!clients.length) return <p className="access-note">The practice clients aren&rsquo;t loaded yet.</p>;
  return (
    <div className="tr-learn">
      {test ? (
        <p className="tr-test">
          <b>{test.title}.</b> {test.done_when} Once you start, it counts.
        </p>
      ) : (
        <fieldset className="tr-kinds">
          <legend>Which call?</legend>
          {(Object.keys(PRACTICE_NAME) as PracticeKind[]).map((k) => (
            <label key={k}>
              <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
              {PRACTICE_NAME[k]}
            </label>
          ))}
        </fieldset>
      )}
      {open && (
        <p className="tr-focus">
          You&rsquo;re in the middle of a call with {open.client_name}. <Link href={`/app/journey/sales/practice/${open.id}`}>Carry on</Link>
        </p>
      )}
      <ul className="tr-clients">
        {clients.map((c) =>
          edit === c.id ? (
            <li key={c.id} className="card card-pad-sm">
              <ClientEdit c={c} close={() => setEdit(null)} />
            </li>
          ) : (
            <li key={c.id} className="card card-pad-sm">
              <div>
                <strong>{c.name}</strong> {c.hard && <span className="pill pill-warn">Hard</span>}
                <p>{c.who}</p>
              </div>
              <div className="sl-row">
                <button type="button" className="btn btn-primary" disabled={busy || (test?.test === "full" && !c.hard)} onClick={() => start(c)}>
                  {test ? "Start the test" : "Call them"}
                </button>
                {isCeo && (
                  <button type="button" className="sy-linkbtn" onClick={() => setEdit(c.id)}>
                    Edit
                  </button>
                )}
              </div>
            </li>
          )
        )}
      </ul>
      {test?.test === "full" && <p className="sl-hint">This test is with a hard client.</p>}
      {error && <p className="sy-error" role="alert">{error}</p>}
      <p className="sl-hint">It&rsquo;s practice. A computer plays the client, so nothing you say goes to a real person.</p>
      {runs.some((r) => r.finished_at) && (
        <div>
          <h3 className="tr-h">Your calls so far</h3>
          <ul className="tr-runs">
            {runs
              .filter((r) => r.finished_at)
              .map((r) => (
                <li key={r.id}>
                  <Link href={`/app/journey/sales/practice/${r.id}`}>
                    {r.client_name}, {day(r.started_at)}
                  </Link>
                  <span>
                    {r.test_item ? "Test. " : ""}
                    <b>{r.score}</b> out of 10
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ClientEdit({ c, close }: { c: PracticeClient; close: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ name: c.name, who: c.who, opener: c.opener ?? "", brief: c.brief ?? "", hard: c.hard });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="sl-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await saveRow("practice_clients", c.id, { ...f, name: f.name.trim(), who: f.who.trim(), opener: f.opener.trim(), brief: f.brief.trim() });
        setBusy(false);
        if (err) return setError(err);
        close();
        router.refresh();
      }}
    >
      <label>
        <span>Name</span>
        <input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label>
        <span>What the team sees</span>
        <input required maxLength={300} value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} />
      </label>
      <label>
        <span>The first thing they say</span>
        <input required maxLength={300} value={f.opener} onChange={(e) => setF({ ...f, opener: e.target.value })} />
      </label>
      <label>
        <span>What the computer knows about them (only you see this)</span>
        <textarea required rows={12} maxLength={5000} value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} />
      </label>
      <label className="tr-check">
        <input type="checkbox" checked={f.hard} onChange={(e) => setF({ ...f, hard: e.target.checked })} /> <span>Hard client (used for the last test)</span>
      </label>
      <p className="sl-hint">Never put our prices in here.</p>
      <div className="sl-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="sy-linkbtn" onClick={close}>
          Cancel
        </button>
      </div>
      {error && <p className="sy-error" role="alert">{error}</p>}
    </form>
  );
}
