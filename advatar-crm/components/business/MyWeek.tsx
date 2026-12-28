"use client";

import Link from "next/link";
import { useState } from "react";
import { hrs, mondayOf, plural, WEEK } from "@/lib/business/types";
import { dayWords } from "@/lib/happy/types";
import { Tick } from "./Tick";
import { useBiz } from "./useBiz";

type Time = { id: string; day: string; hours: number; what: string; only_me: boolean };

/** What should be in the CEO's week, and how much of it someone else could do. */
export function MyWeek({ me, week, today, ticks, closed, open, time }: { me: string; week: string; today: string; ticks: string[]; closed: number; open: number; time: Time[] }) {
  const { run, busy, error } = useBiz();
  const [v, setV] = useState({ day: today, hours: "", what: "", only: "" });
  const mine = time.filter((t) => t.day >= week);
  const sum = (rows: Time[]) => rows.reduce((s, t) => s + t.hours, 0);
  const total = sum(mine);
  const other = sum(mine.filter((t) => !t.only_me));
  // The same job, done by the CEO again and again, over 4 weeks.
  const again = new Map<string, { what: string; hours: number; n: number }>();
  for (const t of time.filter((x) => !x.only_me)) {
    const k = t.what.trim().toLowerCase();
    const was = again.get(k) ?? { what: t.what.trim(), hours: 0, n: 0 };
    again.set(k, { ...was, hours: was.hours + t.hours, n: was.n + 1 });
  }
  const top = [...again.values()].sort((a, b) => b.hours - a.hours)[0];
  const weeks = [...new Set(time.map((t) => mondayOf(t.day)))].filter((w) => w < week).sort().reverse();
  return (
    <div className="xs">
      <section className="card card-pad-sm xs-card" aria-label="This week">
        <h2 className="xs-h">This week</h2>
        {error && (
          <p className="cw-alert" role="alert">
            {error}
          </p>
        )}
        <ul className="bz-things">
          {WEEK.map((w) => (
            <li key={w.key}>
              <Tick
                on={ticks.includes(w.key)}
                save={(on) => run((db) => (on ? db.from("week_ticks").upsert({ profile_id: me, week, item: w.key }, { ignoreDuplicates: true }) : db.from("week_ticks").delete().eq("profile_id", me).eq("week", week).eq("item", w.key)))}
              >
                {w.text}
              </Tick>
            </li>
          ))}
          <li>
            <span className="xs-tick" data-done={!open || undefined} aria-hidden>
              {open ? "" : "✓"}
            </span>
            <span>{open ? <Link href="/app/business?tab=decide">{plural(open, "decision")} waiting for you</Link> : "No decisions waiting"}</span>
          </li>
          <li>
            <span className="xs-tick" data-done={closed > 0 || undefined} aria-hidden>
              {closed ? "✓" : ""}
            </span>
            <span>{closed ? `${plural(closed, "closing call")} done` : "No closing calls yet"}</span>
          </li>
        </ul>
        <p className="sl-hint">Everything else is marketing and building the team.</p>
      </section>
      <section className="card card-pad-sm xs-card" aria-label="Where my hours went">
        <h2 className="xs-h">Where my hours went</h2>
        {total > 0 ? (
          <p className="xs-total">
            <strong>
              {hrs(other)} of {hrs(total)}
            </strong>
            hours this week were things someone else could do
          </p>
        ) : (
          <p className="cw-sub">Put in what you did and whether it had to be you.</p>
        )}
        {top && top.n > 1 && (
          <p className="xs-why">
            &ldquo;{top.what}&rdquo; has taken {hrs(top.hours)} hours over 4 weeks. Hand that over first.
          </p>
        )}
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run((db) => db.from("ceo_time").insert({ day: v.day, hours: Number(v.hours), what: v.what.trim(), only_me: v.only === "me" }))) setV({ ...v, hours: "", what: "", only: "" });
          }}
        >
          <div className="bz-pair">
            <input required maxLength={200} value={v.what} aria-label="What did you do?" placeholder="What did you do?" onChange={(e) => setV({ ...v, what: e.target.value })} />
            <input required type="number" min="0.25" max="24" step="0.25" inputMode="decimal" value={v.hours} aria-label="Hours" placeholder="Hours" onChange={(e) => setV({ ...v, hours: e.target.value })} />
          </div>
          <div className="bz-pair">
            <select required value={v.only} aria-label="Did it have to be you?" onChange={(e) => setV({ ...v, only: e.target.value })}>
              <option value="">Did it have to be you?</option>
              <option value="me">Only I can do it</option>
              <option value="other">Someone else could</option>
            </select>
            <input required type="date" max={today} value={v.day} aria-label="Day" onChange={(e) => setV({ ...v, day: e.target.value })} />
          </div>
          <button className="btn btn-primary" disabled={busy}>
            Add it
          </button>
        </form>
        {mine.length > 0 && (
          <ul className="xs-owed">
            {mine.map((t) => (
              <li key={t.id}>
                <div>
                  <strong>{t.what}</strong>
                  <span className="sl-hint">
                    {dayWords(t.day)}, {plural(t.hours, "hour")}, {t.only_me ? "only you" : "someone else could"}
                  </span>
                </div>
                <button type="button" className="sy-linkbtn" disabled={busy} aria-label={`Remove ${t.what}`} onClick={() => run((db) => db.from("ceo_time").delete().eq("id", t.id))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {weeks.length > 0 && (
          <p className="sl-hint">
            Before:{" "}
            {weeks
              .map((w) => {
                const rows = time.filter((t) => mondayOf(t.day) === w);
                return `week of ${dayWords(w)}, ${hrs(sum(rows.filter((t) => !t.only_me)))} of ${hrs(sum(rows))}`;
              })
              .join("; ")}
            .
          </p>
        )}
      </section>
    </div>
  );
}
