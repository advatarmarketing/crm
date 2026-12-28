"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rpc } from "@/components/training/rpc";
import { useSystem } from "@/components/system/useSystem";
import { dayMonth, type Recording } from "@/lib/extra/types";
import type { SalesService } from "@/lib/extra/load";
import { WrittenYes } from "./OfferForm";

/** Practice calls for one client's offer, and the recordings the client listens to (0096). */
export function PractiseFor({ clientId, runs, practised, ready }: { clientId: string; runs: SalesService["practice"]; practised: number; ready: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = runs.find((r) => r.mine && r.score === null);
  return (
    <div className="xs-form">
      <p>
        <strong>{Math.min(practised, 5)} of 5</strong> done. A computer plays someone asking about the offer, then scores you on the same 10 points.
      </p>
      <div className="sl-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !ready}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await rpc<string>("practice_start_for", { p_client: clientId });
            if (r.data) return router.push(`/app/journey/sales/practice/${r.data}`);
            setBusy(false);
            setError(r.error ?? "Couldn't start the call.");
          }}
        >
          {open ? "Carry on with your call" : "Start a practice call"}
        </button>
        {!ready && <span className="sl-hint">Name the offer and its price first.</span>}
      </div>
      {runs.some((r) => r.score !== null) && (
        <ul className="xs-lines">
          {runs
            .filter((r) => r.score !== null)
            .slice(0, 8)
            .map((r) => (
              <li key={r.id}>
                {r.mine ? <Link href={`/app/journey/sales/practice/${r.id}`}>{r.name}</Link> : r.name}, {dayMonth(r.at)}: <b>{r.score}</b> out of 10
              </li>
            ))}
        </ul>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}

export function Recordings({ clientId, list, lead }: { clientId: string; list: Recording[]; lead: boolean }) {
  const [v, setV] = useState({ title: "", url: "" });
  const [who, setWho] = useState({ name: "", where: "" });
  const [yes, setYes] = useState<string | null>(null);
  const { call, busy, error } = useSystem();
  const waiting = list.filter((r) => !r.ok_at);
  return (
    <div className="xs-form">
      <p className="cw-sub">Record two practice calls and paste the links. Tell whoever&rsquo;s on the call that you&rsquo;re recording.</p>
      {list.length > 0 && (
        <ul className="xs-lines">
          {list.map((r) => (
            <li key={r.id}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                {r.title}
              </a>
              {r.ok_at ? (
                <span className="xs-ok">
                  ✓ {r.ok_name} is happy, {dayMonth(r.ok_at)}
                </span>
              ) : (
                <span className="sl-hint">{r.change_note ? `Change: ${r.change_note}` : r.sent_at ? "Waiting for them" : "Not sent yet"}</span>
              )}
              {!r.ok_at && lead && (
                <button type="button" className="sy-linkbtn" onClick={() => setYes(yes === r.id ? null : r.id)}>
                  They said yes another way
                </button>
              )}
              <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("recording_remove", { p_id: r.id })}>
                Remove
              </button>
              {yes === r.id && <WrittenYes v={who} set={setWho} busy={busy} save={async () => (await call("sales_answer", { p_client: clientId, p_what: r.id, p_ok: true, p_note: null, p_name: who.name, p_where: who.where })) && setYes(null)} />}
            </li>
          ))}
        </ul>
      )}
      <form
        className="sl-row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call("recording_add", { p_client: clientId, p_title: v.title, p_url: v.url })) setV({ title: "", url: "" });
        }}
      >
        <input required maxLength={200} aria-label="Name of the recording" placeholder="Name, e.g. Practice call 1" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
        <input required type="url" maxLength={1000} aria-label="Link to the recording" placeholder="https://…" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} />
        <button type="submit" className="btn" disabled={busy}>
          Add
        </button>
      </form>
      <p className="sl-hint">Open the link in a private window first, to check the client will be able to play it.</p>
      {lead && waiting.length > 0 && list.length >= 2 && (
        <div className="sl-row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => call("recordings_ask", { p_client: clientId })}>
            {waiting.every((r) => r.sent_at) ? "Ask them again" : "Ask the client to listen"}
          </button>
        </div>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
