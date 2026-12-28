"use client";

import Link from "next/link";
import { useState } from "react";
import { shortDate } from "@/lib/system-format";
import { dayWords, likelyKind, reviewWords, SCORE_KIND, type Happy, type ScoreKind } from "@/lib/happy/types";
import { MessageBox } from "@/components/system/MessageBox";
import { useSystem } from "@/components/system/useSystem";
import { ActionItem } from "./ActionItem";
import { RescueCard } from "./RescueCard";
import { ScorePick } from "./ScorePick";

/**
 * How happy a client is, and what we do about it (0095). Sits at the top of
 * their Steps. A videographer sees the scores and their own jobs, nothing else.
 */
export function HappyPanel({ clientId, happy, role, me, now, origin, isLead = false }: { clientId: string; happy: Happy; role: string; me: string | null; now: number; origin: string; isLead?: boolean }) {
  const lead = role !== "videographer";
  const todo = happy.actions.filter((a) => a.kind !== "rescue" && !(a.kind === "ceo" && happy.rescue) && (lead || a.owner === "videographer"));
  // Before they're a client: only what's waiting, such as thanking whoever sent them.
  if (isLead)
    return todo.some((a) => !a.done_at) ? (
      <section className="card card-pad-sm hp" aria-label="To do">
        <h2 className="cw-h">To do for them</h2>
        <ul className="sy-steps">
          {todo.filter((a) => !a.done_at).map((a) => (
            <ActionItem key={a.id} action={a} role={role} now={now} messageId={a.message_key ? happy.messages[a.message_key] : undefined} canRemove />
          ))}
        </ul>
      </section>
    ) : null;
  return (
    <div className="hp" id="happy">
      {lead && happy.rescue && (
        <RescueCard clientId={clientId} rescue={happy.rescue} actions={happy.actions} flags={happy.flags.filter((f) => f.kind !== "pay").map((f) => f.reason)} messages={happy.messages} role={role} now={now} lastDay={happy.lastDay} />
      )}
      {happy.flags
        .filter((f) => f.kind === "pay" || !happy.rescue)
        .map((f) => (
          <p key={f.id} className="cw-alert">
            {f.reason}
          </p>
        ))}
      {lead && happy.month && <MonthCard clientId={clientId} month={happy.month} openMeeting={happy.openMeeting} ready={happy.meetingReady} />}
      <Scores clientId={clientId} happy={happy} role={role} me={me} now={now} />
      {(lead || todo.length > 0) && <Todo clientId={clientId} happy={happy} todo={todo} role={role} now={now} today={happy.today} />}
      {lead && <Asks clientId={clientId} happy={happy} origin={origin} />}
    </div>
  );
}

function MonthCard({ clientId, month, openMeeting, ready }: { clientId: string; month: NonNullable<Happy["month"]>; openMeeting: boolean; ready: boolean }) {
  const report = month.reportId ? `/app/clients/${clientId}/reports/${month.reportId}` : null;
  return (
    <section className="card card-pad-sm" aria-label="This month">
      <h2 className="cw-h">{month.label.replace(/^\w/, (c) => c.toUpperCase())}: report and meeting</h2>
      <p className="cw-sub">
        {!report
          ? month.problem ?? "Their report drafts itself on the first working day after their month ends."
          : month.sent
            ? "The report has been sent."
            : month.checked
              ? "The report is checked. Send it when you're ready."
              : "The report is drafted. Check it, write the three lines, then send it."}
      </p>
      <div className="sl-row">
        {report ? (
          <Link className={month.sent ? "btn" : "btn btn-primary"} href={report}>
            {month.sent ? "Open the report" : month.checked ? "Send the report" : "Check the report"}
          </Link>
        ) : (
          <Link className="btn" href={`/app/clients/${clientId}?tab=performance`}>
            Draft it on Performance
          </Link>
        )}
        {ready && (
          <Link className={month.sent || openMeeting ? "btn btn-primary" : "btn"} href={`/app/clients/${clientId}/call?kind=monthly`}>
            {openMeeting ? "Carry on with the meeting" : "Run the monthly meeting"}
          </Link>
        )}
      </div>
    </section>
  );
}

