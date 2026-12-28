"use client";

import Link from "next/link";
import { useState } from "react";
import { dueNow, dueWords, isOpenStep, OWNERS, shortDate, stepLink, type StepRow } from "@/lib/system-format";
import { MessageBox } from "./MessageBox";
import { useSystem } from "./useSystem";

/** One step: tick it, see who and when, how to do it, and go to where it's done. */
export function StepItem({
  step,
  who,
  role,
  now,
  open,
  names,
  context,
  onTick,
}: {
  step: StepRow;
  /** The person who owns it, or null when nobody is named yet. */
  who: string | null;
  role: string;
  now: number;
  /** False on a finished stage: nothing can change. */
  open: boolean;
  names: Record<string, string>;
  /** On "My steps": which client and stage it belongs to. */
  context?: { href: string; label: string; sub: string };
  onTick?: (id: string, done: boolean) => void;
}) {
  const { call, busy, error } = useSystem();
  const [done, setDone] = useState<boolean | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const ticked = done ?? Boolean(step.doneAt);
  const skipped = Boolean(step.skipReason) && !ticked;
  const mayTick = open && (step.givenMe || (!(step.owner === "ceo" && role !== "ceo") && !(role === "videographer" && step.owner !== "videographer"))) && !(step.why && step.doneAt);
  const due = isOpenStep(step) && !ticked ? dueNow(step.dueAt, now) : null;
  // A step that ticked itself (e.g. the call was booked) can still have its message to send.
  const messages = open && !skipped ? (step.messages ?? []).filter((m) => !ticked || !m.sent) : [];
  const href = stepLink(step.link, step.clientId, role);

  async function tick(next: boolean) {
    setDone(next);
    onTick?.(step.id, next);
    if (!(await call("system_tick", { p_step: step.id, p_done: next }))) {
      setDone(null);
      onTick?.(step.id, !next);
    }
  }

  return (
    <li className="sy-step" data-done={ticked || undefined} data-skipped={skipped || undefined} data-tone={due?.tone}>
      <label className="sy-tick">
        <input type="checkbox" checked={ticked} disabled={!mayTick || busy} onChange={(e) => tick(e.target.checked)} />
        <span className="sy-text">
          {step.text}
          {step.must && !ticked && !skipped && <span className="sy-must">Must</span>}
        </span>
      </label>
      <div className="sy-meta">
        {context && (
          <Link href={context.href} className="sy-context">
            {context.label}
            <span> · {context.sub}</span>
          </Link>
        )}
        {ticked ? (
          <span>
            {step.why ? `Ticked itself: ${step.why}` : `Done${step.doneBy && names[step.doneBy] ? ` by ${names[step.doneBy]}` : ""}${step.doneAt ? `, ${shortDate(step.doneAt)}` : ""}`}
          </span>
        ) : skipped ? (
          <span>Skipped by the CEO: {step.skipReason}</span>
        ) : (
          <>
            {!context && (
              <span>
                {step.given ? `For ${step.givenMe ? "you" : names[step.given] ?? "someone on the team"}` : `${OWNERS[step.owner]}${step.owner === "ceo" ? "" : who ? `: ${who}` : ": nobody named yet"}`}
              </span>
            )}
            {due?.label ? <span className="sy-due" data-tone={due.tone}>{due.label}</span> : step.due ? <span>{dueWords(step.due)}</span> : null}
          </>
        )}
        {href && !ticked && !skipped && (
          <Link href={href} className="sy-open">
            Open →
          </Link>
        )}
        {role === "ceo" && open && !ticked && !skipped && !skipping && (
          <button type="button" className="sy-linkbtn" onClick={() => setSkipping(true)}>
            Skip
          </button>
        )}
        {role === "ceo" && open && skipped && (
          <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("system_skip", { p_step: step.id, p_reason: null })}>
            Bring it back
          </button>
        )}
      </div>
      {messages.length > 0 && (
        <div className="sy-msgs">
          {messages.map((m) => (
            <button key={m.id} type="button" className="sy-msgbtn" data-sent={m.sent || undefined} aria-expanded={message === m.id} onClick={() => setMessage(message === m.id ? null : m.id)}>
              {m.sent ? "✓ " : ""}
              {m.title}
            </button>
          ))}
        </div>
      )}
      {message && <MessageBox key={message} clientId={step.clientId} messageId={message} stepId={step.id} onClose={() => setMessage(null)} />}
      {step.how && !ticked && !skipped && (
        <details className="sy-how">
          <summary>How</summary>
          <p>{step.how}</p>
        </details>
      )}
      {skipping && (
        <form
          className="sy-skip"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("system_skip", { p_step: step.id, p_reason: reason })) setSkipping(false);
          }}
        >
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why skip it? This is kept." maxLength={500} aria-label="Why skip this step" autoFocus />
          <button type="submit" className="btn" disabled={busy || reason.trim().length < 3}>
            Skip it
          </button>
          <button type="button" className="sy-linkbtn" onClick={() => setSkipping(false)}>
            Cancel
          </button>
        </form>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
