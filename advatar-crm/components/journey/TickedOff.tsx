"use client";

import type { JourneyLevel, JourneyTick } from "@/lib/journey";

export interface TickedLine {
  id: string;
  text: string;
  where: string;
  /** Proofs only. */
  status?: JourneyTick["status"];
}
export interface TickedGroup {
  title: string;
  lines: TickedLine[];
}

/** Every tick somebody has made, sorted by what it is rather than by level. */
export function tickedGroups(levels: JourneyLevel[], learned: Record<string, string[]>, ticks: JourneyTick[], training: { id: string; title: string }[]): TickedGroup[] {
  const pick = (prefix: string, of: (l: JourneyLevel) => { id: string; text: string }[]) =>
    levels.flatMap((l) => of(l).filter((i) => learned[l.id]?.includes(`${prefix}:${i.id}`)).map((i) => ({ id: `${l.id}:${prefix}:${i.id}`, text: i.text, where: l.title })));
  return [
    { title: "Learn", lines: pick("l", (l) => l.learn ?? []) },
    { title: "Practise", lines: pick("p", (l) => l.practise ?? []) },
    {
      title: "Proof to move up",
      lines: levels.flatMap((l) =>
        l.steps.flatMap((s) => {
          const t = ticks.find((x) => x.level_id === l.id && x.step_id === s.id);
          return t ? [{ id: `${l.id}:${s.id}`, text: s.text, where: l.title, status: t.status }] : [];
        })
      ),
    },
    { title: "Sales training", lines: training.map((t) => ({ id: t.id, text: t.title, where: "" })) },
  ].filter((g) => g.lines.length);
}

/** One plain list to double check, opened from the button beside the title. */
export function TickedOff({ groups, mine, name, onClose }: { groups: TickedGroup[]; mine: boolean; name: string; onClose: () => void }) {
  return (
    <section className="card jt" id="ticked" aria-labelledby="jt-h">
      <div className="jt-head">
        <h2 id="jt-h">{mine ? "Everything you've ticked off" : `Everything ${name} has ticked off`}</h2>
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>
      {groups.length === 0 && <p className="cw-empty">{mine ? "Nothing ticked yet. Everything you tick below shows here." : "Nothing ticked yet."}</p>}
      {groups.map((g) => (
        <div key={g.title}>
          <h3>
            {g.title} <span className="pk-count">{g.lines.length}</span>
          </h3>
          <ul>
            {g.lines.map((l) => (
              <li key={l.id}>
                <span className="jt-tick" aria-hidden>
                  ✓
                </span>
                <span>
                  {l.text}
                  {(l.where || l.status) && (
                    <small>
                      {l.where}
                      {l.status && <span data-status={l.status}> · {l.status === "confirmed" ? "Signed off" : "Waiting for sign-off"}</span>}
                    </small>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
