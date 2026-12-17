"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BOX_LABEL, BOX_STATES, boxState, prettyDay, todayKey, type BoxState } from "@/lib/videos";
import type { BoardVideo, ClientBoard } from "@/lib/portal-video-board";
import { ClientVideoDetail } from "./ClientVideoDetail";

/**
 * The client's videos as the team's coloured boxes, month by month,
 * read-only. Clicking a box opens that video right here (see
 * ClientVideoDetail), and "?video=<id>" in the address opens one
 * straight away, so a notification or the calendar can link to it.
 *
 * Everything comes from the server (lib/portal-video-board.ts), so
 * it's exactly what the client may see, in the portal and in
 * "Preview their CRM" alike.
 */

function fullDay(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** A month's videos in their numbered order (as lib/videos inOrder). */
function ordered(list: BoardVideo[]): BoardVideo[] {
  return [...list].sort(
    (a, b) =>
      (a.position ?? 99999) - (b.position ?? 99999) ||
      (a.publishOn ?? "9").localeCompare(b.publishOn ?? "9") ||
      a.dayOrder - b.dayOrder
  );
}

export function ClientVideoBoard({ board }: { board: ClientBoard }) {
  const top = useRef<HTMLDivElement>(null);
  const today = todayKey();
  const { cycles, cyclesOn, videos, cuts } = board;

  const [monthId, setMonthId] = useState<string | null>(null);
  const [filter, setFilter] = useState<BoxState | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  // "?video=<id>" opens that video, once, when the page loads.
  useEffect(() => {
    try {
      const want = new URLSearchParams(window.location.search).get("video");
      if (want && videos.some((v) => v.id === want)) {
        setOpenId(want);
        requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
      }
    } catch {
      /* no address to read */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function open(id: string | null) {
    setOpenId(id);
    try {
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("video", id);
      else url.searchParams.delete("video");
      url.hash = "";
      window.history.replaceState(window.history.state, "", url.toString());
    } catch {
      /* the address just doesn't change */
    }
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const stateOf = (v: BoardVideo): BoxState => {
    const cut = cuts[v.id];
    return boxState(
      { posted_at: v.postedAt, submission_id: cut ? cut.submissionId : null, hook: v.hook, body: v.body },
      cut ? { current_version: cut.version, client_decision: cut.decision } : null
    );
  };

  // The month in progress today, else the latest one.
  const month =
    cycles.find((c) => c.id === monthId) ?? cycles.find((c) => c.starts_on <= today && today <= c.ends_on) ?? cycles[cycles.length - 1] ?? null;

  const inMonth = useMemo(
    () => ordered(cyclesOn && month ? videos.filter((v) => v.cycleId === month.id) : !cyclesOn ? videos : []),
    [videos, month, cyclesOn]
  );
  const loose = useMemo(
    () => (cyclesOn ? ordered(videos.filter((v) => !v.cycleId || !cycles.some((c) => c.id === v.cycleId))) : []),
    [videos, cycles, cyclesOn]
  );

  const counts = useMemo(() => {
    const c: Record<BoxState, number> = { todo: 0, scripted: 0, revisions: 0, done: 0, posted: 0 };
    for (const v of inMonth) c[stateOf(v)]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inMonth, cuts]);

  if (!board.available) {
    return <p className="card card-pad-sm vm-hint">Your video schedule will appear here soon.</p>;
  }

  // Inside one video.
  const opened = openId ? videos.find((v) => v.id === openId) ?? null : null;
  if (opened) {
    const inCycle = cyclesOn && opened.cycleId && cycles.some((c) => c.id === opened.cycleId);
    const siblings = inCycle ? ordered(videos.filter((v) => v.cycleId === opened.cycleId)) : cyclesOn ? loose : inMonth;
    const index = siblings.findIndex((v) => v.id === opened.id);
    const cycle = inCycle ? cycles.find((c) => c.id === opened.cycleId) ?? null : null;
    return (
      <div ref={top} className="vm" style={{ scrollMarginTop: 90 }} data-testid="client-video-board">
        <ClientVideoDetail
          key={opened.id}
          video={opened}
          number={cycle || !cyclesOn ? index + 1 : null}
          monthLabel={cycle ? `Month ${cycle.number}` : null}
          backLabel={cycle ? `Month ${cycle.number}` : "All videos"}
          state={stateOf(opened)}
          cut={cuts[opened.id] ?? null}
          thumb={board.thumbs[opened.id] ?? null}
          mode={board.mode}
          today={today}
          onClose={() => {
            if (cycle) setMonthId(cycle.id);
            open(null);
          }}
          onPrev={index > 0 ? () => open(siblings[index - 1].id) : null}
          onNext={index >= 0 && index < siblings.length - 1 ? () => open(siblings[index + 1].id) : null}
        />
      </div>
    );
  }

  const shown = filter ? inMonth.filter((v) => stateOf(v) === filter) : inMonth;
  const numberOf = new Map(inMonth.map((v, i) => [v.id, i + 1]));
  const total = inMonth.length;

  const box = (v: BoardVideo, n: number | null, i: number) => {
    const state = stateOf(v);
    const what = v.title?.trim() || v.description?.trim() || v.hook?.trim() || "";
    const name = n ? `Video ${n}` : "Video";
    return (
      <li key={v.id} className={`vbox vbox--${state}`} style={{ animationDelay: `${Math.min(i, 14) * 22}ms` }} data-video-id={v.id} data-state={state}>
        <button type="button" className="vbox-main" onClick={() => open(v.id)} aria-label={`${name}: ${what || "nothing written yet"}. ${BOX_LABEL[state]}. Open it.`}>
          <span className="vbox-num">{name}</span>
          <span className={what ? "vbox-what" : "vbox-what is-empty"}>{what || "—"}</span>
          <span className={v.pillar ? "vbox-pillar" : "vbox-pillar is-empty"}>{v.pillar?.trim() || "No pillar yet"}</span>
          <span className="vbox-foot" title={BOX_LABEL[state]}>
            <span className="vbox-dot" aria-hidden />
            {v.publishOn && state !== "posted" && <span className="vbox-date">{prettyDay(v.publishOn, false)}</span>}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div ref={top} className="vm fade-in" style={{ scrollMarginTop: 90 }} data-testid="client-video-board">
      {cyclesOn && cycles.length > 0 && (
        <div className="vm-months" role="tablist" aria-label="Months">
          {cycles.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={month?.id === c.id}
              className="vm-month-tab"
              onClick={() => {
                setMonthId(c.id);
                setFilter(null);
              }}
            >
              Month {c.number}
            </button>
          ))}
        </div>
      )}

      {cyclesOn && cycles.length === 0 ? (
        loose.length === 0 && <p className="card card-pad-sm vm-hint">Your first month of videos is being planned. It’ll appear here soon.</p>
      ) : (
        <>
          <header className="vm-head">
            <div>
              <h2 className="vm-title">{month ? `Month ${month.number}` : "All videos"}</h2>
              {month && (
                <p className="vm-dates">
                  <span>{fullDay(month.starts_on)}</span>
                  <span aria-hidden className="vm-arrow">
                    →
                  </span>
                  <span className="sr-only">to</span>
                  <span>{fullDay(month.ends_on)}</span>
                  <span className="vm-dates-note">expected</span>
                </p>
              )}
            </div>
            <div className="vm-progress" aria-label={`${counts.posted} of ${total} posted`}>
              <p>
                <strong>{counts.posted}</strong> of {total} posted
              </p>
              <div className="vm-bar" aria-hidden>
                {(["posted", "done", "revisions", "scripted", "todo"] as BoxState[]).map(
                  (s) => counts[s] > 0 && <span key={s} className={`vm-bar-seg vbox--${s}`} style={{ flexGrow: counts[s] }} />
                )}
              </div>
            </div>
          </header>

          {total > 0 && (
            <div className="vm-legend" role="group" aria-label="Show only">
              {BOX_STATES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`vm-chip vbox--${s}`}
                  aria-pressed={filter === s}
                  onClick={() => setFilter(filter === s ? null : s)}
                  disabled={counts[s] === 0 && filter !== s}
                >
                  <span className="vbox-dot" aria-hidden />
                  {BOX_LABEL[s]} <b>{counts[s]}</b>
                </button>
              ))}
              {filter && (
                <button type="button" className="vm-link" onClick={() => setFilter(null)}>
                  Show all
                </button>
              )}
            </div>
          )}

          <ul className="vm-grid">{shown.map((v, i) => box(v, numberOf.get(v.id) ?? null, i))}</ul>
          {filter && shown.length === 0 && <p className="vm-hint">No videos are “{BOX_LABEL[filter].toLowerCase()}” in this month.</p>}
          {month && total === 0 && <p className="vm-hint">The videos for this month are being planned.</p>}
        </>
      )}

      {loose.length > 0 && (
        <section style={{ marginTop: 34 }}>
          <h3 className="vm-sub">More videos ({loose.length})</h3>
          <ul className="vm-grid">{loose.map((v, i) => box(v, null, i))}</ul>
        </section>
      )}
    </div>
  );
}
