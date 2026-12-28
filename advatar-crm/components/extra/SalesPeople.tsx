"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import type { SalesRow } from "@/lib/extra/types";
import type { SalesService } from "@/lib/extra/load";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Who calls a client's leads, when, and who covers (0096). Only people who've passed the training. */
export function SalesPeople({ clientId, people, canCall, row, manages, lead }: { clientId: string; people: SalesService["people"]; canCall: SalesService["canCall"]; row: SalesRow | null; manages: boolean; lead: boolean }) {
  const { call, busy, error } = useSystem();
  const [h, setH] = useState({ from: (row?.hours_from ?? "09:00").slice(0, 5), to: (row?.hours_to ?? "18:00").slice(0, 5), days: row?.days ?? [1, 2, 3, 4, 5], number: row?.from_number ?? "" });
  const [saved, setSaved] = useState(Boolean(row?.hours_set));
  const main = people.find((p) => p.part === "main");
  const cover = people.find((p) => p.part === "cover");
  const also = people.filter((p) => p.part === "also");
  const pick = async (part: "main" | "cover", id: string) => {
    const had = part === "main" ? main : cover;
    if (id) return call("sales_people_set", { p_client: clientId, p_person: id, p_part: part });
    if (had) return call("sales_people_set", { p_client: clientId, p_person: had.id, p_part: null });
  };
  const change = (p: Partial<typeof h>) => (setSaved(false), setH({ ...h, ...p }));
  return (
    <div className="xs-form">
      {manages ? (
        <div className="sy-fields">
          {(["main", "cover"] as const).map((part) => (
            <label key={part}>
              <span>{part === "main" ? "Who calls" : "Who covers days off"}</span>
              <select value={(part === "main" ? main : cover)?.id ?? ""} disabled={busy} onChange={(e) => pick(part, e.target.value)}>
                <option value="">Nobody yet</option>
                {canCall
                  .filter((p) => p.id !== (part === "main" ? cover : main)?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
        </div>
      ) : (
        <p>
          {main ? `${main.name} calls.` : "Nobody calls yet."} {cover ? `${cover.name} covers days off.` : "Nobody covers days off yet."} The CEO or an operations manager picks.
        </p>
      )}
      {also.length > 0 && (
        <p className="sl-hint">
          Can also see the leads: {also.map((p) => p.name).join(", ")}.{" "}
          {manages &&
            also.map((p) => (
              <button key={p.id} type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("sales_people_set", { p_client: clientId, p_person: p.id, p_part: null })}>
                Take {p.name} off
              </button>
            ))}
        </p>
      )}
      {manages && <p className="sl-hint">Only people who&rsquo;ve passed the 14 days of sales training are on the list. They see this client&rsquo;s leads and nothing else about them.</p>}
      {lead && (
        <form
          className="xs-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaved(await call("sales_hours_save", { p_client: clientId, p_from: h.from, p_to: h.to, p_days: h.days, p_number: h.number }));
          }}
        >
          <div className="sl-row">
            <label className="xs-inline">
              From <input required type="time" value={h.from} onChange={(e) => change({ from: e.target.value })} />
            </label>
            <label className="xs-inline">
              to <input required type="time" value={h.to} onChange={(e) => change({ to: e.target.value })} />
            </label>
          </div>
          <div className="sl-row" role="group" aria-label="Days we call">
            {DAYS.map((d, i) => (
              <label key={d} className="sy-chip" data-on={h.days.includes(i + 1) || undefined}>
                <input type="checkbox" checked={h.days.includes(i + 1)} onChange={(e) => change({ days: e.target.checked ? [...h.days, i + 1].sort() : h.days.filter((x) => x !== i + 1) })} />
                {d}
              </label>
            ))}
          </div>
          <label>
            <span>The business number we call and message from</span>
            <input required type="tel" maxLength={40} value={h.number} onChange={(e) => change({ number: e.target.value })} />
          </label>
          <div className="sl-row">
            <button type="submit" className={saved ? "btn" : "btn btn-primary"} disabled={busy}>
              {saved ? "Saved ✓" : "Save the hours"}
            </button>
          </div>
        </form>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
