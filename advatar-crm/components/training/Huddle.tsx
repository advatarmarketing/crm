import Link from "next/link";
import type { HuddleData } from "@/lib/training/load";
import { spoken, worryOf } from "@/lib/training/types";
import type { ScriptRow } from "@/lib/sales/types";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

/** 15 minutes, every working day. The page is the agenda. */
export function Huddle({ d, script }: { d: HuddleData; script: ScriptRow[] }) {
  const part = script.find((s) => s.id === d.part?.id);
  const ask = part?.say ? [] : script.filter((s) => s.part_id === part?.id);
  const worry = d.worry ? worryOf(d.worry) : null;
  const since = new Date(`${d.since}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return (
    <div className="tr">
      <section className="card tr-next">
        <p className="sl-kicker">10 minutes: everyone says it</p>
        <h2>{part?.title ?? "No script yet"}</h2>
        {part && (
          <div className="sl-say">
            {part.say ? spoken(part.say) : ask.map((q) => <p key={q.id} className="tr-line">{spoken(q.title)}</p>)}
          </div>
        )}
        {d.people.length > 0 && (
          <p>
            <b>Who practises:</b> {d.people.join(", then ")}
          </p>
        )}
        {worry && (
          <p>
            <b>Then this worry:</b> &ldquo;{worry.words}&rdquo;
          </p>
        )}
        <p className="sl-hint">One tip each. Then calls.</p>
      </section>
      <h2 className="tr-h">{since}, all of us</h2>
      <dl className="tr-stats">
        {d.numbers.map((n) => (
          <div key={n.label}>
            <dt>{n.label}</dt>
            <dd>{n.n}</dd>
          </div>
        ))}
      </dl>
      <h2 className="tr-h">Today&rsquo;s calls</h2>
      {d.today.length === 0 ? (
        <p className="sl-hint">None booked with your leads today.</p>
      ) : (
        <ul className="tr-runs">
          {d.today.map((e) => (
            <li key={e.id}>
              <span>
                <b>{time(e.at)}</b> {e.client}
              </span>
              <Link href={`/app/clients/${e.clientId}/call?kind=${e.kind}`}>Open call mode</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
