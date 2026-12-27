"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STEP_NAME, TRIES, clock, seconds, videoAt, type PracticeRun, type TrainingItem } from "@/lib/training/types";
import type { MySales } from "@/lib/training/load";
import type { ScriptRow } from "@/lib/sales/types";
import { rpc, saveRow } from "./rpc";

interface Props {
  days: TrainingItem[];
  steps: TrainingItem[];
  points: TrainingItem[];
  videoUrl: string | null;
  me: MySales | null;
  done: Record<string, { at: string; note: string | null }>;
  learned: Record<string, { streak: number; best: number }>;
  runs: PracticeRun[];
  script: ScriptRow[];
  isCeo: boolean;
}

/** Your next lesson first, then all 14 days, then what comes after. */
export function TrainingDays(p: Props) {
  const { days, steps, points, me, done, isCeo } = p;
  const next = me && !me.passed_at ? days.find((d) => !done[d.id]) ?? null : null;
  const n = days.filter((d) => done[d.id]).length;
  return (
    <div className="tr">
      {me?.focus && (
        <p className="tr-focus">
          <b>Work on this:</b> {me.focus}
        </p>
      )}
      {!me && !isCeo && <p className="access-note">Your training hasn&rsquo;t been started yet. The CEO starts it for you. You can look around until then.</p>}
      {next && (
        <section className="card tr-next" aria-label="Your next lesson">
          <p className="sl-kicker">
            Your next lesson. {n} of {days.length} done.
          </p>
          <Day {...p} d={next} live />
        </section>
      )}
      {me?.passed_at && (
        <section className="card tr-next">
          <p className="sl-kicker">You passed. Now you&rsquo;re earning better leads.</p>
          <h2>{STEP_NAME(me.step, steps)}</h2>
          <p>{steps.find((s) => s.position === me.step)?.learn}</p>
          {steps.find((s) => s.position === me.step)?.done_when && (
            <p>
              <b>You move up when:</b> {steps.find((s) => s.position === me.step)?.done_when}
            </p>
          )}
        </section>
      )}
      {isCeo && <VideoLink url={p.videoUrl} unset={days.filter((d) => d.video_at === null).length} />}
      <h2 className="tr-h">The {days.length} days</h2>
      <div className="tr-list">
        {days.map((d) => (
          <details key={d.id} className="card card-pad-sm" data-done={Boolean(done[d.id]) || undefined}>
            <summary>
              <span aria-hidden>{done[d.id] ? "✓" : d.position}</span> {d.title}
              {done[d.id] && <small>Done</small>}
              {next?.id === d.id && <small>Next</small>}
            </summary>
            <Day {...p} d={d} live={next?.id === d.id || Boolean(done[d.id])} />
          </details>
        ))}
      </div>
      <h2 className="tr-h">After day {days.length}: earning better leads</h2>
      <ol className="tr-steps">
        {steps.map((s) => (
          <li key={s.id} data-here={me?.step === s.position || undefined}>
            <Words item={s} isCeo={isCeo} />
          </li>
        ))}
      </ol>
      <details className="tr-pointsbox">
        <summary>The 10 points every call is scored on</summary>
        <ol>
          {points.map((s) => (
            <li key={s.id}>
              <Words item={s} isCeo={isCeo} />
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function Words({ item, isCeo }: { item: TrainingItem; isCeo: boolean }) {
  const [edit, setEdit] = useState(false);
  if (edit) return <ItemEdit item={item} close={() => setEdit(false)} />;
  return (
    <>
      <b>{item.title}</b>
      {item.learn && <p>{item.learn}</p>}
      {item.kind === "step" && item.done_when && <p className="sl-hint">Move up when: {item.done_when}</p>}
      {isCeo && (
        <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
          Edit
        </button>
      )}
    </>
  );
}

function Day({ d, live, me, done, learned, runs, script, videoUrl, isCeo }: Props & { d: TrainingItem; live: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState(done[d.id]?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const isDone = Boolean(done[d.id]);
  const parts = script.filter((s) => s.key && d.parts.includes(s.key));
  const tries = runs.filter((r) => r.test_item === d.id && r.finished_at);
  const fails = tries.filter((r) => (r.score ?? 0) < 8 && me && r.started_at > me.tries_from).length;
  const passes = tries.filter((r) => (r.score ?? 0) >= 8).length;
  async function mark(on: boolean) {
    setBusy(true);
    setError(null);
    const r = await rpc("training_done", { p_item: d.id, p_on: on, p_note: note });
    setBusy(false);
    if (r.error) return setError(r.error);
    router.refresh();
  }
  if (edit) return <ItemEdit item={d} close={() => setEdit(false)} />;
  return (
    <div className="tr-day">
      <h2>{d.title}</h2>
      <dl>
        {(videoUrl || d.watch) && (
          <div>
            <dt>Watch</dt>
            <dd>
              {d.watch && <p>{d.watch}</p>}
              {videoUrl && (
                <a href={videoAt(videoUrl, d.video_at)} target="_blank" rel="noopener noreferrer">
                  {d.video_at === null ? "The sales training video" : `The sales training video, from ${clock(d.video_at)}`}
                </a>
              )}
              {isCeo && videoUrl && d.video_at === null && <small> The moment for this day isn&rsquo;t set yet.</small>}
            </dd>
          </div>
        )}
        {d.learn && (
          <div>
            <dt>Learn</dt>
            <dd className="tr-pre">{d.learn}</dd>
          </div>
        )}
        {(d.practise || d.links.length > 0) && (
          <div>
            <dt>Practise</dt>
            <dd>
              {d.practise && <p className="tr-pre">{d.practise}</p>}
              {d.links.length > 0 && (
                <p className="sl-row">
                  {d.links.map((l, i) =>
                    l.u.startsWith("/") ? (
                      <Link key={i} className="btn" href={l.u}>
                        {l.t}
                      </Link>
                    ) : (
                      <a key={i} className="btn" href={l.u} target="_blank" rel="noopener noreferrer">
                        {l.t}
                      </a>
                    )
                  )}
                </p>
              )}
            </dd>
          </div>
        )}
        {d.done_when && (
          <div>
            <dt>Done when</dt>
            <dd>{d.done_when}</dd>
          </div>
        )}
      </dl>
      {parts.map((s) => (
        <p key={s.id} className="sl-hint">
          {s.title}: {(learned[s.id]?.best ?? 0) >= 5 ? "known by heart" : `${learned[s.id]?.streak ?? 0} of 5 in a row so far`}
        </p>
      ))}
      {me && live && !d.test && (
        <>
          {(d.needs_note || isDone) && (d.needs_note || note) && (
            <label className="sl-q">
              <span>Your notes</span>
              <textarea rows={5} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          )}
          <div className="sl-row">
            <button type="button" className={isDone ? "btn" : "btn btn-primary"} disabled={busy} onClick={() => mark(true)}>
              {isDone ? "Save notes" : "I've done this"}
            </button>
            {isDone && !me.passed_at && (
              <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => mark(false)}>
                Do it again
              </button>
            )}
          </div>
        </>
      )}
      {me && d.test && !isDone && live && (
        <>
          {tries.length > 0 && (
            <p>
              {passes > 0 ? `Passed ${passes} of ${d.passes}. ` : ""}
              {fails > 0 ? `${fails} of ${TRIES} tries used.` : ""}
            </p>
          )}
          {fails >= TRIES ? (
            <p className="tr-focus">That was your last try for now. The CEO decides what&rsquo;s next.</p>
          ) : (
            <Link className="btn btn-primary" href={`/app/journey/sales?tab=practice&test=${d.id}`}>
              {tries.length ? "Take it again" : "Go to the test"}
            </Link>
          )}
        </>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
      {isCeo && (
        <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
          Edit this day
        </button>
      )}
    </div>
  );
}

function VideoLink({ url, unset }: { url: string | null; unset: number }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(url ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="tr-video">
      {edit ? (
        <form
          className="sl-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!/^https:\/\/\S+$/.test(v.trim())) return setError("Paste the full link, starting with https://");
            const err = await saveRow("system_settings", "true", { training_video_url: v.trim() });
            if (err) return setError(err);
            setEdit(false);
            router.refresh();
          }}
        >
          <input type="url" aria-label="Training video link" value={v} onChange={(e) => setV(e.target.value)} />
          <button type="submit" className="btn">
            Save
          </button>
        </form>
      ) : (
        <p className="sl-hint">
          Only you see this. {url ? "Every day links to the training video." : "No training video is set."}
          {url && unset > 0 ? ` ${unset} ${unset === 1 ? "day doesn't" : "days don't"} have the exact moment yet. Open a day and press Edit to add it.` : ""}{" "}
          <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
            Change the video
          </button>
        </p>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}

function ItemEdit({ item, close }: { item: TrainingItem; close: () => void }) {
  const router = useRouter();
  const day = item.kind === "day";
  const [f, setF] = useState({ title: item.title, learn: item.learn ?? "", practise: item.practise ?? "", done_when: item.done_when ?? "", watch: item.watch ?? "", at: item.video_at === null ? "" : clock(item.video_at), links: item.links.map((l) => `${l.t} | ${l.u}`).join("\n") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="sl-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        const at = f.at.trim() ? seconds(f.at) : null;
        if (f.at.trim() && at === null) return setError("Write the moment like 12:30.");
        const links = f.links
          .split("\n")
          .filter((l) => l.trim())
          .map((l) => ({ t: l.slice(0, l.lastIndexOf("|")).trim(), u: l.slice(l.lastIndexOf("|") + 1).trim() }));
        if (links.some((l) => !l.t || !/^(https:\/\/|\/app\/)\S+/.test(l.u))) return setError("Write each link as: name | https://…");
        const text = (s: string) => s.trim() || null;
        setBusy(true);
        const err = await saveRow("training_items", item.id, { title: f.title.trim(), learn: text(f.learn), done_when: text(f.done_when), ...(day ? { practise: text(f.practise), watch: text(f.watch), video_at: at, links } : {}) });
        setBusy(false);
        if (err) return setError(err);
        close();
        router.refresh();
      }}
    >
      <label>
        <span>Title</span>
        <input required maxLength={200} value={f.title} onChange={set("title")} />
      </label>
      {day && (
        <>
          <label>
            <span>Moment in the video (like 12:30)</span>
            <input value={f.at} onChange={set("at")} inputMode="numeric" placeholder="Not set" />
          </label>
          <label>
            <span>What to look for in it</span>
            <textarea rows={2} maxLength={1000} value={f.watch} onChange={set("watch")} />
          </label>
        </>
      )}
      <label>
        <span>{day ? "Learn" : "What it means"}</span>
        <textarea rows={5} maxLength={3000} value={f.learn} onChange={set("learn")} />
      </label>
      {day && (
        <>
          <label>
            <span>Practise</span>
            <textarea rows={3} maxLength={2000} value={f.practise} onChange={set("practise")} />
          </label>
          <label>
            <span>Buttons, one on each line: name | link (add the calls to listen to here)</span>
            <textarea rows={3} value={f.links} onChange={set("links")} />
          </label>
        </>
      )}
      {item.kind !== "point" && (
        <label>
          <span>{day ? "Done when" : "Move up when"}</span>
          <input maxLength={500} value={f.done_when} onChange={set("done_when")} />
        </label>
      )}
      <div className="sl-row">
        <button type="submit" className="btn btn-primary" disabled={busy || !f.title.trim()}>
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
