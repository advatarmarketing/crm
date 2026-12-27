"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { linkFathomMeeting } from "@/app/app/clients/[id]/actions";
import { PointList } from "@/components/training/ScoreCard";
import { draftProposalAction, reviewCallAction } from "@/app/app/prospects/sales-actions";
import { useSystem } from "@/components/system/useSystem";
import { shortDate } from "@/lib/system-format";
import type { SalesView } from "@/lib/sales/load";
import { CALL_NAME, OUTCOME, type Review, type SalesCall } from "@/lib/sales/types";

/**
 * Selling to this lead (0090), at the top of their Steps tab: start a
 * call, draft the proposal from it, and see how each call went.
 */
export function SalesPanel({ clientId, sales, stage, isCeo, names }: { clientId: string; sales: SalesView; stage: number; isCeo: boolean; names: Record<string, string> }) {
  const router = useRouter();
  const { call, busy, error, setError } = useSystem();
  // Opens by itself whenever there's a new call to look back on, and never shuts by itself once it's been reviewed.
  const toReview = sales.recordings.filter((r) => r.mine && r.readable && !sales.reviews[r.id]).length;
  const [callsOpen, setCallsOpen] = useState(toReview > 0);
  useEffect(() => {
    if (toReview > 0) setCallsOpen(true);
  }, [toReview]);
  const [working, setWorking] = useState<"draft" | "paste" | null>(null);
  const [template, setTemplate] = useState(sales.templateId ?? "");
  const [pasting, setPasting] = useState(false);
  const hasWords = sales.calls.some((c) => Object.keys(c.answers).length) || sales.recordings.some((r) => r.readable);
  const waiting = sales.calls.find((c) => c.outcome === "ceo");
  const latest = sales.drafts[0];

  async function draft() {
    setWorking("draft");
    setError(null);
    const r = await draftProposalAction(clientId, template || null).catch(() => ({ error: "It took too long or the connection dropped. Check Prospects before trying again.", proposalId: undefined }));
    if (r.proposalId) return router.push(`/app/prospects/proposals/${r.proposalId}/edit`);
    setWorking(null);
    setError(r.error);
  }

  return (
    <section className="card card-pad-sm sl-panel" aria-label="Sales">
      <div className="sl-row">
        <Link className={`btn${stage <= 3 && !hasWords ? " btn-primary" : ""}`} href={`/app/clients/${clientId}/call?kind=discovery`}>
          Start discovery call
        </Link>
        <button type="button" className={`btn${stage <= 3 && hasWords && !latest ? " btn-primary" : ""}`} onClick={draft} disabled={working !== null || !hasWords} title={hasWords ? undefined : "Run a call or paste a summary first"}>
          {working === "draft" ? "Reading the call…" : latest ? "Draft a new version" : "Draft proposal"}
        </button>
        <Link className={`btn${stage === 4 || latest ? " btn-primary" : ""}`} href={`/app/clients/${clientId}/call?kind=meeting`}>
          Start formal meeting
        </Link>
        {latest && (
          <Link className="sy-linkbtn" href={`/app/prospects/deals/${latest.dealId}?v=${latest.id}`}>
            Open their proposal (version {latest.version})
          </Link>
        )}
      </div>
      {!sales.scriptReady && <p className="sl-hint">The scripts aren&rsquo;t loaded yet. Run the &ldquo;sales words&rdquo; SQL in Supabase.</p>}
      {working === "draft" && <p className="sl-hint">This takes up to a minute. It opens the draft when it&rsquo;s ready. Nothing is sent to the client.</p>}
      {!hasWords && <p className="sl-hint">To draft a proposal, run a call in call mode or paste the call&rsquo;s summary.</p>}
      {sales.templates.length > 1 && (
        <label className="sl-template">
          Prices from
          <select value={template} onChange={(e) => setTemplate(e.target.value)}>
            {sales.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {waiting && (
        <div className="sl-decide">
          <span>Their discovery call scored 4 out of 5. {isCeo ? "Good fit?" : "Waiting for the CEO to decide."}</span>
          {isCeo && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => call("sales_call_decide", { p_call: waiting.id, p_good: true })}>
                Good fit
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => call("sales_call_decide", { p_call: waiting.id, p_good: false })}>
                Not yet
              </button>
            </>
          )}
        </div>
      )}

      {(sales.calls.length > 0 || sales.recordings.length > 0) && (
        <details className="sl-calls" open={callsOpen} onToggle={(e) => setCallsOpen(e.currentTarget.open)}>
          <summary>
            Calls so far ({sales.calls.length + sales.recordings.length})
          </summary>
          {sales.calls.map((c) => (
            <CallAnswers key={c.id} c={c} who={c.started_by ? names[c.started_by] ?? null : null} />
          ))}
          {sales.recordings.map((r) => (
            <div key={r.id} className="sl-rec">
              <p>
                <strong>{r.title || "Recorded call"}</strong>, {shortDate(r.at)}
                {r.url && (
                  <>
                    {" · "}
                    <a href={r.url} target="_blank" rel="noopener noreferrer">
                      Watch it
                    </a>
                  </>
                )}
                {r.matchedBy && <span className="sl-hint"> Matched by {r.matchedBy}.</span>}
              </p>
              {r.mine && r.readable && <CallReview id={r.id} first={sales.reviews[r.id] ?? null} />}
            </div>
          ))}
        </details>
      )}

      {pasting ? (
        <form
          className="sl-paste"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            f.set("clientId", clientId);
            setWorking("paste");
            setError(null);
            const r = await linkFathomMeeting({ error: null, success: null }, f).catch(() => ({ error: "No connection. Check your internet and try again.", success: null }));
            setWorking(null);
            if (r.error) return setError(r.error);
            setPasting(false);
            router.refresh();
          }}
        >
          <label>
            <span>Which call was it?</span>
            <select name="title" defaultValue={stage >= 4 ? CALL_NAME.meeting : CALL_NAME.discovery}>
              <option>{CALL_NAME.discovery}</option>
              <option>{CALL_NAME.meeting}</option>
            </select>
          </label>
          <label>
            <span>Summary or transcript</span>
            <textarea name="notes" rows={7} placeholder="Copy it from Fathom and paste it here" required />
          </label>
          <label>
            <span>Recording link (if there is one)</span>
            <input name="meetingUrl" type="url" placeholder="https://fathom.video/..." />
          </label>
          <div className="sl-row">
            <button type="submit" className="btn btn-primary" disabled={working !== null}>
              {working === "paste" ? "Saving…" : "Save the call"}
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setPasting(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="sy-linkbtn" onClick={() => setPasting(true)}>
          Paste a call summary
        </button>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function CallAnswers({ c, who }: { c: SalesCall; who: string | null }) {
  const list = Object.values(c.answers);
  return (
    <details className="sl-rec">
      <summary>
        <strong>{CALL_NAME[c.call]}</strong>, {shortDate(c.started_at)}
        {who ? ` by ${who}` : ""}: {c.outcome ? OUTCOME[c.outcome] : "not finished"} · {list.length} answer{list.length === 1 ? "" : "s"}
      </summary>
      <dl className="sl-answers">
        {list.map((a, i) => (
          <div key={i}>
            <dt>{a.q}</dt>
            <dd>{a.a}</dd>
          </div>
        ))}
        {c.notes && (
          <div>
            <dt>Notes</dt>
            <dd>{c.notes}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}

/** Made the first time it's opened, then kept. Only the person on the call and the CEO get here. */
function CallReview({ id, first }: { id: string; first: Review | null }) {
  const [review, setReview] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!review)
    return (
      <>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await reviewCallAction(id).catch(() => ({ error: "No connection. Check your internet and try again.", review: undefined }));
            setBusy(false);
            if (r.review) setReview(r.review);
            else setError(r.error);
          }}
        >
          {busy ? "Listening back…" : "See how it went"}
        </button>
        {error && (
          <p className="sy-error" role="alert">
            {error}
          </p>
        )}
      </>
    );
  return (
    <div className="sl-review">
      {review.points && typeof review.score === "number" && (
        <details>
          <summary>
            <b>
              {review.score} out of {review.points.length}
            </b>
            {review.checked_at ? "" : ". Waiting for the CEO to check it."}
          </summary>
          <PointList points={review.points} />
        </details>
      )}
      {review.good && (
        <p>
          <b>Went well:</b> {review.good}
          {review.good_quote && <q>{review.good_quote}</q>}
        </p>
      )}
      {review.improve && (
        <p>
          <b>Next time:</b> {review.improve}
          {review.improve_quote && <q>{review.improve_quote}</q>}
        </p>
      )}
      <p>
        <b>Talking:</b> {review.ours_pct === null ? "we can't tell who spoke from a summary." : `you ${review.ours_pct}%, them ${100 - review.ours_pct}%.${review.ours_pct > 50 ? " Aim to talk less than they do." : ""}`}
      </p>
      {review.missed.length > 0 ? (
        <div>
          <b>Missed from the script:</b>
          <ul>
            {review.missed.map((m, i) => (
              <li key={i}>
                {m.part}: {m.note}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p>Nothing missed from the script.</p>
      )}
      <p className="sl-hint">Only you and the CEO see this.</p>
    </div>
  );
}
