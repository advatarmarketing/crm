"use client";

import Link from "next/link";
import { useState } from "react";
import type { JourneyLevel, JourneyTick } from "@/lib/journey";
import { ClickPlayer } from "@/components/guide/ClickPlayer";
import { watchUrl } from "@/lib/guide/types";

/** Whether a level has the videographer guide on it (0094). Without it, a level looks as it always did. */
export const hasGuide = (l: JourneyLevel) => Boolean(l.goal || l.learn?.length || l.practise?.length || l.with_clients?.length || l.watch?.length);

/** The parts of a level that open and close. */
export function LevelGuide({ level, here, learned, onLearn, canTick, dead, proof, proofCount, onRemove }: { level: JourneyLevel; here: boolean; learned: string[]; onLearn: (id: string) => void; canTick: boolean; dead: string[]; proof: React.ReactNode; proofCount: string; /** The CEO and operations managers only. */ onRemove?: (w: { youtube_id: string; title: string }) => void }) {
  const watch = (level.watch ?? []).filter((w) => !dead.includes(w.youtube_id));
  const ticks = (list: { id: string; text: string }[], prefix: string) => (
    <ul className="jy-learn">
      {list.map((i) => {
        const id = `${prefix}:${i.id}`;
        return (
          <li key={i.id}>
            {here ? (
              <label className="sy-tick">
                <input type="checkbox" checked={learned.includes(id)} disabled={!canTick} onChange={() => onLearn(id)} />
                <span>{i.text}</span>
              </label>
            ) : (
              i.text
            )}
          </li>
        );
      })}
    </ul>
  );
  const count = (list: { id: string }[], prefix: string) => (here ? `${list.filter((i) => learned.includes(`${prefix}:${i.id}`)).length} of ${list.length}` : String(list.length));
  const part = (title: string, n: string, body: React.ReactNode) => (
    <details className="jy-part" open={here || undefined}>
      <summary>
        {title} <span className="pk-count">{n}</span>
      </summary>
      {body}
    </details>
  );
  return (
    <div className="jy-parts">
      {level.goal && (
        <p className="jy-goal">
          <strong>Goal:</strong> {level.goal}
        </p>
      )}
      {(level.load_text || level.backlog) && (
        <p className="jy-goal">
          {level.load_text && (
            <>
              <strong>Load:</strong> {level.load_text}.{" "}
            </>
          )}
          {level.backlog && (
            <>
              <strong>Stay ahead:</strong> {level.backlog}.
            </>
          )}
        </p>
      )}
      {level.learn?.length ? part("Learn", count(level.learn, "l"), ticks(level.learn, "l")) : null}
      {level.practise?.length ? part("Practise", count(level.practise, "p"), ticks(level.practise, "p")) : null}
      {level.with_clients?.length
        ? part(
            "With your clients",
            String(level.with_clients.length),
            <ul className="vg-bullets">
              {level.with_clients.map((i) => (
                <li key={i.id}>{i.text}</li>
              ))}
            </ul>
          )
        : null}
      {watch.length
        ? part(
            "Watch",
            String(watch.length),
            <div className="jy-watch">
              {watch.map((w) => (
                <div key={w.youtube_id}>
                  <ClickPlayer url={watchUrl(w.youtube_id)} title={w.title} channel={w.channel} />
                  {onRemove && (
                    <button type="button" className="btn vg-small jy-drop" onClick={() => onRemove(w)} aria-label={`Remove ${w.title}`}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
        : null}
      {onRemove && (
        <p className="cw-sub jy-choose">
          <Link href="/app/tools/guide/videos#journey">Choose the videos</Link>: only the ones you keep show here.
        </p>
      )}
      {level.steps.length ? part("Proof to move up", proofCount, proof) : null}
    </div>
  );
}

/** "Your next step": where you are, and the one thing to do next. */
/** On the Dashboard, `open` adds a button to the rest of it. */
export function NextStep({ level, learned, ticks, mine, name, open = false }: { level: JourneyLevel; learned: string[]; ticks: JourneyTick[]; mine: boolean; name: string; open?: boolean }) {
  const at = (id: string) => ticks.find((t) => t.level_id === level.id && t.step_id === id);
  const signed = level.steps.filter((s) => at(s.id)?.status === "confirmed").length;
  const learn = (level.learn ?? []).find((i) => !learned.includes(`l:${i.id}`));
  const practise = (level.practise ?? []).find((i) => !learned.includes(`p:${i.id}`));
  const prove = level.steps.find((s) => !at(s.id));
  const waiting = level.steps.length - signed;
  const next = level.steps.length > 0 && !waiting ? { kind: "Ready for review", text: mine ? "Every proof is signed off. The CEO decides when you move up." : "Every proof is signed off. Move them up below when you're happy." } : learn ? { kind: "Learn", text: learn.text } : practise ? { kind: "Practise", text: practise.text } : prove ? { kind: "Prove it", text: prove.text } : level.steps.length ? { kind: "Waiting for sign-off", text: `${waiting} proof${waiting === 1 ? "" : "s"} to be looked at.` } : { kind: "Keep going", text: level.goal ?? "You're where you need to be." };
  return (
    <section className="card jy-nextstep" aria-labelledby="jy-next">
      <h2 id="jy-next">{mine ? "Your next step" : `${name.split(" ")[0]}'s next step`}</h2>
      <p className="jy-next-kind">{next.kind}</p>
      <p className="jy-next-text">{next.text}</p>
      <p className="cw-sub">
        {level.title}
        {level.steps.length > 0 && ` · ${signed} of ${level.steps.length} proof${level.steps.length === 1 ? "" : "s"} signed off`} {!open && <>· <a href="#you-are-here">See the level</a></>}
        {mine && (
          <>
            {" · "}
            <Link href="/app/tools?stage=styles">Style guides</Link>
          </>
        )}
      </p>
      {open && (
        <Link className="btn btn-primary jy-next-open" href="/app/journey">
          Open Your Journey
        </Link>
      )}
    </section>
  );
}

/** A link or short note that shows a proof was done. */
export function Evidence({ value, canEdit, onSave }: { value: string | null | undefined; canEdit: boolean; onSave: (v: string | null) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value ?? "");
  if (!open)
    return value ? (
      <p className="jy-evidence">
        {value.split(/(https?:\/\/[^\s]+)/).map((bit, i) =>
          /^https?:\/\//.test(bit) ? (
            <a key={i} href={bit} target="_blank" rel="noopener noreferrer">
              {bit}
            </a>
          ) : (
            bit
          )
        )}
        {canEdit && (
          <button type="button" className="jy-video-remove" onClick={() => setOpen(true)}>
            Change
          </button>
        )}
      </p>
    ) : canEdit ? (
      <button type="button" className="jy-video-remove" onClick={() => setOpen(true)}>
        Add a link or note to show it
      </button>
    ) : null;
  return (
    <form
      className="jy-evidence-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSave(text.trim() || null)) setOpen(false);
      }}
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a link, or a short note" aria-label="Link or note" maxLength={1000} autoFocus />
      <button className="btn">Save</button>
    </form>
  );
}
