"use client";

import Link from "next/link";
import { useState } from "react";
import type { Overview } from "@/lib/system";
import { dueNow, type SystemStage } from "@/lib/system-format";
import { SetStage } from "./SetStage";

const SHOW = [
  { id: "all", label: "All" },
  { id: "late", label: "Late" },
  { id: "stuck", label: "Stuck" },
  { id: "person", label: "Needs a person" },
] as const;

/** Every client by stage: what's late, what's stuck, and who has the next step. */
export function OverviewBoard({ data, stages, canManage, now }: { data: Overview; stages: SystemStage[]; canManage: boolean; now: number }) {
  const [show, setShow] = useState<(typeof SHOW)[number]["id"]>("all");
  const [setting, setSetting] = useState<string | null>(null);
  const active = data.rows.filter((r) => !r.ended);
  const count = {
    all: active.length,
    late: active.filter((r) => r.late).length,
    stuck: active.filter((r) => r.stuckDays).length,
    person: active.filter((r) => r.needsPerson.length).length,
  };
  const rows = active.filter((r) => (show === "late" ? r.late : show === "stuck" ? r.stuckDays : show === "person" ? r.needsPerson.length : true));
  const ended = data.rows.filter((r) => r.ended);
  return (
    <div>
      {data.waiting.length > 0 && canManage && (
        <section className="card card-pad-sm sy-waiting">
          <h2 className="cw-h">Not on the System yet</h2>
          <p className="cw-sub">They were here before it started. Pick the stage each one is in. Nothing earlier will show as late.</p>
          <ul>
            {data.waiting.map((c) => (
              <li key={c.id}>
                <div>
                  <strong>{c.name}</strong>
                  <span className="pill">{c.stage === "active" ? "Client" : "Lead"}</span>
                  {setting !== c.id && (
                    <button type="button" className="btn" onClick={() => setSetting(c.id)}>
                      Set stage
                    </button>
                  )}
                </div>
                {setting === c.id && <SetStage clientId={c.id} isClient={c.stage === "active"} stages={stages} onDone={() => setSetting(null)} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="seg" role="group" aria-label="Show">
        {SHOW.map((s) => (
          <button key={s.id} type="button" className={show === s.id ? "on" : ""} aria-pressed={show === s.id} onClick={() => setShow(s.id)}>
            {s.label} ({count[s.id]})
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="cw-empty">{show === "all" ? "Nobody is on the System yet." : "Nobody. That's what you want to see."}</p>
      ) : (
        <ul className="sy-rows">
          {rows.map((r) => {
            const due = r.next ? dueNow(r.next.dueAt, now) : null;
            return (
              <li key={r.clientId}>
                <Link href={`/app/clients/${r.clientId}?tab=steps`} className="sy-row" data-late={r.late > 0 || undefined}>
                  <span className="sy-row-top">
                    <strong>{r.name}</strong>
                    {r.late > 0 && <span className="pill pill-danger">{r.late} late</span>}
                    {r.stuckDays && <span className="pill pill-warn">Stuck {r.stuckDays} days</span>}
                    {r.needsPerson.length > 0 && <span className="pill pill-warn">Needs a {r.needsPerson.join(" and ").toLowerCase()}</span>}
                    {!r.late && !r.stuckDays && !r.needsPerson.length && <span className="pill pill-ok">On time</span>}
                  </span>
                  <span className="sy-row-stage">
                    {r.live ? "Up and running" : `Stage ${r.stageId}: ${r.stageName}`}
                    {r.lead ? ` · ${r.lead}` : ""}
                  </span>
                  {r.next && (
                    <span className="sy-row-next">
                      Next: {r.next.text} <em>({r.next.who}{due?.label ? `, ${due.tone === "later" ? due.label : due.label.toLowerCase()}` : ""})</em>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {ended.length > 0 && (
        <details className="sy-past">
          <summary>Didn&rsquo;t go ahead or left ({ended.length})</summary>
          <ul className="sy-rows">
            {ended.map((r) => (
              <li key={r.clientId}>
                <Link href={`/app/clients/${r.clientId}?tab=steps`} className="sy-row">
                  <strong>{r.name}</strong>
                  <span className="sy-row-next">{r.endedReason}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