function Scores({ clientId, happy, role, me, now }: { clientId: string; happy: Happy; role: string; me: string | null; now: number }) {
  const { call, busy, error } = useSystem();
  const [adding, setAdding] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [words, setWords] = useState("");
  const [kind, setKind] = useState<ScoreKind>(() => likelyKind(happy.signedOn, happy.scores, now));
  const lead = role !== "videographer";
  const last = happy.scores[0];
  const before = happy.scores[1];
  const line = [...happy.scores].reverse();
  const move = last && before ? last.score - before.score : 0;
  const mayRemove = (s: Happy["scores"][number]) => lead && (role === "ceo" || (s.added_by === me && now - Date.parse(s.created_at) < 86400000));
  return (
    <section className="card card-pad-sm" aria-label="How happy they are">
      <div className="hp-head">
        <h2 className="cw-h">How happy they are</h2>
        {last && (
          <p className="hp-now" data-tone={last.score <= 6 ? "low" : last.score >= 9 ? "high" : "mid"}>
            <strong>{last.score}</strong> out of 10
            {move !== 0 && <span>{move > 0 ? `up ${move}` : `down ${-move}`}</span>}
          </p>
        )}
      </div>
      {!last && <p className="cw-sub">No score yet. {lead ? "Ask at day 14, day 30 and every monthly meeting: “Out of 10, how happy are you with us?”" : ""}</p>}
      {line.length > 1 && (
        <ol className="hp-line" aria-label="Scores over time">
          {line.map((s) => (
            <li key={s.id} title={`${SCORE_KIND[s.kind]}, ${dayWords(s.asked_on)}: ${s.score}`}>
              <span className="hp-bar" data-tone={s.score <= 6 ? "low" : s.score >= 9 ? "high" : "mid"} style={{ height: `${Math.max(6, s.score * 10)}%` }} />
              <b>{s.score}</b>
              <small>{dayWords(s.asked_on)}</small>
            </li>
          ))}
        </ol>
      )}
      {happy.scores.some((s) => s.words) || happy.scores.length > 0 ? (
        <details className="sy-past">
          <summary>What they said ({happy.scores.length})</summary>
          <ul className="hp-said">
            {happy.scores.map((s) => (
              <li key={s.id}>
                <strong>{s.score}</strong>
                <span>
                  {s.words ? `“${s.words}”` : "No words written down."}
                  <small>
                    {SCORE_KIND[s.kind]}, {dayWords(s.asked_on)}
                    {mayRemove(s) && (
                      <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("score_remove", { p_score: s.id })}>
                        Typed wrong, take it off
                      </button>
                    )}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {lead && !adding && (
        <button type="button" className="btn hp-add" onClick={() => setAdding(true)}>
          Add a score
        </button>
      )}
      {lead && adding && (
        <form
          className="hp-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("score_add", { p_client: clientId, p_score: score, p_words: words, p_kind: kind })) {
              setAdding(false);
              setScore(null);
              setWords("");
            }
          }}
        >
          <ScorePick value={score} onPick={setScore} label="Their score out of 10" />
          <label className="sl-q">
            <span>What they said</span>
            <textarea rows={2} value={words} onChange={(e) => setWords(e.target.value)} maxLength={2000} placeholder="Their words" />
          </label>
          <div className="sl-row" role="radiogroup" aria-label="When you asked">
            {(["day14", "day30", "monthly", "other"] as const).map((k) => (
              <label key={k} className="sy-chip" data-on={kind === k || undefined}>
                <input type="radio" name="score-kind" checked={kind === k} onChange={() => setKind(k)} />
                {SCORE_KIND[k]}
              </label>
            ))}
          </div>
          <div className="sl-row">
            <button type="submit" className="btn btn-primary" disabled={busy || score === null}>
              {busy ? "Saving…" : "Save the score"}
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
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

function Todo({ clientId, happy, todo, role, now, today }: { clientId: string; happy: Happy; todo: Happy["actions"]; role: string; now: number; today: string }) {
  const { call, busy, error } = useSystem();
  const [adding, setAdding] = useState<"" | "action" | "win" | "wrong">("");
  const [text, setText] = useState("");
  const [owner, setOwner] = useState("lead");
  const [due, setDue] = useState("");
  const lead = role !== "videographer";
  const open = todo.filter((a) => !a.done_at);
  const done = todo.filter((a) => a.done_at);
  const shut = () => (setAdding(""), setText(""), setDue(""));
  const pick = (k: typeof adding) => (setText(""), setAdding(adding === k ? "" : k));
  return (
    <section className="card card-pad-sm" aria-label="Agreed with them">
      <h2 className="cw-h">{lead ? "Agreed with them" : "For you to do"}</h2>
      {open.length === 0 ? (
        <p className="cw-sub">Nothing waiting. What you agree in a monthly meeting shows here, with who does it and by when.</p>
      ) : (
        <ul className="sy-steps">
          {open.map((a) => (
            <ActionItem key={a.id} action={a} role={role} now={now} messageId={a.message_key ? happy.messages[a.message_key] : undefined} canRemove={lead} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details className="sy-past">
          <summary>Done lately ({done.length})</summary>
          <ul className="sy-steps">
            {done.map((a) => (
              <ActionItem key={a.id} action={a} role={role} now={now} />
            ))}
          </ul>
        </details>
      )}
      {lead && (
        <>
          <div className="sl-row hp-add">
            <button type="button" className="btn" aria-expanded={adding === "action"} onClick={() => pick("action")}>
              Add something agreed
            </button>
            <button type="button" className="btn" aria-expanded={adding === "win"} onClick={() => pick("win")}>
              Something went really well
            </button>
            {!happy.rescue && (
              <button type="button" className="btn" aria-expanded={adding === "wrong"} onClick={() => pick("wrong")}>
                Something&rsquo;s wrong
              </button>
            )}
          </div>
          {adding && (
            <form
              className="hp-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok =
                  adding === "action"
                    ? await call("action_add", { p_client: clientId, p_text: text, p_owner: owner, p_due: due })
                    : adding === "win"
                      ? await call("win_add", { p_client: clientId, p_what: text })
                      : await call("rescue_start", { p_client: clientId, p_reason: text });
                if (ok) shut();
              }}
            >
              <label className="sl-q">
                <span>{adding === "action" ? "What's been agreed" : adding === "win" ? "What went well" : "What's wrong"}</span>
                {adding === "win" && <small>A video doing well, a new customer from our work, or something kind they said.</small>}
                {adding === "wrong" && <small>This starts their 7-step rescue plan and tells the CEO.</small>}
                <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
              </label>
              {adding === "action" && (
                <div className="sy-fields">
                  <label>
                    <span>Who does it</span>
                    <select value={owner} onChange={(e) => setOwner(e.target.value)}>
                      <option value="lead">Client lead</option>
                      <option value="videographer">Videographer</option>
                      <option value="ceo">CEO</option>
                    </select>
                  </label>
                  <label>
                    <span>By when</span>
                    <input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} />
                  </label>
                </div>
              )}
              <div className="sl-row">
                <button type="submit" className="btn btn-primary" disabled={busy || text.trim().length < 3 || (adding === "action" && !due)}>
                  {busy ? "Saving…" : adding === "wrong" ? "Start the rescue plan" : "Save"}
                </button>
                <button type="button" className="sy-linkbtn" onClick={shut}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Asks({ clientId, happy, origin }: { clientId: string; happy: Happy; origin: string }) {
  const { call, busy, error } = useSystem();
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const r = happy.review;
  const next = r?.done_at ? "m36" : !r?.asked_at ? "m34" : !r.reminded_at ? "m35" : null;
  const nextLabel = next === "m34" ? "Get the ask ready" : next === "m35" ? "Get the reminder ready" : "Get the thank-you ready";
  const story = (k: "renewal" | "case") => happy.stories.find((s) => s.kind === k);
  const c = story("case");
  const paused = Boolean(happy.rescue) && next !== "m36";
  async function share() {
    const { createClient } = await import("@/lib/supabase/client");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createClient() as any).rpc("referral_code", { p_client: clientId });
    const url = data ? `${origin}/form?from=${data}` : null;
    setLink(url);
    if (url)
      await navigator.clipboard.writeText(url).then(
        () => setCopied(true),
        () => setCopied(false)
      );
  }
  return (
    <details className="card card-pad-sm hp-asks" open={Boolean(r?.asked_at && !r.done_at)}>
      <summary>Review, referrals and their story</summary>
      <div className="wp">
        <div className="wp-row">
          <div>
            <strong>Google review</strong>
            <p>{reviewWords(r, happy.reviewDue ? dayWords(happy.reviewDue) : null, Boolean(happy.rescue))}</p>
          </div>
          <div className="sl-row">
            {next && happy.messages[next] && !paused && (
              <button type="button" className="btn" aria-expanded={message === next} onClick={() => setMessage(message === next ? null : next)}>
                {nextLabel}
              </button>
            )}
            <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("review_done", { p_client: clientId, p_done: !r?.done_at })}>
              {r?.done_at ? "No, they haven't" : "They've left one"}
            </button>
          </div>
          {message === next && next && happy.messages[next] && <MessageBox clientId={clientId} messageId={happy.messages[next]} stepId={null} onClose={() => setMessage(null)} />}
        </div>
        <div className="wp-row">
          <div>
            <strong>Who they&rsquo;ve sent us</strong>
            <p>{happy.sent.length ? happy.sent.map((s) => `${s.name}${s.joined ? " (joined)" : ""}`).join(", ") : "Nobody yet. Their own link puts their name on anyone who uses it."}</p>
            {link && <p className="hp-link">{link}</p>}
          </div>
          <button type="button" className="btn" onClick={share}>
            {copied ? "Copied" : "Copy their link"}
          </button>
        </div>
        <div className="wp-row">
          <div>
            <strong>Their story so far</strong>
            <p>{story("renewal")?.shared_at ? "Shared with them." : "One page for the renewal: where they started, what we did, what's changed, what's next."}</p>
          </div>
          <Link className="btn" href={`/app/clients/${clientId}/story/renewal`}>
            Open
          </Link>
        </div>
        <div className="wp-row">
          <div>
            <strong>Case study</strong>
            <p>
              {!c
                ? "Drafted from their real numbers. Nobody sees it until they say yes in writing."
                : c.published_at
                  ? "On the enquiry page."
                  : c.status === "yes"
                    ? "They said yes. It can go on the enquiry page."
                    : c.status === "no"
                      ? "They'd rather not. Leave it there."
                      : c.status === "asked"
                        ? "Waiting for their yes."
                        : "Drafted."}
            </p>
          </div>
          <Link className="btn" href={`/app/clients/${clientId}/story/case`}>
            Open
          </Link>
        </div>
      </div>
      {happy.past.length > 0 && (
        <details className="sy-past">
          <summary>Earlier rescue plans ({happy.past.length})</summary>
          <ul className="hp-said">
            {happy.past.map((p) => (
              <li key={p.id}>
                <span>
                  {p.reason}
                  <small>
                    {shortDate(p.started_at)} to {shortDate(p.finished_at!)}. {p.stopped_why ? `Stopped: ${p.stopped_why}` : p.change ? `We changed: ${p.change}` : "Finished."}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
