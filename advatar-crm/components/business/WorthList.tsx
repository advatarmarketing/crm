"use client";

import Link from "next/link";
import { useState } from "react";
import { hrs, pounds, type Worth } from "@/lib/business/types";
import { useBiz } from "./useBiz";

function Costs({ w, done }: { w: Worth; done: () => void }) {
  const { run, busy, error } = useBiz();
  const [v, setV] = useState({ people: w.people === null ? "" : String(w.people), tools: w.tools === null ? "" : String(w.tools), hours: w.coveredFrom === "you" ? String(w.covered) : "" });
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  return (
    <form
      className="xs-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run((db) => db.from("business_costs").upsert({ client_id: w.id, people: num(v.people), tools: num(v.tools), hours: num(v.hours), updated_at: new Date().toISOString() }))) done();
      }}
    >
      <label className="xs-inline">
        What we pay people for them, a month: £
        <input type="number" min="0" step="0.01" inputMode="decimal" value={v.people} onChange={(e) => setV({ ...v, people: e.target.value })} />
      </label>
      <label className="xs-inline">
        Ads tools and other tools, a month: £
        <input type="number" min="0" step="0.01" inputMode="decimal" value={v.tools} onChange={(e) => setV({ ...v, tools: e.target.value })} />
      </label>
      <label className="xs-inline">
        Hours a month their price covers:
        <input type="number" min="0" step="0.5" inputMode="decimal" value={v.hours} placeholder={w.coveredFrom === "proposal" ? hrs(w.covered!) : ""} onChange={(e) => setV({ ...v, hours: e.target.value })} />
      </label>
      {w.coveredFrom === "proposal" && <p className="sl-hint">Leave the hours empty to use the {hrs(w.covered!)} in their proposal.</p>}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      <div className="sl-row">
        <button className="btn btn-primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="sy-linkbtn" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Is each client worth it? What they pay, what they cost, and the real hours. Anything not known says so. */
export function WorthList({ rows }: { rows: Worth[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length) return <p className="access-note">No active clients yet.</p>;
  return (
    <div className="xs">
      <p className="cw-sub">A month at a time. Hours are the last 30 days, from what each person puts in when a shoot or video is done.</p>
      <ul className="bz-list">
        {rows.map((w) => (
          <li key={w.id} className="card card-pad-sm">
            <div className="bz-top">
              <strong>
                <Link href={`/app/clients/${w.id}`}>{w.name}</Link>
              </strong>
              {open !== w.id && (
                <button type="button" className="sy-linkbtn" onClick={() => setOpen(w.id)}>
                  {w.people === null || w.tools === null ? "Add what they cost" : "Change costs"}
                </button>
              )}
            </div>
            {w.flag && <p className="bz-flag">{w.flag}</p>}
            <dl className="xs-numbers">
              <div>
                <dt>They pay</dt>
                <dd>{w.pays === null ? "Not set" : pounds(w.pays)}</dd>
              </div>
              <div>
                <dt>They cost</dt>
                <dd>{w.people === null || w.tools === null ? "Not set" : pounds(w.people + w.tools)}</dd>
              </div>
              <div>
                <dt>Left over</dt>
                <dd>{w.left === null ? "–" : pounds(w.left)}</dd>
              </div>
              <div>
                <dt>Hours</dt>
                <dd>{w.hours ? hrs(w.hours) : "None put in"}</dd>
              </div>
              <div>
                <dt>Hours a video</dt>
                <dd>{w.perVideo === null ? "–" : hrs(w.perVideo)}</dd>
              </div>
            </dl>
            <p className="sl-hint">
              {[
                w.pays === null ? "Set what they pay under Money on their page." : null,
                w.covered !== null ? `Their price covers ${hrs(w.covered)} hours a month${w.coveredFrom === "proposal" ? ", from their proposal" : ""}.` : null,
                w.priced ? `Our price list allows ${hrs(w.priced[0])}${hrs(w.priced[0]) === hrs(w.priced[1]) ? "" : ` to ${hrs(w.priced[1])}`} hours a video.` : null,
                w.finished ? (w.known < w.finished ? `We have hours for ${w.known} of the ${w.finished} videos finished.` : `From ${w.finished} finished ${w.finished === 1 ? "video" : "videos"}.`) : "No videos finished in the last 30 days.",
                w.perHour !== null ? `${pounds(w.perHour)} left for each hour.` : null,
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
            {open === w.id && <Costs w={w} done={() => setOpen(null)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
