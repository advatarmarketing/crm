"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { placeCallAction } from "@/app/app/prospects/sales-actions";

export interface UnplacedCall {
  id: string;
  title: string | null;
  url: string | null;
  at: string;
  people: string[];
  summary: string | null;
  maybe: string[];
}

/** Recordings the CRM couldn't be sure about (0090). It never guesses: the CEO says whose each one was. */
export function CallsToPlace({ calls, clients }: { calls: UnplacedCall[]; clients: { id: string; name: string }[] }) {
  return (
    <section className="cp" aria-label="Who were these calls with?">
      <h2>Who were these calls with?</h2>
      <ul>
        {calls.map((c) => (
          <Place key={c.id} c={c} clients={clients} />
        ))}
      </ul>
    </section>
  );
}

function Place({ c, clients }: { c: UnplacedCall; clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maybe = clients.filter((x) => c.maybe.includes(x.id));
  const go = async (to: Parameters<typeof placeCallAction>[1]) => {
    setBusy(true);
    setError(null);
    const r = await placeCallAction(c.id, to).catch(() => ({ error: "No connection. Check your internet and try again." }));
    setBusy(false);
    if (r.error) return setError(r.error);
    router.refresh();
  };
  return (
    <li>
      <p>
        <b>{c.title || "Recorded call"}</b>, {new Date(c.at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
        {c.url && (
          <>
            {" · "}
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              Watch it
            </a>
          </>
        )}
      </p>
      {c.people.length > 0 && <p className="sl-hint">With {c.people.join(", ")}</p>}
      {c.summary && <p className="cp-sum">{c.summary}</p>}
      <div className="sl-row">
        {maybe.map((m) => (
          <button key={m.id} type="button" className="btn" disabled={busy} onClick={() => go({ clientId: m.id })}>
            {m.name}
          </button>
        ))}
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Pick the client">
          <option value="">{maybe.length ? "Someone else" : "Pick the client"}</option>
          {clients.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
          <option value="new">A new lead</option>
        </select>
        {pick === "new" && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Business name" aria-label="Business name" maxLength={160} />}
        {pick && (
          <button type="button" className="btn btn-primary" disabled={busy || (pick === "new" && !name.trim())} onClick={() => go(pick === "new" ? { newLead: name } : { clientId: pick })}>
            Save
          </button>
        )}
        <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => go({ none: true })}>
          Not a client call
        </button>
      </div>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
