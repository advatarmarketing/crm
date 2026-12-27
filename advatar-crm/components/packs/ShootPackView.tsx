"use client";

import Link from "next/link";
import { useState } from "react";
import type { PackVideo, ShootPack } from "@/lib/packs";
import { prettyDay } from "@/lib/videos";
import { CheckList } from "./CheckList";
import { People } from "./People";
import { usePack } from "./usePack";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;

/** Everything for one shoot on one page (0093), made to be ticked off on a phone. */
export function ShootPackView({ pack, back }: { pack: ShootPack; back: string }) {
  const { save, busy, error } = usePack();
  const [adding, setAdding] = useState<string[]>([]);
  const [text, setText] = useState({ contacts: pack.contacts ?? "", notes: pack.notes ?? "" });
  const dirty = text.contacts !== (pack.contacts ?? "") || text.notes !== (pack.notes ?? "");
  const filmed = pack.videos.filter((v) => v.filmed).length;
  const link = /^https?:\/\//i.test(pack.address ?? "") ? pack.address! : pack.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pack.address)}` : null;
  const phones = [...new Set([pack.contact.shootPhone, pack.contact.phone].filter((x): x is string => Boolean(x)))];
  const addVideos = (ids: string[]) => save((db) => db.from("video_packs").upsert(ids.map((video_id) => ({ video_id, client_id: pack.clientId, shoot_id: pack.id })), { onConflict: "video_id" }));

  return (
    <div className="pk">
      <Link href={back} className="back-link">
        ← {pack.clientName}
      </Link>
      <h1 className="page-title page-title-accent">Shoot pack</h1>
      <div className="card card-pad pk-top">
        <p className="pk-when">
          <strong>{new Date(pack.starts).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" })}</strong>
          {pack.allDay ? "All day" : `${time(pack.starts)}${pack.ends ? ` to ${time(pack.ends)}` : ""}`}
        </p>
        <p>
          {pack.address ? (
            <a href={link!} target="_blank" rel="noopener noreferrer">
              {pack.address}
            </a>
          ) : (
            <span className="pk-gap">No address yet. Ask {pack.lead ?? "the client lead"}.</span>
          )}
        </p>
        <p>
          <span className="pk-name">{pack.contact.name ?? "The client"}</span>
          {phones.length ? (
            phones.map((p) => (
              <a key={p} href={tel(p)} className="btn pk-call">
                Call {p}
              </a>
            ))
          ) : (
            <span className="pk-gap"> No phone number yet. Ask {pack.lead ?? "the client lead"}.</span>
          )}
        </p>
        {pack.bookingNotes && <p className="pk-notes">{pack.bookingNotes}</p>}
        {pack.contacts && <p className="pk-notes">{pack.contacts}</p>}
        {pack.notes && <p className="pk-notes">{pack.notes}</p>}
        <details className="wp-told">
          <summary>{pack.contacts || pack.notes ? "Change the notes" : "Add other contacts or notes"}</summary>
          <div className="wn-fields">
            <label className="wn-field">
              <span>Other contacts</span>
              <textarea rows={2} maxLength={1000} value={text.contacts} onChange={(e) => setText({ ...text, contacts: e.target.value })} />
            </label>
            <label className="wn-field">
              <span>Notes: parking, clothes, anything to bring</span>
              <textarea rows={3} maxLength={3000} value={text.notes} onChange={(e) => setText({ ...text, notes: e.target.value })} />
            </label>
            <button type="button" className="btn" disabled={busy || !dirty} onClick={() => save((db) => db.from("shoot_packs").upsert({ event_id: pack.id, client_id: pack.clientId, contacts: text.contacts.trim() || null, notes: text.notes.trim() || null }, { onConflict: "event_id" }))}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </details>
      </div>

      <section className="card card-pad pk-never" aria-labelledby="pk-never">
        <h2 className="cw-h" id="pk-never">
          Never show, say or use
        </h2>
        {pack.never.length ? pack.never.map((n) => <p key={n}>{n}</p>) : pack.neverKnown ? <p>They said there&rsquo;s nothing.</p> : <p className="pk-gap">We don&rsquo;t know yet. Ask {pack.lead ?? "the client lead"} before you film.</p>}
      </section>

      <section className="card card-pad" aria-labelledby="pk-shots">
        <h2 className="cw-h" id="pk-shots">
          What to film
        </h2>
        <p className="cw-sub">{pack.videos.length ? `${filmed} of ${pack.videos.length} filmed. Most important first, while everyone's fresh.` : "Pick the videos for this shoot, so the shot list is ready before the day."}</p>
        <ol className="pk-videos">
          {pack.videos.map((v) => (
            <Video key={v.id} v={v} pack={pack} />
          ))}
        </ol>
        {pack.spare.length > 0 && (
          <details className="wp-told" open={!pack.videos.length || undefined}>
            <summary>Add videos to this shoot</summary>
            <ul className="pk-pick">
              {pack.spare.map((s) => (
                <li key={s.id}>
                  <label className="sy-check">
                    <input type="checkbox" checked={adding.includes(s.id)} onChange={(e) => setAdding(e.target.checked ? [...adding, s.id] : adding.filter((x) => x !== s.id))} />
                    <span>
                      {s.label}
                      <small>
                        {s.publish ? ` · goes out ${prettyDay(s.publish)}` : ""}
                        {s.scripted ? "" : " · no script yet"}
                      </small>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="sl-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !adding.length}
                onClick={async () => {
                  if (await addVideos(adding)) setAdding([]);
                }}
              >
                Add {adding.length || ""} to the shoot
              </button>
              <button type="button" className="sy-linkbtn" onClick={() => setAdding(adding.length === pack.spare.length ? [] : pack.spare.map((s) => s.id))}>
                {adding.length === pack.spare.length ? "Pick none" : "Pick all"}
              </button>
            </div>
          </details>
        )}
        {!pack.videos.length && !pack.spare.length && <p className="pk-gap">No videos planned yet. Add them on the client&rsquo;s Videos tab first.</p>}
        {pack.variety.map((w) => (
          <p key={w.what} className="cw-alert">
            {w.what}. Film someone or somewhere else too.
          </p>
        ))}
      </section>

      <section className="card card-pad" aria-labelledby="pk-people">
        <h2 className="cw-h" id="pk-people">
          Who&rsquo;s on camera
        </h2>
        <p className="cw-sub">Tick each person once they&rsquo;ve said yes to being filmed.</p>
        <People clientId={pack.clientId} people={pack.people} />
      </section>

      {pack.kit.length > 0 && (
        <div className="card card-pad">
          <CheckList list="kit" clientId={pack.clientId} subjectId={pack.id} title="Kit, packed the night before" items={pack.kit} done={pack.ticked} />
        </div>
      )}
      {pack.rules.length > 0 && (
        <div className="card card-pad">
          <CheckList list="shoot" clientId={pack.clientId} subjectId={pack.id} title="On the day" items={pack.rules} done={pack.ticked} />
        </div>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Video({ v, pack }: { v: PackVideo; pack: ShootPack }) {
  const { save, busy, error } = usePack();
  const [shots, setShots] = useState(v.shots ?? "");
  const [place, setPlace] = useState(v.place ?? "");
  const [people, setPeople] = useState(v.people);
  // Ticks straight away, and goes back if it didn't save.
  const [film, setFilm] = useState<boolean | null>(null);
  const isFilmed = film ?? Boolean(v.filmed);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const put = (patch: Record<string, unknown>) => (db: any) => db.from("video_packs").upsert({ video_id: v.id, client_id: pack.clientId, ...patch }, { onConflict: "video_id" });
  const changed = shots !== (v.shots ?? "") || place !== (v.place ?? "") || people.join() !== v.people.join();

  async function filmed(on: boolean) {
    setFilm(on);
    const ok = await save(async (db) => {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
      const r = await put({ filmed_on: on ? (pack.day < today ? pack.day : today) : null })(db);
      // The Film to-do follows, for anyone who's allowed to tick it.
      if (!r.error) await db.from("tasks").update({ done: on }).eq("video_id", v.id).eq("step", "film");
      return r;
    });
    if (!ok) setFilm(null);
  }

  return (
    <li data-done={isFilmed || undefined}>
      <label className="sy-tick pk-video">
        <input type="checkbox" checked={isFilmed} disabled={busy} onChange={(e) => void filmed(e.target.checked)} aria-label={`Filmed: ${v.label}`} />
        <span>
          {v.label}
          {v.first && <span className="pill pill-danger">First</span>}
          <small>
            {[v.pillar, v.publish ? `goes out ${prettyDay(v.publish)}` : null, v.people.length ? v.people.join(", ") : null, v.place].filter(Boolean).join(" · ") || "No details yet"}
          </small>
        </span>
      </label>
      {v.shots && <p className="pk-shots">{v.shots}</p>}
      <details className="wp-told">
        <summary>{v.hook || v.body ? "Script and details" : "Details"}</summary>
        {v.hook || v.body || v.cta ? (
          <dl className="sl-answers">
            {[["Hook", v.hook], ["Body", v.body], ["Call to action", v.cta], ["Scenery", v.scenery]].map(([k, t]) =>
              t ? (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{t}</dd>
                </div>
              ) : null
            )}
          </dl>
        ) : (
          <p className="pk-gap">No script yet. Ask {pack.lead ?? "the client lead"}.</p>
        )}
        <div className="wn-fields">
          <label className="wn-field">
            <span>Shot list, one on each line</span>
            <textarea rows={4} maxLength={4000} value={shots} placeholder={"Close up of the hands\nWide shot of the room"} onChange={(e) => setShots(e.target.value)} />
          </label>
          <label className="wn-field">
            <span>Place</span>
            <input maxLength={160} value={place} placeholder="Kitchen, front of shop" onChange={(e) => setPlace(e.target.value)} />
          </label>
          <PickPeople names={pack.people.map((p) => p.name)} value={people} onChange={setPeople} />
          <div className="sl-row">
            <button type="button" className="btn" disabled={busy || !changed} onClick={() => save(put({ shots: shots.trim() || null, place: place.trim() || null, people }))}>
              {busy ? "Saving…" : "Save"}
            </button>
            <Link href={`/app/packs/video/${v.id}`} className="sy-open">
              Open editor pack →
            </Link>
            <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => save(put({ shoot_id: null }))}>
              Take off this shoot
            </button>
          </div>
        </div>
      </details>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** Tags: who is in this video. From the list of people, so names always match. */
export function PickPeople({ names, value, onChange }: { names: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const all = [...new Set([...names, ...value])];
  if (!all.length) return <p className="sl-hint">Add who&rsquo;s on camera and you can tag them here.</p>;
  return (
    <fieldset className="pk-tags">
      <legend>Who&rsquo;s in it</legend>
      {all.map((n) => (
        <label key={n} className="sy-chip" data-on={value.includes(n) || undefined}>
          <input type="checkbox" checked={value.includes(n)} onChange={(e) => onChange(e.target.checked ? [...value, n] : value.filter((x) => x !== n))} />
          {n}
        </label>
      ))}
    </fieldset>
  );
}
