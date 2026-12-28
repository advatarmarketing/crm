"use client";

import Link from "next/link";
import type { MeetingFacts } from "@/lib/happy/load";
import { compact, percent } from "@/lib/performance";
import { honestLines } from "@/lib/performance/honest";

/** What to have in front of you for each part of the monthly meeting, straight from the CRM. */
export function MeetingPart({ part, facts, clientId }: { part: string; facts: MeetingFacts; clientId: string }) {
  if (part === "mm-1")
    return (
      <div className="hp-show">
        {facts.best ? (
          <>
            <strong>{facts.best.title}</strong>
            <span>{facts.best.views.toLocaleString("en-GB")} views</span>
            {facts.best.url && (
              <a className="btn" href={facts.best.url} target="_blank" rel="noopener noreferrer">
                Show it
              </a>
            )}
          </>
        ) : (
          <span>No video numbers yet this month. Start with something good you&rsquo;ve seen yourself.</span>
        )}
      </div>
    );
  if (part === "mm-2")
    return (
      <div className="hp-show">
        {facts.delivered ? (
          <>
            <strong>
              {facts.delivered.posted} of {facts.delivered.promised} videos posted
            </strong>
            <span>{facts.delivered.posted >= facts.delivered.promised ? "All done." : `We're ${facts.delivered.promised - facts.delivered.posted} short. Say so first.`}</span>
          </>
        ) : (
          <span>What we promised isn&rsquo;t on this month&rsquo;s report. Check their package before you call.</span>
        )}
      </div>
    );
  if (part === "mm-3")
    return (
      <div className="hp-show">
        {facts.report ? (
          <>
            <strong>{facts.report.headline}</strong>
            <span>
              {facts.report.range}: {compact(facts.report.content.summary.totals.views)} views, {percent(facts.report.content.summary.totals.rate)} engagement
            </span>
            {honestLines(facts.report.content).lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
            {!facts.report.sent && <span className="hp-note">They haven&rsquo;t been sent this report yet.</span>}
            <Link className="btn" href={`/app/clients/${clientId}/reports/${facts.report.id}`} target="_blank">
              Open the report
            </Link>
          </>
        ) : (
          <>
            <span>There&rsquo;s no report for this month yet.</span>
            <Link className="btn" href={`/app/clients/${clientId}?tab=performance`} target="_blank">
              Draft it on Performance
            </Link>
          </>
        )}
      </div>
    );
  if (part === "mm-7")
    return (
      <div className="hp-show">
        <span>
          {facts.shoot
            ? `Next shoot: ${new Date(facts.shoot).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}`
            : "No shoot booked yet. Book it now, while you're both here."}
        </span>
        {!facts.shoot && (
          <Link className="btn" href="/app/schedule" target="_blank">
            Open the calendar
          </Link>
        )}
      </div>
    );
  return null;
}
