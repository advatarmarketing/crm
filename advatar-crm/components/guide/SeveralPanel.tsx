"use client";

import Link from "next/link";
import { useState } from "react";
import { HEALTH_LABEL } from "@/lib/deadlines";
import type { PersonLoad, ReadyState, Several } from "@/lib/guide/load";
import { points } from "@/lib/guide/types";
import { useSave } from "./useSave";

const MARK: Record<ReadyState, { sign: string; word: string }> = {
  yes: { sign: "✓", word: "Yes" },
  no: { sign: "✕", word: "Not yet" },
  collecting: { sign: "…", word: "Still collecting" },
  skip: { sign: "–", word: "Doesn't apply" },
};

export function LoadMeter({ load, whose = "You're", links = true }: { load: PersonLoad; whose?: string; links?: boolean }) {
  const over = load.max !== null && load.total > load.max + 1e-9;
  const unset = load.rows.filter((r) => r.points === null);
  return (
    <div className="vg-load" data-over={over || undefined}>
      <p className="vg-load-top">
        <strong>
          {points(load.total)}
          {load.max !== null ? ` of ${points(load.max)}` : ""} load points
        </strong>
        <span>
          {over
            ? `${whose} over the most for ${load.level}. Talk about moving something.`
            : load.max !== null
              ? `${load.level}: up to ${points(load.max)}`
              : load.level
                ? `${load.level}: no limit`
                : "No level set yet"}
        </span>
      </p>
      {load.max !== null && load.max > 0 && (
        <div className="vg-bar" aria-hidden>
          <span style={{ width: `${Math.min(100, (load.total / load.max) * 100)}%` }} />
        </div>
      )}
      <ul className="vg-load-rows">
        {load.rows.map((r) => (
          <li key={r.clientId}>
            {r.name} <span>{r.points === null ? "no package set" : points(r.points)}</span>
          </li>
        ))}
      </ul>
      {unset.length > 0 && (
        <p className="pk-gap">
          {unset.map((r) => r.name).join(", ")} {unset.length === 1 ? "has" : "have"} no package set, so {unset.length === 1 ? "it isn't" : "they aren't"} counted. The CEO sets it on the client&rsquo;s Package tab.
        </p>
      )}
      {links && (
        <p className="cw-sub">
          1 point is about 8 videos a month. <Link href="/app/tools/several#load">How it works</Link>
        </p>
      )}
    </div>
  );
}

/** Built around the weeks-ahead meter (0094): the Monday check, how much you're carrying, and "ready for another client". */
export function SeveralPanel({ data, meId, base, showLoad, full = false }: { data: Several; meId: string; base: string; showLoad: boolean; full?: boolean }) {
  const { save, error } = useSave();
  const [done, setDone] = useState<Set<string>>(new Set([...data.clients.filter((c) => c.done).map((c) => `mon:${c.id}`), ...(data.hours ? ["hours"] : [])]));
  const checked = data.clients.filter((c) => done.has(`mon:${c.id}`)).length;
  const missing = data.ready.filter((r) => r.state === "no" || r.state === "collecting").length;

  async function tick(item: string) {
    const on = !done.has(item);
    const flip = (yes: boolean) =>
      setDone((d) => {
        const next = new Set(d);
        if (yes) next.add(item);
        else next.delete(item);
        return next;
      });
    flip(on);
    const ok = await save(
      (db) => (on ? db.from("week_ticks").upsert({ profile_id: meId, week: data.week, item }, { onConflict: "profile_id,week,item", ignoreDuplicates: true }) : db.from("week_ticks").delete().eq("profile_id", meId).eq("week", data.week).eq("item", item)),
      item === "hours"
    );
    if (!ok) flip(!on);
  }

  return (
    <div className="vg-several">
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      <details className="card card-pad-sm" id="check" open={full || checked < data.clients.length || undefined}>
        <summary>
          The Monday check
          <span className="pk-count" data-done={checked === data.clients.length || undefined}>
            {checked === data.clients.length ? "✓ Done this week" : `${checked} of ${data.clients.length} clients`}
          </span>
        </summary>
        <p className="cw-sub">The ones that need you most come first. Tick each one once you&rsquo;ve looked at it.</p>
        <ul className="vg-monday">
          {data.clients.map((c) => (
            <li key={c.id} data-health={c.health ?? undefined}>
              <label className="sy-tick">
                <input type="checkbox" checked={done.has(`mon:${c.id}`)} onChange={() => void tick(`mon:${c.id}`)} aria-label={`${c.name}: checked`} />
                <strong>{c.name}</strong>
              </label>
              <dl>
                <div>
                  <dt>Videos</dt>
                  <dd>{c.stages}</dd>
                </div>
                <div>
                  <dt>Weeks ahead</dt>
                  <dd>{c.health ? `${c.weeks} (${HEALTH_LABEL[c.health].toLowerCase()})` : "Nothing planned"}</dd>
                </div>
                <div>
                  <dt>Last heard from us</dt>
                  <dd>{c.heard ?? "Nothing found"}</dd>
                </div>
                <div>
                  <dt>Stuck</dt>
                  <dd>{c.stuck ?? "Nothing"}</dd>
                </div>
                <div>
                  <dt>Next</dt>
                  <dd>{c.next ?? "All planned videos are done"}</dd>
                </div>
              </dl>
              <p className="vg-row-links">
                <Link href={`${base}/${c.id}`}>Open {c.name}</Link>
                <Link href={`/app/packs/handover/${c.id}`}>Handover card</Link>
              </p>
            </li>
          ))}
        </ul>
      </details>

      {showLoad && (
        <div className="vg-pair">
          <section className="card card-pad-sm" aria-labelledby="vg-load-h">
            <h3 className="cw-h" id="vg-load-h">
              How much you&rsquo;re carrying
            </h3>
            <LoadMeter load={data.load} />
          </section>
          <details className="card card-pad-sm" id="ready" open={full || undefined}>
            <summary>
              Ready for another client
              <span className="pk-count" data-done={!missing || undefined}>
                {missing ? `${missing} to go` : "✓ You're ready. Tell your lead"}
              </span>
            </summary>
            <ul className="vg-ready">
              {data.ready.map((r) => {
                const state = r.id === "hours" ? (done.has("hours") ? "yes" : "no") : r.state;
                return (
                  <li key={r.id} data-state={state}>
                    <span className="vg-mark" title={MARK[state].word}>
                      <span aria-hidden>{MARK[state].sign}</span>
                      <span className="sr-only">{MARK[state].word}</span>
                    </span>
                    <div>
                      <strong>{r.text}</strong>
                      {r.id === "hours" ? (
                        <label className="sy-tick">
                          <input type="checkbox" checked={done.has("hours")} onChange={() => void tick("hours")} />
                          <span>I did this week</span>
                        </label>
                      ) : (
                        <p>{r.detail}</p>
                      )}
                      {state !== "yes" && state !== "skip" && (
                        <p className="vg-row-links">
                          {r.fix.map((f) => (
                            <Link key={f.href} href={f.href}>
                              {f.label}
                            </Link>
                          ))}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </details>
        </div>
      )}
      {!full && (
        <p className="cw-sub">
          <Link href="/app/tools/several">Your week, what comes first, and the rest of the guide</Link>
        </p>
      )}
    </div>
  );
}
