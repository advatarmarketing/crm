"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GROUPS, TIMES, WAYS, type Way } from "@/lib/alerts/kinds";
import { deviceOffAction, saveAlertSettingsAction, saveAlertTeamAction } from "@/lib/alerts/actions";
import type { ProfileRole } from "@/lib/supabase/types";

export interface MyDevice {
  id: string;
  user_id: string;
  label: string;
  fails: number;
  last_error: string | null;
  last_ok_at: string | null;
  seen_at: string;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
const hour = (t: string) => {
  const h = Number(t.slice(0, 2));
  return h === 0 ? "midnight" : h === 12 ? "midday" : h < 12 ? `${h}am` : `${h - 12}pm`;
};

export function AlertSettings({ role, start, devices }: { role: ProfileRole; start: { ways: Record<string, Way>; quiet: boolean; from: string; to: string }; devices: MyDevice[] }) {
  const router = useRouter();
  const [s, setS] = useState(start);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async (next: typeof s) => {
    setS(next);
    setNote(null);
    setError(null);
    const r = await saveAlertSettingsAction(next).catch(() => ({ error: "No connection. Check your internet and try again." }));
    if (r.error) {
      setS(s);
      setError(r.error);
    } else setNote("Saved.");
  };
  return (
    <>
      <h2 className="tr-h">What you want, and how</h2>
      <div className="al-rows">
        {GROUPS[role].map((g) => (
          <label key={g.key}>
            <span>
              {g.label}
              {g.hint && <small>{g.hint}</small>}
            </span>
            <select value={s.ways[g.key]} onChange={(e) => save({ ...s, ways: { ...s.ways, [g.key]: e.target.value as Way } })}>
              {WAYS.map((w) => (
                <option key={w.key} value={w.key}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="sl-hint">Everything still goes in the bell. {role === "client" ? "Never more than 2 a day on your phone." : ""}</p>
      <h2 className="tr-h">Quiet hours</h2>
      <div className="sl-row al-quiet">
        <label className="tr-check">
          <input type="checkbox" checked={s.quiet} onChange={(e) => save({ ...s, quiet: e.target.checked })} />
          <span>Nothing on my phone from</span>
        </label>
        <select aria-label="Quiet from" disabled={!s.quiet} value={s.from} onChange={(e) => save({ ...s, from: e.target.value })}>
          {TIMES.map((t) => (
            <option key={t} value={t}>
              {hour(t)}
            </option>
          ))}
        </select>
        <span>to</span>
        <select aria-label="Quiet until" disabled={!s.quiet} value={s.to} onChange={(e) => save({ ...s, to: e.target.value })}>
          {TIMES.map((t) => (
            <option key={t} value={t}>
              {hour(t)}
            </option>
          ))}
        </select>
      </div>
      <p className="sl-hint">What comes in overnight arrives in the morning, together.</p>
      <p role="status" className="tr-ok">{note}</p>
      {error && <p className="sy-error" role="alert">{error}</p>}
      {devices.length > 0 && (
        <>
          <h2 className="tr-h">Your devices</h2>
          <ul className="tr-runs">
            {devices.map((d) => (
              <li key={d.id}>
                <span>
                  {d.label}
                  <small className="al-small">{d.last_error ?? `Last one arrived: ${when(d.last_ok_at)}`}</small>
                </span>
                <button
                  type="button"
                  className="sy-linkbtn"
                  onClick={async () => {
                    const r = await deviceOffAction(d.id);
                    if (r.error) setError(r.error);
                    router.refresh();
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export interface Health {
  instant: boolean;
  timer: boolean;
  ticked_at: string | null;
  told_at: string | null;
  ready: boolean;
}

/** The CEO: who's on, whether it's working, and who hears about a new enquiry. */
export function TeamAlerts({ people, devices, health, team, now }: { people: { id: string; name: string; role: string }[]; devices: MyDevice[]; health: Health | null; team: { person: string | null; backup: string | null; urgent: boolean }; now: number }) {
  const router = useRouter();
  const [t, setT] = useState(team);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async (next: typeof t) => {
    setT(next);
    setNote(null);
    setError(null);
    const r = await saveAlertTeamAction(next).catch(() => ({ error: "No connection. Check your internet and try again." }));
    if (r.error) {
      setT(t);
      setError(r.error);
    } else {
      setNote("Saved.");
      router.refresh();
    }
  };
  const sales = people.filter((p) => ["ceo", "operations_manager", "staff"].includes(p.role));
  const ticking = Boolean(health?.timer && health.ticked_at && now - Date.parse(health.ticked_at) < 15 * 60000);
  const word: Record<string, string> = { ceo: "CEO", operations_manager: "Operations", staff: "Client lead", videographer: "Videographer", client: "Client" };
  return (
    <>
      <h2 className="tr-h">Is it working?</h2>
      <ul className="al-health">
        <li data-ok={health?.instant || undefined}>
          <b>Straight away:</b> {health?.instant ? "on. New things reach phones in seconds." : "off. In Supabase, open Database, then Extensions, find pg_net and switch it on."}
        </li>
        <li data-ok={ticking || undefined}>
          <b>Timed ones:</b>{" "}
          {ticking
            ? `on. Last checked ${when(health!.ticked_at)}.`
            : health?.timer
              ? "switched on, waiting for the first check. It runs every 5 minutes. If this doesn't change, run the 0092 SQL again."
              : "off. In Supabase, open Database, then Extensions, find pg_cron and switch it on. Then run the 0092 SQL again."}
        </li>
      </ul>
      <h2 className="tr-h">New website enquiries</h2>
      <div className="al-rows">
        <label>
          <span>
            Goes to<small>They get it at once, and a reminder after 10 minutes.</small>
          </span>
          <select value={t.person ?? ""} onChange={(e) => save({ ...t, person: e.target.value || null })}>
            <option value="">Me (the CEO)</option>
            {sales.filter((p) => p.role !== "ceo").map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>
            Backup<small>Told when nobody opens it after the reminder.</small>
          </span>
          <select value={t.backup ?? ""} onChange={(e) => save({ ...t, backup: e.target.value || null })}>
            <option value="">{t.person ? "Me (the CEO)" : "Nobody else"}</option>
            {sales.filter((p) => p.role !== "ceo" && p.id !== t.person).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        <label className="tr-check">
          <input type="checkbox" checked={t.urgent} onChange={(e) => save({ ...t, urgent: e.target.checked })} />
          <span>Urgent ones can come through the team&rsquo;s quiet hours</span>
        </label>
      </p>
      <p className="sl-hint">Urgent means a new enquiry, or a client left waiting. Never for clients&rsquo; own phones.</p>
      <p role="status" className="tr-ok">{note}</p>
      {error && <p className="sy-error" role="alert">{error}</p>}
      <h2 className="tr-h">Who&rsquo;s switched on</h2>
      <ul className="tr-runs">
        {people.map((p) => {
          const mine = devices.filter((d) => d.user_id === p.id);
          const last = mine.map((d) => d.last_ok_at).filter(Boolean).sort().pop() ?? null;
          const bad = mine.filter((d) => d.fails > 0);
          return (
            <li key={p.id}>
              <span>
                {p.name}
                <small className="al-small">
                  {word[p.role] ?? ""}
                  {bad.length > 0 && `. ${bad[0].label}: ${bad[0].last_error}`}
                </small>
              </span>
              <span>
                {mine.length === 0 ? "Not on" : `${mine.length} ${mine.length === 1 ? "device" : "devices"}`}
                {last && <small className="al-small">Last: {when(last)}</small>}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
