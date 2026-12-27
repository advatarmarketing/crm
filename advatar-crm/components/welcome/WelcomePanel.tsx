"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageBox } from "@/components/system/MessageBox";
import { CheckList } from "@/components/packs/CheckList";
import { LivePanel } from "./LivePanel";
import { shortDate } from "@/lib/system-format";
import type { Welcome } from "@/lib/welcome/load";

/** The top of a client's Steps while we're getting them going (0093): what's missing, the kick-off, the next shoot. */
export function WelcomePanel({ clientId, welcome, stage, role }: { clientId: string; welcome: Welcome; stage: number; role: string }) {
  const [chasing, setChasing] = useState(false);
  const { needs, kickoff, shoot, lists } = welcome;
  const lead = role !== "videographer";
  const started = stage >= 5;
  // Once it's all in and they're up and running, it steps out of the way.
  const showNeeds = started && lead && needs && (needs.missing.length > 0 ? stage <= 8 : stage <= 7);
  const showKick = lead && kickoff.ready && (stage === 5 || stage === 6) && !kickoff.finishedAt;
  return (
    <>
      <LivePanel moments={welcome.live} canAnswer={lead} />
      {(showNeeds || showKick || shoot || (lead && lists.length > 0)) && (
        <section className="card card-pad-sm wp" aria-label="Getting them going">
          {showNeeds && needs && (
            <div className="wp-row">
              <div>
                <strong>What we need from them</strong>
                <p>{!needs.started ? "Not started yet." : needs.missing.length ? `${needs.asked - needs.missing.length} of ${needs.asked} in. Missing: ${needs.missing.map((m) => m.toLowerCase()).join(", ")}.` : `All in${needs.finishedAt ? `, sent ${shortDate(needs.finishedAt)}` : ""}.`}</p>
              </div>
              <div className="sl-row">
                {needs.missing.length > 0 && welcome.chase && (
                  <button type="button" className="btn btn-primary" aria-expanded={chasing} onClick={() => setChasing(!chasing)}>
                    Draft the reminder
                  </button>
                )}
                <Link className="btn" href={`/app/clients/${clientId}/needs`}>
                  Fill it in with them
                </Link>
              </div>
              {chasing && welcome.chase && <MessageBox clientId={clientId} messageId={welcome.chase} stepId={null} onClose={() => setChasing(false)} />}
              {needs.told.length > 0 && (
                <details className="wp-told">
                  <summary>What they told us</summary>
                  <dl className="sl-answers">
                    {needs.told.map((t) => (
                      <div key={t.label}>
                        <dt>{t.label}</dt>
                        <dd>{t.text}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            </div>
          )}
          {showKick && (
            <div className="wp-row">
              <div>
                <strong>Kick-off call</strong>
                <p>30 minutes, one part at a time. What you agree goes into their content plan.</p>
              </div>
              <Link className="btn btn-primary" href={`/app/clients/${clientId}/call?kind=kickoff`}>
                {kickoff.openCall ? "Carry on with the call" : "Start the kick-off"}
              </Link>
            </div>
          )}
          {shoot && (
            <div className="wp-row">
              <div>
                <strong>Next shoot: {shoot.when}</strong>
                <p>{shoot.place?.trim() || "No address yet."}</p>
              </div>
              <Link className="btn" href={`/app/packs/shoot/${shoot.id}`}>
                Open shoot pack
              </Link>
            </div>
          )}
          {lead && lists.map((l) => <CheckList key={l.list} list={l.list} clientId={clientId} subjectId={clientId} title={l.title} items={l.items} done={l.done} folded />)}
        </section>
      )}
    </>
  );
}
