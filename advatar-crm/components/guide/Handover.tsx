"use client";

import Link from "next/link";
import { useState } from "react";
import type { HandoverCard } from "@/lib/guide/ai";
import { prettyDay } from "@/lib/videos";
import { useSave } from "./useSave";

const FIELDS: { key: string; label: string; hint: string }[] = [
  { key: "about", label: "Who they are and what they sell", hint: "Two lines is plenty" },
  { key: "reach", label: "How they like to be reached", hint: "WhatsApp in the mornings, never by phone…" },
  { key: "worked", label: "What's worked so far", hint: "Videos and ideas they loved" },
  { key: "words", label: "Words to use and avoid", hint: "And anything else about their style" },
  { key: "files", label: "Where things are kept", hint: "Footage, project files and logins. Say where, never the password itself" },
  { key: "progress", label: "Anything half done", hint: "What the next person should pick up" },
];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

/** Everything somebody covering a client needs (0094). What the CRM knows is filled in already. */
export function Handover({ card, back }: { card: HandoverCard; back: string }) {
  const { save, busy, error } = useSave();
  const [a, setA] = useState<Record<string, string>>(Object.fromEntries(FIELDS.map((f) => [f.key, card.answers[f.key] ?? ""])));
  const [saved, setSaved] = useState(false);
  const dirty = FIELDS.some((f) => (card.answers[f.key] ?? "") !== a[f.key].trim());
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const answers = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    if (await save((db) => db.from("handovers").upsert({ client_id: card.clientId, answers }, { onConflict: "client_id" }))) setSaved(true);
  }
  const facts: [string, React.ReactNode][] = [
    ["Contact", [card.contact.name, card.contact.phone, card.contact.email].filter(Boolean).join(" · ") || "Not on file"],
    ["Client lead", card.lead ?? "Nobody yet"],
    ["Content types", card.pillars.join(", ") || "None set"],
    ["Colours and fonts", [...card.brand.colours, ...card.brand.fonts].join(", ") || "Not on file"],
    ["How they talk", card.brand.tone ?? "Not on file"],
    ["Being made now", `${card.making} video${card.making === 1 ? "" : "s"}`],
  ];
  return (
    <div className="pk">
      <Link href={back} className="back-link">
        ← {card.name}
      </Link>
      <p className="sl-kicker">{card.name}</p>
      <h1 className="page-title page-title-accent">Handover card</h1>
      <p className="cw-sub">So somebody else could look after this client tomorrow. The top half fills itself in.</p>
      <dl className="pk-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {card.never.length > 0 && (
        <section className="card card-pad pk-never" aria-labelledby="ho-never">
          <h2 className="cw-h" id="ho-never">
            Never show, say or use
          </h2>
          {card.never.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </section>
      )}
      <section className="card card-pad" aria-labelledby="ho-next">
        <h2 className="cw-h" id="ho-next">
          The next dates
        </h2>
        {card.next.length + card.shoots.length ? (
          <ul className="vg-bullets">
            {card.shoots.map((s) => (
              <li key={s.id}>
                {day(s.day)}: {s.title}
              </li>
            ))}
            {card.next.map((v) => (
              <li key={v.id}>
                {prettyDay(v.day)}: <Link href={`/app/packs/video/${v.id}`}>{v.title}</Link> goes out
              </li>
            ))}
          </ul>
        ) : (
          <p className="pk-gap">Nothing in the diary.</p>
        )}
      </section>
      <form className="card card-pad vg-form" onSubmit={go} onChange={() => setSaved(false)}>
        <h2 className="cw-h">The rest, in your words</h2>
        {FIELDS.map((f) => (
          <label key={f.key}>
            <span>{f.label}</span>
            <textarea rows={2} value={a[f.key]} onChange={(e) => setA((x) => ({ ...x, [f.key]: e.target.value }))} placeholder={f.hint} maxLength={1500} />
          </label>
        ))}
        {error && (
          <p className="sy-error" role="alert">
            {error}
          </p>
        )}
        <span className="sl-row">
          <button className="btn btn-primary" disabled={busy || !dirty}>
            Save the card
          </button>
          {saved && !dirty && <span className="jy-ok" role="status">✓ Saved</span>}
        </span>
      </form>
    </div>
  );
}
