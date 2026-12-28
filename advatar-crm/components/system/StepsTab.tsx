"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AddTime } from "@/components/business/AddTime";
import type { ClientSystem } from "@/lib/system";
import { dueNow, HOW_CAME, isOpenStep, SERVICES, shortDate, type Owner, type RunRow } from "@/lib/system-format";
import { SendAnother } from "./SendAnother";
import { SetStage } from "./SetStage";
import { StepItem } from "./StepItem";
import { useSystem } from "./useSystem";

/**
 * A client's Steps tab: where they are in the 12 stages, and the
 * checklist for each. Team only; clients never see any of this.
 */
export function StepsTab({ clientId, isClient, system, role, canManage, now }: { clientId: string; isClient: boolean; system: ClientSystem; role: string; canManage: boolean; now: number }) {
  const { stages, state, runs, people, names } = system;
  const openRuns = runs.filter((r) => r.state === "open");
  const ladder = stages.filter((s) => !s.service?.length);
  // Open on the run whose next step is due first.
  const urgent = [...openRuns].sort((a, b) => nextDue(a).localeCompare(nextDue(b)))[0];
  const [picked, setPicked] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [ending, setEnding] = useState(false);
  const [timing, setTiming] = useState(false);
  const { call, busy, error } = useSystem();
  const line = useRef<HTMLOListElement>(null);
  // On a phone the line scrolls sideways: bring the stage they're in into view.
  useEffect(() => {
    const el = line.current;
    const at = el?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
    if (el && at) el.scrollLeft = at.offsetLeft - (el.clientWidth - at.offsetWidth) / 2;
  }, []);

  if (!system.loaded) return <p className="access-note">The stages haven&rsquo;t been loaded yet. Run the &ldquo;starting words&rdquo; SQL in Supabase and they&rsquo;ll show here.</p>;
  if (!state)
    return (
      <div className="card card-pad-sm">
        <h2 className="cw-h">Put them on the System</h2>
        <p className="cw-sub">They were here before it started. Pick where they are now. Earlier stages won&rsquo;t show as late.</p>
        {canManage ? <SetStage clientId={clientId} isClient={isClient} stages={ladder} /> : <p className="cw-empty">The CEO or an operations manager sets this.</p>}
      </div>
    );

  const live = state.stage_id >= 7;
  const stageId = picked ?? urgent?.stageId ?? Math.min(state.stage_id, 12);
  const stage = stages.find((s) => s.id === stageId);
  const here = runs.filter((r) => r.stageId === stageId);
  const current = here.filter((r) => r.state === "open").sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const waiting = stage?.service?.length ? here.filter((r) => r.state === "before") : [];
  const past = here.filter((r) => r.state === "done" || r.state === "closed").reverse();
  const person = (o: Owner) => (o === "lead" ? state.lead_id : o === "videographer" ? state.videographer_id : null);
  const whoOf = (o: Owner) => (person(o) ? names[person(o)!] ?? null : null);

  const look = (id: number): string => {
    const rs = runs.filter((r) => r.stageId === id);
    if (rs.some((r) => r.state === "open")) return rs.some((r) => r.state === "open" && r.steps.some((s) => isOpenStep(s) && dueNow(s.dueAt, now).tone === "late")) ? "late" : "open";
    if (rs.some((r) => r.state === "done")) return "done";
    if (rs.some((r) => r.state === "before")) return "before";
    return rs.length ? "closed" : "ahead";
  };
  const WORD: Record<string, string> = { late: "something is late", open: "now", done: "done", before: "before the System", closed: "moved on", ahead: "not yet" };

  return (
    <div className="sy" id="steps">
      {state.ended && (
        <div className="cw-alert sy-ended">
          <span>
            {state.ended === "lost" ? "Didn't go ahead" : "They left"}
            {state.ended_at ? `, ${shortDate(state.ended_at)}` : ""}: {state.ended_reason}
          </span>
          {canManage && (
            <button type="button" className="btn" disabled={busy} onClick={() => call("system_end", { p_client: clientId, p_kind: null, p_reason: null })}>
              Bring them back
            </button>
          )}
        </div>
      )}

      <ol ref={line} className="sy-line" aria-label="The stages">
        {stages.map((s) => {
          const l = look(s.id);
          return (
            <li key={s.id}>
              <button type="button" className="sy-node" data-look={l} aria-pressed={s.id === stageId} onClick={() => setPicked(s.id)} title={`${s.name}: ${WORD[l]}`}>
                <span className="sy-num">{l === "done" ? "✓" : s.id}</span>
                <span className="sy-name">{s.name}</span>
                <span className="sr-only">, {WORD[l]}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {role !== "videographer" && <WhoAndWhat key={JSON.stringify(state)} clientId={clientId} system={system} canManage={canManage} />}
      {!isClient && state.how_came === "referred" && state.referred_by && <p className="hp-sent">Sent to us by {state.referred_by}. Say their name in your first message.</p>}
      {(!state.lead_id || (state.stage_id >= 5 && !state.videographer_id)) && !state.ended && (
        <p className="access-note">
          Needs a person: {[!state.lead_id && "client lead", state.stage_id >= 5 && !state.videographer_id && "videographer"].filter(Boolean).join(" and ")}. {canManage && people.length < 2 ? "Add them to the team on the Info tab first, then pick them above." : ""}
        </p>
      )}

      {stage && (
        <section className="sy-stage" aria-label={stage.name}>
          <h2 className="cw-h">
            {stage.id}. {stage.name}
          </h2>
          {stage.goal && <p className="sy-goal">{stage.goal}</p>}
          {stage.always && (
            <p className="sy-always">
              <strong>Always:</strong> {stage.always}
            </p>
          )}
          {current.map((r) => (
            <Run key={r.id} run={r} role={role} now={now} names={names} whoOf={whoOf} doneWhen={stage.done_when} titled={current.length > 1 || Boolean(r.label)} sequence={stage.id <= 6} />
          ))}
          {waiting.map((r) => (
            <div key={r.id} className="card card-pad-sm sy-run">
              <h3 className="sy-run-title">{r.label ?? stage.name}</h3>
              <p className="cw-sub">They already had this when these steps came in, so nothing here is late.</p>
              {role !== "videographer" && (
                <button type="button" className="btn" disabled={busy} onClick={() => call("service_begin", { p_run: r.id })}>
                  Start these steps
                </button>
              )}
            </div>
          ))}
          {!current.length && !waiting.length && (
            <p className="cw-empty">
              {look(stageId) === "ahead"
                ? stage.repeats
                  ? live
                    ? "The next one opens by itself when it's time."
                    : "Starts once they're up and running."
                  : "Not here yet. It opens when the stage before it is finished."
                : look(stageId) === "before"
                  ? "This happened before the System, so there's nothing to tick."
                  : "Nothing open here right now."}
            </p>
          )}
          {past.length > 0 && (
            <details className="sy-past">
              <summary>Earlier ({past.length})</summary>
              {past.map((r) => {
                const undone = r.steps.filter(isOpenStep);
                return (
                  <details key={r.id}>
                    <summary>
                      {r.label ?? stage.name}: {r.state === "done" ? "finished" : (r.note ?? "closed").toLowerCase()}
                      {r.finishedAt ? `, ${shortDate(r.finishedAt)}` : ""}
                      {undone.length > 0 ? ` · ${undone.length} not done` : ""}
                    </summary>
                    <ul className="sy-steps">
                      {r.steps.map((s) => (
                        <StepItem key={s.id} step={{ ...s, dueAt: null, how: null, link: null }} who={whoOf(s.owner)} role={role} now={now} open={false} names={names} />
                      ))}
                    </ul>
                  </details>
                );
              })}
            </details>
          )}
        </section>
      )}

      {system.messages.length > 0 && <SendAnother clientId={clientId} groups={system.messages} />}

      {role !== "videographer" && !state.ended && (
        <div className="sy-foot">
          {canManage && (
            <button type="button" className="sy-linkbtn" onClick={() => setMoving(!moving)}>
              Move them to another stage
            </button>
          )}
          {/* Ending a client is the CEO's to decide (0097). */}
          {(!isClient || role === "ceo") && (
            <button type="button" className="sy-linkbtn" onClick={() => setEnding(!ending)}>
              {isClient ? "They're leaving" : "Didn't go ahead"}
            </button>
          )}
          {role !== "ceo" && <Link href={`/app/ask?client=${clientId}`}>Ask the CEO</Link>}
          <button type="button" className="sy-linkbtn" onClick={() => setTiming(!timing)}>
            Add time you spent
          </button>
          {timing && <AddTime clientId={clientId} done={() => setTiming(false)} />}
          {moving && <SetStage clientId={clientId} isClient={isClient} stages={ladder} current={Math.min(state.stage_id, 7)} onDone={() => (setMoving(false), setPicked(null))} />}
          {ending && <EndForm onSave={(why) => call("system_end", { p_client: clientId, p_kind: isClient ? "left" : "lost", p_reason: why })} busy={busy} left={isClient} />}
        </div>
      )}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const nextDue = (r: RunRow) => r.steps.filter(isOpenStep).map((s) => s.dueAt ?? "9998").sort()[0] ?? "9999";

function Run({
  run,
  role,
  now,
  names,
  whoOf,
  doneWhen,
  titled,
  sequence,
}: {
  run: RunRow;
  role: string;
  now: number;
  names: Record<string, string>;
  whoOf: (o: Owner) => string | null;
  doneWhen: string | null;
  titled: boolean;
  sequence: boolean;
}) {
  const { call, busy, error } = useSystem();
  const done = run.steps.filter((s) => !isOpenStep(s)).length;
  const musts = run.steps.filter((s) => s.must && isOpenStep(s)).length;
  const mayFinish = role !== "videographer" || run.stageId === 7 || run.stageId === 8;
  return (
    <div className="card card-pad-sm sy-run">
      {titled && <h3 className="sy-run-title">{run.label ?? "This time"}</h3>}
      <div className="sy-bar">
        <div className="cw-meter-bar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={run.steps.length} aria-label="Steps done">
          <span style={{ width: `${run.steps.length ? (done / run.steps.length) * 100 : 0}%`, background: "var(--ok-fg)" }} />
        </div>
        <span>
          {done} of {run.steps.length}
        </span>
      </div>
      {run.steps.length === 0 && <p className="cw-empty">No steps here for what this client bought.</p>}
      <ul className="sy-steps">
        {run.steps.map((s) => (
          <StepItem key={s.id} step={s} who={whoOf(s.owner)} role={role} now={now} open names={names} />
        ))}
      </ul>
      {mayFinish && (
        <div className="sy-finish">
          <p>
            {doneWhen && (
              <>
                <strong>Done when:</strong> {doneWhen}
              </>
            )}
          </p>
          <button type="button" className={musts ? "btn" : "btn btn-primary"} disabled={busy || musts > 0} onClick={() => call("system_finish", { p_run: run.id })}>
            {musts > 0 ? `${musts} must-do step${musts === 1 ? "" : "s"} left` : sequence ? "Finish and go to the next stage" : "Finish this one"}
          </button>
        </div>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function WhoAndWhat({ clientId, system, canManage }: { clientId: string; system: ClientSystem; canManage: boolean }) {
  const s = system.state!;
  const [how, setHow] = useState(s.how_came ?? "");
  const [ref, setRef] = useState(s.referred_by ?? "");
  const [from, setFrom] = useState(s.referred_by_client ?? "");
  const [services, setServices] = useState<string[]>(s.services);
  const [lead, setLead] = useState(s.lead_id ?? "");
  const [video, setVideo] = useState(s.videographer_id ?? "");
  const { call, busy, error } = useSystem();
  const name = (id: string | null) => (id ? system.names[id] ?? "Someone" : "nobody yet");
  return (
    <details className="card card-pad-sm sy-who">
      <summary>
        <span>
          Client lead: <strong>{name(s.lead_id)}</strong> · Videographer: <strong>{name(s.videographer_id)}</strong>
        </span>
        <span className="sy-change">Change</span>
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void (async () => {
            const ok = await call("system_save_client", { p_client: clientId, p_how: how, p_referred: ref, p_services: services, p_lead: lead || null, p_videographer: video || null });
            const now = how === "referred" ? from : "";
            if (ok && system.referrers && now !== (s.referred_by_client ?? "")) await call("referral_set", { p_client: clientId, p_from: now || null });
          })();
        }}
      >
        <div className="sy-fields">
          <label>
            <span>Client lead</span>
            <select value={lead} onChange={(e) => setLead(e.target.value)} disabled={!canManage}>
              <option value="">Nobody yet</option>
              {system.people.filter((p) => p.role !== "videographer").map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Videographer</span>
            <select value={video} onChange={(e) => setVideo(e.target.value)} disabled={!canManage}>
              <option value="">Nobody yet</option>
              {system.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>How they came to us</span>
            <select value={how} onChange={(e) => setHow(e.target.value)}>
              <option value="">Not set</option>
              {HOW_CAME.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          {how === "referred" && (system.referrers?.length ?? 0) > 0 && (
            <label>
              <span>Which client sent them</span>
              <select
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (!ref.trim() || system.referrers!.some((r) => r.name === ref)) setRef(system.referrers!.find((r) => r.id === e.target.value)?.name ?? "");
                }}
              >
                <option value="">Not a client</option>
                {system.referrers!.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {how === "referred" && (
            <label>
              <span>Their name, for the thank-you</span>
              <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={200} />
            </label>
          )}
        </div>
        <fieldset>
          <legend>What they have with us</legend>
          {SERVICES.map((x) => (
            <label key={x.id} className="sy-chip" data-on={services.includes(x.id) || undefined}>
              <input type="checkbox" checked={services.includes(x.id)} onChange={(e) => setServices(e.target.checked ? [...services, x.id] : services.filter((y) => y !== x.id))} />
              {x.label}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        {error && (
          <p className="sy-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}

function EndForm({ onSave, busy, left }: { onSave: (why: string) => void; busy: boolean; left: boolean }) {
  const [why, setWhy] = useState("");
  return (
    <form
      className="sy-set"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(why);
      }}
    >
      <label>
        <span>The real reason</span>
        <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={1000} placeholder="e.g. Price, timing, went with someone else" />
      </label>
      <button type="submit" className="btn" disabled={busy || why.trim().length < 3}>
        {left ? "Save, and stop their steps" : "Mark as lost"}
      </button>
      <p className="cw-sub">Their history is kept, and you can bring them back.</p>
    </form>
  );
}
