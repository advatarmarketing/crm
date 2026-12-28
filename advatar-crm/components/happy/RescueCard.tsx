"use client";

import { useState } from "react";
import { dueNow, shortDate } from "@/lib/system-format";
import { CEO_CALL, dayWords, type Action, type Rescue } from "@/lib/happy/types";
import { MessageBox } from "@/components/system/MessageBox";
import { useSystem } from "@/components/system/useSystem";
import { ActionItem } from "./ActionItem";
import { ScorePick } from "./ScorePick";

/**
 * Putting it right (0095): seven steps, one at a time. The CEO only rings
 * for a refund, someone thinking of leaving, or a fix that didn't work.
 */
export function RescueCard({ clientId, rescue, actions, flags, messages, role, now, lastDay }: { clientId: string; rescue: Rescue; actions: Action[]; flags: string[]; messages: Record<string, string>; role: string; now: number; lastDay: string }) {
  const { call, busy, error } = useSystem();
  const [asking, setAsking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [why, setWhy] = useState("");
  const steps = actions.filter((a) => a.rescue_id === rescue.id && a.kind === "rescue").sort((a, b) => a.position - b.position);
  const ceo = actions.filter((a) => a.rescue_id === rescue.id && a.kind === "ceo");
  const next = steps.find((s) => !s.done_at);
  const others = flags.filter((f) => f !== rescue.reason);
  return (
    <section className="card card-pad-sm hp-rescue" aria-label="Rescue plan">
      <h2 className="cw-h">Put this right</h2>
      <p className="hp-why">
        <strong>{rescue.reason}</strong>
        {others.map((o) => (
          <span key={o}>{o}</span>
        ))}
      </p>
      <p className="cw-sub">Started {shortDate(rescue.started_at)}. Go in order. The CEO can see this.</p>

      {rescue.ceo_call && (
        <div className="cw-alert hp-ceo">
          <strong>{role === "ceo" ? "This one needs you to call them." : "The CEO has been asked to call them."}</strong> {CEO_CALL[rescue.ceo_call]}.
          {ceo.length > 0 && (
            <ul className="sy-steps">
              {ceo.map((a) => (
                <ActionItem key={a.id} action={a} role={role} now={now} />
              ))}
            </ul>
          )}
        </div>
      )}

      <ol className="hp-plan">
        {steps.map((s, i) => (
          <li key={s.id} data-done={Boolean(s.done_at) || undefined} data-next={s === next || undefined}>
            <span className="hp-num" aria-hidden>
              {s.done_at ? "✓" : i + 1}
            </span>
            <div>
              <p className="sy-text">
                {s.text}
                {!s.done_at && s.due_at && (
                  <span className="sy-due hp-due" data-tone={dueNow(s.due_at, now).tone}>
                    {dueNow(s.due_at, now).label}
                  </span>
                )}
              </p>
              {s.done_at && <Written step={s.key ?? ""} r={rescue} />}
              {s === next && <StepForm key={s.id} clientId={clientId} step={s} rescue={rescue} messageId={s.message_key ? messages[s.message_key] : undefined} lastDay={lastDay} />}
            </div>
          </li>
        ))}
      </ol>
      {!steps.length && <p className="cw-empty">Run the &ldquo;happy clients words&rdquo; SQL in Supabase and the seven steps will show here.</p>}

      <div className="sy-foot">
        {!rescue.ceo_call && (
          <button type="button" className="sy-linkbtn" onClick={() => (setAsking(!asking), setStopping(false))}>
            Ask the CEO to call them
          </button>
        )}
        <button type="button" className="sy-linkbtn" onClick={() => (setStopping(!stopping), setAsking(false))}>
          Not needed after all
        </button>
      </div>
      {asking && (
        <div className="hp-block">
          <p className="cw-sub">Only for one of these. For anything else, you&rsquo;re the best person to put it right.</p>
          <div className="sl-row">
            {(["refund", "leaving", "unhappy"] as const).map((k) => (
              <button key={k} type="button" className="btn" disabled={busy} onClick={async () => (await call("rescue_ask_ceo", { p_rescue: rescue.id, p_why: k })) && setAsking(false)}>
                {CEO_CALL[k]}
              </button>
            ))}
          </div>
        </div>
      )}
      {stopping && (
        <form
          className="sy-skip"
          onSubmit={(e) => {
            e.preventDefault();
            void call("rescue_stop", { p_rescue: rescue.id, p_why: why });
          }}
        >
          <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder="Why isn't it needed? The CEO will see this." aria-label="Why it isn't needed" />
          <button type="submit" className="btn" disabled={busy || why.trim().length < 3}>
            Stop the plan
          </button>
        </form>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Written({ step, r }: { step: string; r: Rescue }) {
  const lines: Record<string, (string | null)[]> = {
    "rs-1": [r.their_words && `“${r.their_words}”`],
    "rs-2": [r.wrong],
    "rs-3": [r.fix, r.fix_by && `By ${dayWords(r.fix_by)}`],
    "rs-4": [r.what && `What happened: ${r.what}`, r.doing && `What we're doing: ${r.doing}`, r.need && `What I need from you: ${r.need}`],
    "rs-6": [r.score_after === null ? null : `They said ${r.score_after} out of 10`],
    "rs-7": [r.change],
  };
  const has = (lines[step] ?? []).filter(Boolean);
  return has.length ? (
    <div className="hp-written">
      {has.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  ) : null;
}

function StepForm({ clientId, step, rescue, messageId, lastDay }: { clientId: string; step: Action; rescue: Rescue; messageId?: string; lastDay: string }) {
  const { call, busy, error } = useSystem();
  const [v, setV] = useState<Record<string, string>>({});
  const [score, setScore] = useState<number | null>(null);
  const [message, setMessage] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const save = (p: Record<string, unknown>) => void call("rescue_save", { p_step: step.id, p });
  const box = (k: string, label: string, rows = 2, hint?: string) => (
    <label className="sl-q" key={k}>
      <span>{label}</span>
      {hint && <small>{hint}</small>}
      <textarea rows={rows} value={v[k] ?? ""} onChange={set(k)} maxLength={k === "words" ? 4000 : 1000} />
    </label>
  );
  const done = (ready: boolean, p: Record<string, unknown>, label = "Done, next step") => (
    <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => save(p)}>
      {busy ? "Saving…" : label}
    </button>
  );
  const long = (k: string, n = 3) => (v[k] ?? "").trim().length >= n;
  return (
    <div className="hp-form">
      {step.how && <p className="sy-howtext">{step.how}</p>}
      {step.key === "rs-1" && (
        <>
          {box("words", "What they said, in their words", 3)}
          {done(long("words"), { words: v.words })}
        </>
      )}
      {step.key === "rs-2" && (
        <>
          {box("wrong", "What we got wrong")}
          {done(long("wrong"), { wrong: v.wrong })}
        </>
      )}
      {step.key === "rs-3" && (
        <>
          {box("fix", "The one fix")}
          <label className="hp-day">
            <span>Done by</span>
            <input type="date" value={v.by ?? ""} max={lastDay} onChange={set("by")} />
            <small>Within 3 working days: {dayWords(lastDay)} at the latest.</small>
          </label>
          {done(long("fix") && Boolean(v.by), { fix: v.fix, by: v.by })}
        </>
      )}
      {step.key === "rs-4" && (
        <>
          {box("what", "What happened", 1)}
          {box("doing", "What we're doing", 1)}
          {box("need", "What I need from you", 1, "Write “Nothing” if you've got it.")}
          {done(long("what") && long("doing") && long("need", 2), { what: v.what, doing: v.doing, need: v.need }, "Tell the CEO")}
        </>
      )}
      {step.key === "rs-5" && (
        <>
          <p className="sy-text">
            You agreed: <strong>{rescue.fix}</strong>
            {rescue.fix_by && `, by ${dayWords(rescue.fix_by)}`}. Is it right now?
          </p>
          <div className="sl-row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save({ right: "yes" })}>
              Yes, they&rsquo;re happy with it
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => save({ right: "no" })}>
              No, still unhappy
            </button>
          </div>
        </>
      )}
      {step.key === "rs-6" && (
        <>
          <ScorePick value={score} onPick={setScore} label="Their score out of 10" />
          {box("words", "What they said")}
          {done(score !== null, { score, words: v.words ?? "" })}
        </>
      )}
      {step.key === "rs-7" && (
        <>
          {box("change", "What we'll change so it doesn't happen again")}
          {done(long("change"), { change: v.change }, "Finish the plan")}
        </>
      )}
      {messageId && (
        <button type="button" className="sy-msgbtn" aria-expanded={message} onClick={() => setMessage(!message)}>
          Get the message ready
        </button>
      )}
      {message && messageId && <MessageBox clientId={clientId} messageId={messageId} stepId={null} onClose={() => setMessage(false)} />}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
