"use client";

import { plain } from "@/lib/plain-error";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";
import { fillPlanFromKickoffAction } from "@/app/app/clients/[id]/welcome-actions";
import { MeetingPart } from "@/components/happy/MeetingPart";
import { AgreedEditor } from "@/components/happy/AgreedEditor";
import { ScorePick } from "@/components/happy/ScorePick";
import { MessageBox } from "@/components/system/MessageBox";
import { unpackAgreed } from "@/lib/happy/types";
import type { MeetingFacts } from "@/lib/happy/load";
import { CALL_NAME, OUTCOME, type CallKind, type Fit, type Outcome, type SalesCall, type ScriptRow } from "@/lib/sales/types";

/**
 * A call, one part at a time (0090): what to say, a box for each answer
 * and a clock. Every answer saves by itself as it's typed, and tries
 * again if the internet drops. Never shown to the client.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = async (fn: string, args: Record<string, unknown>): Promise<{ data: any; error: { message: string } | null }> => {
  try {
    // The generated types don't know 0090 yet.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await (createClient() as any).rpc(fn, args);
  } catch {
    return { data: null, error: { message: "Failed to fetch" } };
  }
};
const NOTES = "notes";

export function CallMode({ clientId, kind, script, open, known, proposalId, isCeo, facts, asks }: { clientId: string; kind: CallKind; script: ScriptRow[]; open: SalesCall | null; known: Record<string, string>; proposalId: string | null; isCeo: boolean; facts?: MeetingFacts | null; asks?: Record<string, string> }) {
  const parts = useMemo(() => script.filter((s) => s.call === kind && !s.part_id), [script, kind]);
  const worries = script.filter((s) => s.call === "worry" && !s.part_id);
  const fits = script.filter((s) => s.call === "fit");
  const [callId, setCallId] = useState(open?.id ?? null);
  const [startedAt, setStartedAt] = useState(open ? Date.parse(open.started_at) : 0);
  const [now, setNow] = useState(0);
  const [at, setAt] = useState(0);
  const [text, setText] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(Object.entries(open?.answers ?? {}).map(([k, v]) => [k, v.a])), [NOTES]: open?.notes ?? "" }));
  const [status, setStatus] = useState<"" | "saving" | "saved" | "retry">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fit, setFit] = useState<string[]>([]);
  const [ended, setEnded] = useState<Outcome | "">("");
  const [result, setResult] = useState<Outcome | null>(null);
  const [filled, setFilled] = useState<{ added: string[]; error: string | null } | null>(null);
  const kickoff = kind === "kickoff";
  const monthly = kind === "monthly";
  const byField = (f: string) => {
    const q = script.find((x) => x.call === kind && x.part_id && x.field === f);
    return q ? text[q.id]?.trim() ?? "" : "";
  };
  const [message, setMessage] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!startedAt || result) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt, result]);

  // ---- saving: what's waiting to go, sent in order, tried again until it's in.
  const waiting = useRef(new Map<string, string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = useRef<Promise<boolean> | null>(null);
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (sending.current) return sending.current.then((ok) => (ok && waiting.current.size ? flush() : ok));
    if (!callId || !waiting.current.size) return Promise.resolve(true);
    const go = async () => {
      setStatus("saving");
      for (const [k, v] of [...waiting.current]) {
        const r = await rpc("sales_call_answer", { p_call: callId, p_question: k === NOTES ? null : k, p_text: v });
        if (r.error) {
          const lost = /fetch|network|load failed/i.test(r.error.message);
          setStatus("retry");
          setError(lost ? null : plainError(r.error.message));
          if (lost) timer.current = setTimeout(() => void flush(), 3000);
          return false;
        }
        // Typed more while it was saving? That goes next.
        if (waiting.current.get(k) === v) waiting.current.delete(k);
      }
      setError(null);
      setStatus(waiting.current.size ? "saving" : "saved");
      return true;
    };
    sending.current = go().finally(() => {
      sending.current = null;
    });
    return sending.current.then((ok) => (ok && waiting.current.size ? flush() : ok));
  }, [callId]);
  const type = (k: string, v: string) => {
    setText((t) => ({ ...t, [k]: v }));
    waiting.current.set(k, v);
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  };
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (waiting.current.size) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
      void flush();
    };
  }, [flush]);

  // What we know so far, for the lines that use their words.
  const values = useMemo(() => {
    const v = { ...known };
    for (const s of script) if (s.field && text[s.id]?.trim()) v[s.field] = text[s.id].trim();
    return v;
  }, [known, script, text]);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await rpc("sales_call_start", { p_client: clientId, p_call: kind });
    setBusy(false);
    if (r.error || !r.data) return setError(plainError(r.error?.message ?? "Couldn't start the call. Try again."));
    setCallId(r.data);
    setStartedAt(Date.now());
  }
  const move = (to: number) => {
    void flush();
    setAt(to);
    top.current?.scrollIntoView({ block: "start" });
  };
  async function finish() {
    setBusy(true);
    setError(null);
    if (!(await flush())) {
      setBusy(false);
      return setError("The last answers haven't saved yet. Check your internet and press it again.");
    }
    const r = monthly
      ? await rpc("monthly_finish", {
          p_call: callId,
          p_score: byField("score") === "" ? null : Number(byField("score")),
          p_words: byField("ten"),
          p_actions: unpackAgreed(byField("agreed")).filter((a) => a.text.trim()).map((a) => ({ text: a.text, owner: a.owner, due: a.due })),
        })
      : kickoff ? await rpc("kickoff_finish", { p_call: callId }) : await rpc("sales_call_finish", { p_call: callId, p_fit: kind === "discovery" ? fit : [], p_outcome: ended || null });
    // What was agreed goes into their plan. The call is saved whatever happens here.
    if (kickoff && !r.error) setFilled(await fillPlanFromKickoffAction(callId!).catch(() => ({ added: [], error: "The plan wasn't filled in. What you typed is saved on the call." })));
    setBusy(false);
    if (r.error) return setError(plainError(r.error.message));
    setResult(r.data as Outcome);
    window.scrollTo({ top: 0 });
  }

  const total = parts.reduce((a, p) => a + (p.minutes ?? 0), 0);
  const secs = startedAt && now ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const soFar = parts.slice(0, at + 1).reduce((a, p) => a + (p.minutes ?? 0), 0);
  const last = at === parts.length;
  const part = parts[at];
  const questions = part ? script.filter((s) => s.part_id === part.id) : [];
  const missed = parts.flatMap((p, i) => script.filter((s) => s.part_id === p.id && !text[s.id]?.trim()).map((s) => ({ ...s, at: i })));
  const back = `/app/clients/${clientId}?tab=steps`;

  if (result && monthly) {
    const score = byField("score") === "" ? null : Number(byField("score"));
    const agreed = unpackAgreed(byField("agreed")).filter((a) => a.text.trim()).length;
    return (
      <main className="page page-md sl-call">
        <h1 className="page-title">Meeting done</h1>
        <p className="sl-lead">
          {agreed ? `${agreed} thing${agreed === 1 ? "" : "s"} agreed, each with a person and a date. ` : ""}
          {score === null ? "No score this time. Ask next time you speak." : score <= 6 ? "They're not happy, so their rescue plan has started. Open it now." : score >= 9 ? "They're really happy. It's a good moment to ask who they know." : `They gave us ${score} out of 10.`}
        </p>
        <div className="sl-row">
          <Link className={score !== null && score <= 6 ? "btn btn-primary" : "btn"} href={back}>
            {score !== null && score <= 6 ? "Open the rescue plan" : "Go to their steps"}
          </Link>
          {facts?.recap && (
            <button type="button" className={score !== null && score <= 6 ? "btn" : "btn btn-primary"} onClick={() => setMessage(facts.recap)}>
              Send them what we agreed
            </button>
          )}
          {score !== null && score >= 9 && asks?.m37 && (
            <button type="button" className="btn" onClick={() => setMessage(asks.m37)}>
              Ask for a referral
            </button>
          )}
        </div>
        {message && <MessageBox key={message} clientId={clientId} messageId={message} stepId={null} onClose={() => setMessage(null)} />}
      </main>
    );
  }
  if (result)
    return (
      <main className="page page-md sl-call">
        <h1 className="page-title">{OUTCOME[result]}</h1>
        <p className="sl-lead">
          {result === "good"
            ? "Book the formal meeting if you haven't yet, then draft their proposal."
            : result === "ceo"
              ? "Four out of five. The CEO has been told and decides."
              : result === "notyet"
                ? "They go on the not-yet list. Send them one useful tip and check in once a month."
                : result === "yes"
                  ? "Accept the agreement, take the payment and book the kick-off while you're still together."
                  : result === "thinking"
                    ? "Write down the real reason and the exact day you'll talk next. Their follow-ups are ready on Prospects."
                    : result === "done"
                      ? "Check the plan reads well, then send it to them."
                      : "Write down the real reason on their Steps tab."}
        </p>
        {filled && filled.added.length > 0 && (
          <div className="sl-missed">
            <strong>Now in their content plan</strong>
            <ul>
              {filled.added.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
        {filled?.error && <p className="sy-error">{filled.error}</p>}
        <div className="sl-row">
          {kickoff && (
            <Link className="btn btn-primary" href={`/app/clients/${clientId}?tab=plan`}>
              Open their content plan
            </Link>
          )}
          <Link className={kickoff ? "btn" : "btn btn-primary"} href={back}>
            {result === "good" ? "Next: draft their proposal" : "Go to their steps"}
          </Link>
        </div>
      </main>
    );

  if (!callId)
    return (
      <main className="page page-md sl-call">
        <Link href={back} className="back-link">
          ← {known.business}
        </Link>
        <h1 className="page-title">{CALL_NAME[kind]}</h1>
        <p className="sl-lead">
          {parts.length} parts, about {total} minutes. Answers save as you type.
        </p>
        <ol className="sl-plan">
          {parts.map((p) => (
            <li key={p.id}>
              <span>{p.title}</span>
              {p.minutes && <span>{p.minutes} min</span>}
            </li>
          ))}
        </ol>
        {kind === "meeting" && proposalId && (
          <p className="sl-hint">
            Have <Link href={`/app/prospects/proposals/${proposalId}/preview`}>their proposal</Link> open in another tab to share.
          </p>
        )}
        <button type="button" className="btn btn-primary sl-big" onClick={start} disabled={busy}>
          {busy ? "Starting…" : `Start the ${CALL_NAME[kind].toLowerCase()}`}
        </button>
        {error && (
          <p className="sy-error" role="alert">
            {error}
          </p>
        )}
      </main>
    );

  return (
    <main className="page page-md sl-call" ref={top}>
      <div className="sl-top">
        <Link href={back} className="back-link">
          ← {known.business}
        </Link>
        <span className="sl-clock" data-over={secs > soFar * 60 || undefined} title={`This part should end by ${soFar} minutes`}>
          <strong role="timer">
            {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
          </strong>{" "}
          of {total} min
        </span>
      </div>
      <nav className="sl-parts" aria-label="Parts of the call">
        {parts.map((p, i) => (
          <button key={p.id} type="button" aria-current={i === at ? "step" : undefined} data-done={i < at || undefined} onClick={() => move(i)} title={p.title}>
            <span className="sr-only">{p.title}</span>
          </button>
        ))}
        <button type="button" aria-current={last ? "step" : undefined} onClick={() => move(parts.length)} title="Finish">
          <span className="sr-only">Finish</span>
        </button>
      </nav>

      {!last && part && (
        <section key={part.id} aria-label={part.title}>
          <p className="sl-kicker">
            Part {at + 1} of {parts.length}
            {part.minutes ? ` · ${part.minutes} min` : ""}
          </p>
          <h1 className="page-title">{part.title}</h1>
          {part.say && <Say text={part.say} values={values} />}
          {part.tip && <p className="sl-tip">{part.tip}</p>}
          {monthly && facts && <MeetingPart part={part.key ?? ""} facts={facts} clientId={clientId} />}
          {questions.map((q) => q.field === "score" || q.field === "agreed" ? (
            <div key={q.id} className="sl-q">
              <span>{q.title}</span>
              {q.tip && <small>{q.tip}</small>}
              {q.field === "score" ? (
                <ScorePick value={text[q.id] ? Number(text[q.id]) : null} onPick={(n) => type(q.id, String(n))} label={q.title} />
              ) : (
                <AgreedEditor value={text[q.id] ?? ""} onChange={(v) => type(q.id, v)} />
              )}
            </div>
          ) : (
            <label key={q.id} className="sl-q">
              <span>{q.title}</span>
              {q.tip && <small>{q.tip}</small>}
              <textarea rows={2} value={text[q.id] ?? ""} maxLength={4000} onChange={(e) => type(q.id, e.target.value)} placeholder="Their words" />
            </label>
          ))}
          {part.title && worries.length > 0 && kind === "meeting" && at >= parts.length - 3 && (
            <details className="sl-worries" open={/worr/i.test(part.title)}>
              <summary>If they have a worry</summary>
              {worries.map((w) => (
                <details key={w.id}>
                  <summary>{w.title}</summary>
                  {w.say && <Say text={w.say} values={values} />}
                  {w.tip && <p className="sl-tip">{w.tip}</p>}
                </details>
              ))}
            </details>
          )}
        </section>
      )}

      {last && (
        <section aria-label="Finish">
          <h1 className="page-title">Finish the {monthly ? "meeting" : "call"}</h1>
          {missed.length > 0 && (
            <div className="sl-missed">
              <strong>Not answered yet</strong>
              <ul>
                {missed.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="sy-linkbtn" onClick={() => move(m.at)}>
                      {m.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {kind === "discovery" ? (
            <fieldset className="sl-fit">
              <legend>Tick what&rsquo;s true</legend>
              {fits.map((f) => (
                <label key={f.id}>
                  <input type="checkbox" checked={fit.includes(f.field as Fit)} onChange={(e) => setFit(e.target.checked ? [...fit, f.field as Fit] : fit.filter((x) => x !== f.field))} />
                  {f.title}
                </label>
              ))}
              <p className="sl-hint">
                {fit.length === 5 ? "All five: good fit." : fit.length === 4 ? (isCeo ? "Four out of five: you decide." : "Four out of five: the CEO decides.") : `${fit.length} out of five: not yet.`}
              </p>
              {fit.length === 4 && isCeo && (
                <div className="sl-row" role="radiogroup" aria-label="Your decision">
                  {(["good", "notyet"] as const).map((o) => (
                    <label key={o} className="sy-chip" data-on={(ended || "good") === o || undefined}>
                      <input type="radio" name="decide" checked={(ended || "good") === o} onChange={() => setEnded(o)} />
                      {OUTCOME[o]}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          ) : kickoff ? (
            <p className="sl-lead">What you agreed goes into the empty parts of their content plan. Nothing already written is changed.</p>
          ) : monthly ? (
            <p className="sl-lead">Everything agreed goes to the person doing it, with its date. Their score is saved too.</p>
          ) : (
            <fieldset className="sl-fit">
              <legend>How did it end?</legend>
              {(["yes", "thinking", "no"] as const).map((o) => (
                <label key={o}>
                  <input type="radio" name="ended" checked={ended === o} onChange={() => setEnded(o)} />
                  {OUTCOME[o]}
                </label>
              ))}
            </fieldset>
          )}
          <button type="button" className="btn btn-primary sl-big" onClick={finish} disabled={busy || (kind === "meeting" && !ended)}>
            {busy ? "Saving…" : "Finish and save"}
          </button>
        </section>
      )}

      <label className="sl-q">
        <span>Notes</span>
        <textarea rows={2} value={text[NOTES] ?? ""} maxLength={8000} onChange={(e) => type(NOTES, e.target.value)} placeholder="Anything else they said" />
      </label>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      <div className="sl-bar">
        <button type="button" className="btn" onClick={() => move(at - 1)} disabled={at === 0}>
          Back
        </button>
        <span className="sl-status" role="status" data-bad={status === "retry" || undefined}>
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "retry" ? "Not saved yet, trying again" : ""}
        </span>
        {!last && (
          <button type="button" className="btn btn-primary" onClick={() => move(at + 1)}>
            {at === parts.length - 1 ? "Finish" : `Next: ${parts[at + 1].title}`}
          </button>
        )}
      </div>
    </main>
  );
}

/** What to say, with their details in it. Anything we don't know yet is a gap to fill by speaking. */
function Say({ text, values }: { text: string; values: Record<string, string> }) {
  return (
    <blockquote className="sl-say">
      {text.split(/(\{\{\w+\}\})/).map((t, i) => {
        const k = t.match(/^\{\{(\w+)\}\}$/)?.[1];
        if (!k) return <span key={i}>{t}</span>;
        return values[k] ? (
          <mark key={i} className="sl-know">
            {values[k]}
          </mark>
        ) : (
          <mark key={i} className="sl-gap">
            {k.replace(/_/g, " ").replace(/\btime (\d)/, "a time")}
          </mark>
        );
      })}
    </blockquote>
  );
}
