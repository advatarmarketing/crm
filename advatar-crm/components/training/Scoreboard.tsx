"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STEP_NAME, howLong, type BoardRow, type TrainingItem } from "@/lib/training/types";
import type { ToCheck } from "@/lib/training/load";
import { rpc } from "./rpc";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const of = (n: number, all: number) => (all ? `${Math.round((n / all) * 100)}%` : "");

/** The numbers, all counted from the CRM. Your own; the CEO sees everyone's. */
export function Scoreboard({ rows, days, totalDays, steps, isCeo, team, scored }: { rows: BoardRow[]; days: number; totalDays: number; steps: TrainingItem[]; isCeo: boolean; team: { id: string; name: string }[]; scored: ToCheck[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState("");
  const set = async (id: string, what: string, value: string | null = null) => {
    setBusy(true);
    setError(null);
    const r = await rpc("sales_person_set", { p_person: id, p_what: what, p_value: value });
    setBusy(false);
    setError(r.error);
    router.refresh();
  };
  const waiting = scored.filter((s) => !s.checked);
  const rest = team.filter((t) => !rows.some((r) => r.id === t.id && r.step !== null));
  return (
    <div className="tr">
      {isCeo && (
        <form
          className="sl-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (add) void set(add, "start").then(() => setAdd(""));
          }}
        >
          <select aria-label="Who to train" value={add} onChange={(e) => setAdd(e.target.value)}>
            <option value="">Start someone&rsquo;s 14 days</option>
            {rest.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn" disabled={!add || busy}>
            Start
          </button>
        </form>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
      {isCeo && waiting.length > 0 && (
        <section>
          <h2 className="tr-h">Calls to check ({waiting.length})</h2>
          <p className="sl-hint">Tick what really happened. A score only counts once you&rsquo;ve checked it.</p>
          {waiting.map((s) => (
            <Check key={s.callId} s={s} />
          ))}
        </section>
      )}
      <div className="sl-row tr-range" role="group" aria-label="Leads given in the last">
        <span className="sl-hint">Leads given in the last</span>
        {[30, 90, 365].map((d) => (
          <Link key={d} href={`/app/journey/sales?tab=scores&days=${d}`} aria-current={d === days ? "true" : undefined} scroll={false}>
            {d === 365 ? "year" : `${d} days`}
          </Link>
        ))}
      </div>
      {rows.length === 0 && <p className="access-note">Nobody is on the sales side yet.</p>}
      {rows.map((r) => {
        const low = r.calls.n14 >= 2 && (r.calls.avg14 ?? 10) < 7;
        const mine = scored.filter((s) => s.personId === r.id);
        const week = mine.filter((s) => Date.now() - Date.parse(s.at) < 7 * 86400000).sort((a, b) => b.score - a.score);
        const stats: [string, string | number, string?][] = [
          ["Leads given", r.leads],
          ["Reached", r.reached, of(r.reached, r.leads)],
          ["Calls booked", r.booked, of(r.booked, r.leads)],
          ["Turned up", r.turned_up, r.due ? `${of(r.came_of_due, r.due)} of booked` : ""],
          ["Good fit", r.good, of(r.good, r.turned_up)],
          ["Proposals", r.proposals],
          ["Closed", r.closed, of(r.closed, r.proposals)],
          ["Still here after 90 days", r.old_enough ? `${r.stayed} of ${r.old_enough}` : "Too soon"],
          ["First reply", howLong(r.reply_minutes), r.reply_minutes === null ? "" : "usually"],
          ["Real calls scored", r.calls.n ? `${r.calls.avg} of 10` : "None yet", r.calls.n ? `${r.calls.n} checked` : ""],
        ];
        return (
          <section key={r.id} className="card tr-person">
            <div className="tr-phead">
              <h2>{isCeo ? r.name : "Your numbers"}</h2>
              {r.step === null ? (
                <span className="pill">Not in the training</span>
              ) : r.step === 0 ? (
                <span className="pill pill-info">
                  Day {Math.min(r.days_done + 1, totalDays)} of {totalDays}
                </span>
              ) : (
                <span className="pill pill-ok">Step {r.step}</span>
              )}
              {low && <span className="pill pill-warn">Under 7 for two weeks</span>}
            </div>
            <dl className="tr-stats">
              {stats.map(([k, v, s]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    {v}
                    {s && <small> {s}</small>}
                  </dd>
                </div>
              ))}
            </dl>
            {r.practice.n > 0 && (
              <p className="sl-hint">
                Practice: {r.practice.n} {r.practice.n === 1 ? "call" : "calls"}, best {r.practice.best}, last {r.practice.last}.
              </p>
            )}
            {r.step === 1 && (
              <p className="sl-hint">
                To move up: {Math.min(r.talks, 30)} of 30 real conversations{r.due ? `, and ${of(r.came_of_due, r.due)} of booked people turned up (aim for 60%)` : ""}.
              </p>
            )}
            {low && <p className="tr-focus">{isCeo ? "Go back one step with help, not blame." : "Let's go over a call together this week."}</p>}
            {isCeo && r.stuck && (
              <div className="tr-focus">
                <p>Three tries at {r.stuck}, not passed yet. You decide.</p>
                <button type="button" className="btn" disabled={busy} onClick={() => set(r.id, "tries")}>
                  Give 3 more tries
                </button>
              </div>
            )}
            {isCeo && r.step !== null && (
              <div className="tr-manage">
                <label>
                  <span>Leads they can have</span>
                  <select value={r.step} disabled={busy} onChange={(e) => set(r.id, "step", e.target.value)}>
                    {[0, ...steps.map((s) => s.position)].map((n) => (
                      <option key={n} value={n}>
                        {STEP_NAME(n, steps)}
                      </option>
                    ))}
                  </select>
                </label>
                <Focus key={r.focus ?? ""} first={r.focus ?? ""} save={(v) => set(r.id, "focus", v)} />
                {week.length > 1 && (
                  <p className="sl-hint">
                    For your weekly half hour: best call {week[0].client} ({week[0].score}), hardest {week[week.length - 1].client} ({week[week.length - 1].score}).
                  </p>
                )}
              </div>
            )}
            {!isCeo && r.focus && (
              <p className="tr-focus">
                <b>Work on this:</b> {r.focus}
              </p>
            )}
          </section>
        );
      })}
      {scored.some((s) => s.checked) && (
        <section>
          <h2 className="tr-h">Checked calls</h2>
          <ul className="tr-runs">
            {scored
              .filter((s) => s.checked)
              .slice(0, 15)
              .map((s) => (
                <li key={s.callId}>
                  <Link href={`/app/clients/${s.clientId}?tab=steps`}>
                    {isCeo ? `${s.person} with ` : ""}
                    {s.client}, {day(s.at)}
                  </Link>
                  <span>
                    <b>{s.score}</b> out of 10
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
      {!isCeo && waiting.length > 0 && <p className="sl-hint">{waiting.length} of your real calls {waiting.length === 1 ? "is" : "are"} waiting for the CEO to check.</p>}
      {isCeo && (
        <p className="sl-hint">
          Every month: look at these, decide who moves up and who needs help, and change one line of the script. <Link href="/app/system?tab=script">Open the scripts</Link>
        </p>
      )}
    </div>
  );
}

function Focus({ first, save }: { first: string; save: (v: string) => void }) {
  const [v, setV] = useState(first);
  return (
    <form
      className="sl-row"
      onSubmit={(e) => {
        e.preventDefault();
        save(v);
      }}
    >
      <label>
        <span>One thing to work on (they see this)</span>
        <input value={v} maxLength={300} onChange={(e) => setV(e.target.value)} placeholder="Agree it together each week" />
      </label>
      {v.trim() !== first && (
        <button type="submit" className="btn">
          Save
        </button>
      )}
    </form>
  );
}

function Check({ s }: { s: ToCheck }) {
  const router = useRouter();
  const [got, setGot] = useState(s.points.map((p) => p.got));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <details className="card card-pad-sm tr-check1">
      <summary>
        {s.person} with {s.client}, {day(s.at)} <b>{got.filter(Boolean).length} of 10</b>
      </summary>
      {s.url && (
        <p>
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            Watch the call
          </a>
        </p>
      )}
      <ul className="tr-points">
        {s.points.map((p, i) => (
          <li key={i} data-got={got[i] || undefined}>
            <label>
              <input type="checkbox" checked={got[i]} onChange={(e) => setGot(got.map((g, k) => (k === i ? e.target.checked : g)))} />
              <div>
                {p.t}
                <small>{p.quote ? `“${p.quote}”` : p.why}</small>
              </div>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await rpc("call_score_check", { p_call: s.callId, p_got: got });
          setBusy(false);
          if (r.error) return setError(r.error);
          router.refresh();
        }}
      >
        That&rsquo;s right
      </button>
      {error && <p className="sy-error" role="alert">{error}</p>}
    </details>
  );
}
