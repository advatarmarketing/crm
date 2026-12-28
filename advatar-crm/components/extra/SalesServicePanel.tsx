"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSystem } from "@/components/system/useSystem";
import { dayMonth } from "@/lib/extra/types";
import type { SalesService } from "@/lib/extra/load";
import { OfferForm } from "./OfferForm";
import { Owed } from "./Owed";
import { PractiseFor, Recordings } from "./Practise";
import { RightForIt } from "./RightForIt";
import { SalesPeople } from "./SalesPeople";
import { ScriptPanel } from "./ScriptPanel";
import { TermsForm } from "./TermsForm";
import { WeeklyUpdate } from "./WeeklyUpdate";

/** A client's Sales tab (0096): are they right for it, the set-up, the weekly update and what we're owed. */
export function SalesServicePanel({ clientId, client, s, role, now, today, loaded }: { clientId: string; client: string; s: SalesService; role: string; now: number; today: string; loaded: boolean }) {
  const { call, busy, error } = useSystem();
  const isCeo = role === "ceo";
  const manages = isCeo || role === "operations_manager";
  const yes = Boolean(s.row?.approved_at);
  const calling = Boolean(s.row?.started_at) && !s.row?.paused_at && s.on;
  const ok = (k: string) => s.ready.find((r) => r.key === k)?.ok ?? false;
  const left = s.ready.filter((r) => !r.ok);
  const part = (id: string, title: string, done: boolean, body: ReactNode, open = false) => (
    <details className="card card-pad-sm xs-card" id={`xs-${id}`} open={open}>
      <summary>
        <span className="xs-tick" data-done={done || undefined} aria-hidden="true">
          {done ? "✓" : ""}
        </span>
        <span>{title}</span>
        <span className="sr-only">{done ? ", done" : ", to do"}</span>
      </summary>
      {body}
    </details>
  );
  const firstLeft = !yes ? "right" : !s.on ? "" : left.find((r) => r.key !== "steps")?.key ?? "";
  return (
    <div className="xs">
      <div>
        <h2 className="cw-h">Closing their leads</h2>
        <p className="cw-sub">Our team calls the people who ask about them, and signs them up.</p>
      </div>

      {calling && (
        <section className="card card-pad-sm xs-card" aria-label="Calls">
          <div className="sl-row">
            <strong>We&rsquo;re calling for them</strong>
            <span className="sl-hint">since {dayMonth(s.row!.started_at!)}</span>
            {(isCeo || s.people.length > 0) && (
              <Link className="btn btn-primary" href={`/app/calls?client=${clientId}`}>
                Calls to make
              </Link>
            )}
            {manages && (
              <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("sales_start", { p_client: clientId, p_on: false })}>
                Pause the calls
              </button>
            )}
          </div>
          {s.scores.length > 0 && <p className="sl-hint">Their own call scores: {s.scores.map((x) => `${x.name} ${x.avg} out of 10 (${x.n})`).join(", ")}</p>}
        </section>
      )}

      {s.draft && (s.on || s.updates.length > 0) && (
        <section className="card card-pad-sm xs-card" aria-label="Weekly update">
          <h3 className="xs-h">This week&rsquo;s update for them</h3>
          <WeeklyUpdate clientId={clientId} draft={s.draft} updates={s.updates} canSend={!s.ended} now={now} />
        </section>
      )}

      {isCeo && s.terms && s.owed && (s.row?.started_at || s.owed.length > 0) && (
        <section className="card card-pad-sm xs-card" aria-label="What we're owed">
          <h3 className="xs-h">What we&rsquo;re owed</h3>
          <p className="cw-sub">Only you can see this.</p>
          <Owed clientId={clientId} rows={s.owed} terms={s.terms} />
        </section>
      )}

      {part("right", yes ? "Right for it: the CEO said yes" : "Is this client right for it?", yes, <RightForIt clientId={clientId} row={s.row} recent={s.recent} isCeo={isCeo} terms={s.terms} />, firstLeft === "right")}
      {isCeo && part("terms", "What they've agreed (only you see this)", Boolean(s.terms), <TermsForm key={JSON.stringify(s.terms)} clientId={clientId} terms={s.terms} fromProposal={s.fromProposal} today={today} />, !s.terms && Boolean(s.row?.asked_at))}

      {yes && !s.on && (
        <p className="access-note">
          {!loaded ? "The set-up steps aren't loaded yet. Run the extra services words in Supabase first." : <>They can have it. When they say yes to you, switch on <strong>Sales team</strong> on their Steps tab, under Change.</>}
        </p>
      )}

      {yes && s.on && (
        <>
          {!calling && (
            <section className="card card-pad-sm xs-card" aria-label="Before we start calling">
              <h3 className="xs-h">{s.row?.paused_at ? "The calls are paused" : left.length ? "Before we start calling" : "Everything's ready"}</h3>
              <ul className="xs-ready">
                {s.ready.map((r) => (
                  <li key={r.key} data-done={r.ok || undefined}>
                    <span aria-hidden="true">{r.ok ? "✓" : "○"}</span> {r.words}
                    <span className="sr-only">{r.ok ? ", done" : ", to do"}</span>
                    {!r.ok && r.key === "steps" && (
                      <>
                        {" "}
                        <Link href={`/app/clients/${clientId}?tab=steps`}>Open Steps</Link>
                      </>
                    )}
                    {!r.ok && r.key === "test" && <span className="sl-hint"> Fill in their own form with the name &ldquo;Test&rdquo;.</span>}
                  </li>
                ))}
              </ul>
              {manages ? (
                <button type="button" className="btn btn-primary" disabled={busy || left.length > 0} onClick={() => call("sales_start", { p_client: clientId, p_on: true })}>
                  {s.row?.paused_at ? "Start again" : "Start calling"}
                </button>
              ) : (
                <p className="sl-hint">The CEO or an operations manager presses start.</p>
              )}
            </section>
          )}
          {part("offer", "The offer sheet", ok("offer"), <OfferForm key={s.offer?.ok_at ?? s.offer?.sent_at ?? "new"} clientId={clientId} offer={s.offer} />, firstLeft === "offer")}
          {part("script", "What we say", ok("script"), <ScriptPanel clientId={clientId} script={s.script} canStart={s.startScript} offer={s.offer} client={client} />, firstLeft === "script")}
          {part("people", "Who calls, and when", ok("people") && ok("hours"), <SalesPeople key={s.people.map((p) => p.id + p.part).join()} clientId={clientId} people={s.people} canCall={s.canCall} row={s.row} manages={manages} lead />, firstLeft === "people" || firstLeft === "hours")}
          {part("practice", "Practice calls", ok("practice"), <PractiseFor clientId={clientId} runs={s.practice} practised={s.practised} ready={Boolean(s.offer?.name && s.offer.line && s.offer.price)} />, firstLeft === "practice")}
          {part("listen", "The client listens to 2 calls", ok("listen"), <Recordings clientId={clientId} list={s.recordings} lead />, firstLeft === "listen")}
        </>
      )}
      {error && <p className="cw-alert" role="alert">{error}</p>}
    </div>
  );
}
