"use client";

import Link from "next/link";
import { useState } from "react";
import { shortDate } from "@/lib/system-format";
import { dayWords } from "@/lib/happy/types";
import type { HappyAll, HappyRow } from "@/lib/happy/load";
import { useSystem } from "@/components/system/useSystem";

const SHOW = [
  { id: "all", label: "All" },
  { id: "wrong", label: "Needs putting right" },
  { id: "review", label: "Not asked for a review" },
  { id: "renew", label: "Renewing soon" },
] as const;

const REVIEW: Record<HappyRow["review"], string> = { done: "Left a review", reminded: "Reminded once", asked: "Asked for a review", "not yet": "Not asked yet" };

/** How happy every client is, worst first, and where this month's reports are (0095). */
export function HappyBoard({ data, role }: { data: HappyAll; role: string }) {
  const [show, setShow] = useState<(typeof SHOW)[number]["id"]>("all");
  const soon = (r: HappyRow) => Boolean(r.renewOn && Date.parse(r.renewOn) - Date.now() < 21 * 86400000);
  const is = (r: HappyRow, k: typeof show) => (k === "wrong" ? Boolean(r.rescue) || r.reasons.length > 0 : k === "review" ? r.review === "not yet" : k === "renew" ? soon(r) : true);
  const rows = data.rows.filter((r) => is(r, show));
  const waiting = data.months.filter((m) => !m.sent);
  return (
    <div className="hp">
      {data.months.length > 0 && (
        <section className="card card-pad-sm" aria-label="Month-end reports">
          <h2 className="cw-h">Month-end reports</h2>
          <p className="cw-sub">{waiting.length ? `${waiting.length} still to send. They draft themselves on the first working day after each client's month ends.` : "All sent."}</p>
          <ul className="hp-months">
            {data.months.map((m) => (
              <li key={m.clientId + m.label}>
                <div>
                  <strong>{m.name}</strong>
                  <small>{m.label}</small>
                  {m.problem && <small>{m.problem}</small>}
                </div>
                <span className={m.sent ? "pill pill-ok" : m.reportId ? "pill pill-warn" : "pill"}>{m.sent ? "Sent" : m.checked ? "Ready to send" : m.reportId ? "Drafted, check it" : "Not drafted yet"}</span>
                <span className={m.met ? "pill pill-ok" : "pill"}>{m.met ? "Met" : "No meeting yet"}</span>
                <Link className="btn" href={m.reportId ? `/app/clients/${m.clientId}/reports/${m.reportId}` : `/app/clients/${m.clientId}?tab=performance`}>
                  {m.reportId ? "Open" : "Draft it"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="seg" role="group" aria-label="Show">
        {SHOW.map((s) => (
          <button key={s.id} type="button" className={show === s.id ? "on" : ""} aria-pressed={show === s.id} onClick={() => setShow(s.id)}>
            {s.label} ({data.rows.filter((r) => is(r, s.id)).length})
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="cw-empty">{show === "wrong" ? "Nobody. That's what you want to see." : "Nobody here."}</p>
      ) : (
        <ul className="sy-rows">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/app/clients/${r.id}?tab=steps`} className="sy-row" data-late={Boolean(r.rescue) || undefined}>
                <span className="sy-row-top">
                  <span className="hp-chip" data-tone={r.score === null ? "none" : r.score <= 6 ? "low" : r.score >= 9 ? "high" : "mid"}>
                    {r.score ?? "?"}
                  </span>
                  <strong>{r.name}</strong>
                  {r.rescue && <span className="pill pill-danger">{r.rescue.ceo ? "Needs the CEO's call" : `Rescue plan: ${r.rescue.left} left`}</span>}
                  {soon(r) && <span className="pill pill-warn">Renews {dayWords(r.renewOn!)}</span>}
                </span>
                {r.reasons.map((x) => (
                  <span key={x} className="hp-reason">
                    {x}
                  </span>
                ))}
                <span className="sy-row-stage">
                  {[
                    r.score === null ? "No score yet" : `${r.askedOn ? `Score from ${dayWords(r.askedOn)}` : ""}${r.before !== null && r.before !== r.score ? `, was ${r.before}` : ""}`,
                    REVIEW[r.review],
                    r.sent ? `Sent us ${r.sent}` : null,
                    r.lead,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.lessons.length > 0 && (
        <details className="sy-past">
          <summary>What we changed after a rescue ({data.lessons.length})</summary>
          <ul className="hp-said">
            {data.lessons.map((l) => (
              <li key={l.id}>
                <span>
                  {l.change}
                  <small>
                    {l.name}, {shortDate(l.at)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {role === "ceo" && <Gift value={data.gift} />}
    </div>
  );
}

/** What people get for sending us someone. Only ever for a referral, never for a review. */
function Gift({ value }: { value: string | null }) {
  const [text, setText] = useState(value ?? "");
  const { call, busy, error } = useSystem();
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="card card-pad-sm sy-set"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(await call("referral_gift_set", { p_gift: text }));
      }}
    >
      <label>
        <span>Thank-you gift when someone they sent joins (leave empty for none)</span>
        <input value={text} onChange={(e) => (setText(e.target.value), setSaved(false))} maxLength={120} />
      </label>
      <button type="submit" className="btn" disabled={busy || text.trim() === (value ?? "")}>
        {saved ? "Saved" : "Save"}
      </button>
      <p className="cw-sub">Only for referrals. Google doesn&rsquo;t allow anything in return for a review, so the review messages can never mention it.</p>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
