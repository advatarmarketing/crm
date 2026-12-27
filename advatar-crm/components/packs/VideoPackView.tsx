"use client";

import Link from "next/link";
import { useState } from "react";
import type { VideoPack } from "@/lib/packs";
import { prettyDay } from "@/lib/videos";
import { shortDate } from "@/lib/system-format";
import { CheckList } from "./CheckList";
import { People } from "./People";
import { PickPeople } from "./ShootPackView";
import { usePack } from "./usePack";

/** Everything an editor needs for one video (0093). Someone new should be able to start from this page alone. */
export function VideoPackView({ pack, extra }: { pack: VideoPack; extra?: React.ReactNode }) {
  const v = pack.video;
  const { save, busy, error } = usePack();
  const [f, setF] = useState({ footage: pack.footage ?? "", music: pack.music ?? "", note: pack.musicNote ?? "", place: v.place ?? "", filmed: v.filmed ?? "", shoot: pack.shootId ?? "", people: v.people });
  const put = () =>
    save((db) =>
      db.from("video_packs").upsert(
        { video_id: v.id, client_id: pack.clientId, footage_url: f.footage.trim() || null, music: f.music || null, music_note: f.note.trim() || null, place: f.place.trim() || null, filmed_on: f.filmed || null, shoot_id: f.shoot || null, people: f.people },
        { onConflict: "video_id" }
      )
    );
  const script = [["Hook", v.hook], ["Body", v.body], ["Call to action", v.cta], ["What it is", v.description], ["Scenery", v.scenery], ["Shot list", v.shots], ["Caption", pack.caption]].filter((x) => x[1]) as [string, string][];
  return (
    <div className="pk">
      <Link href={pack.videoHref} className="back-link">
        ← Back to the video
      </Link>
      <p className="sl-kicker">Editor pack · {pack.clientName}</p>
      <h1 className="page-title">
        {v.label} {v.first && <span className="pill pill-danger">Do this one first</span>}
      </h1>
      <dl className="pk-facts">
        <div>
          <dt>Send it by</dt>
          <dd>{pack.posted ? "Posted" : pack.send ? prettyDay(pack.send) : "No date yet"}</dd>
        </div>
        <div>
          <dt>Goes out</dt>
          <dd>{v.publish ? prettyDay(v.publish) : "No date yet"}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>
            {pack.shape}
            {pack.size && `, ${pack.size}`}
          </dd>
        </div>
        <div>
          <dt>Music</dt>
          <dd>
            {pack.music === "yes" ? "Yes" : pack.music === "no" ? "No music" : "Not said yet"}
            {pack.musicNote && `: ${pack.musicNote}`}
          </dd>
        </div>
        {pack.platforms.length > 0 && (
          <div>
            <dt>For</dt>
            <dd>{pack.platforms.join(", ")}</dd>
          </div>
        )}
      </dl>

      {pack.missing.length > 0 && !pack.posted ? (
        <section className="card card-pad pk-missing" aria-labelledby="pk-missing">
          <h2 className="cw-h" id="pk-missing">
            Get these first
          </h2>
          <ul>
            {pack.missing.map((m) => (
              <li key={m.what}>
                {m.what}. <span>Ask {m.ask}.</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        !pack.posted && <p className="pk-looked">✓ Everything&rsquo;s here. You can start.</p>
      )}

      {pack.footage && (
        <a className="btn btn-primary sl-big" href={pack.footage} target="_blank" rel="noopener noreferrer">
          Open the footage ↗
        </a>
      )}

      <section className="card card-pad pk-never" aria-labelledby="pk-never">
        <h2 className="cw-h" id="pk-never">
          Never show, say or use
        </h2>
        {pack.never.length ? pack.never.map((n) => <p key={n}>{n}</p>) : pack.neverKnown ? <p>They said there&rsquo;s nothing.</p> : <p className="pk-gap">We don&rsquo;t know yet. Ask {pack.lead ?? "the client lead"}.</p>}
      </section>

      <section className="card card-pad" aria-labelledby="pk-script">
        <h2 className="cw-h" id="pk-script">
          The script
        </h2>
        {script.length ? (
          <dl className="sl-answers">
            {script.map(([k, t]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{t}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="pk-gap">No script yet.</p>
        )}
      </section>

      <section className="card card-pad" aria-labelledby="pk-style">
        <h2 className="cw-h" id="pk-style">
          Style{v.pillar ? `: ${v.pillar}` : ""}
        </h2>
        {v.pillar ? (
          <div className="sl-row">
            {pack.guides.map((g) => (
              <Link key={g.label} href={g.href} className={g.ready ? "btn" : "btn pk-soft"}>
                {g.label}
                {g.ready ? "" : " (not written yet)"}
              </Link>
            ))}
          </div>
        ) : (
          <p className="pk-gap">No content type picked yet, so there&rsquo;s no style guide to open.</p>
        )}
        <h3 className="vm-sub">Make it match these</h3>
        {pack.examples.length ? (
          <ul className="pk-links">
            {pack.examples.map((x) => (
              <li key={x.id}>
                <a href={x.url} target="_blank" rel="noopener noreferrer">
                  {x.title} ↗
                </a>
                {x.same && <span className="pill pill-ok">Same kind</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sl-hint">No approved videos yet. Follow the style guide.</p>
        )}
        {extra}
      </section>

      <section className="card card-pad" aria-labelledby="pk-brand">
        <h2 className="cw-h" id="pk-brand">
          Their brand
        </h2>
        <dl className="sl-answers">
          {pack.brand.colours.length > 0 && (
            <div>
              <dt>Colours</dt>
              <dd className="pk-colours">
                {pack.brand.colours.map((c) => (
                  <span key={c}>
                    {/^#[0-9a-f]{3,8}$/i.test(c) && <i style={{ background: c }} aria-hidden />}
                    {c}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {pack.brand.fonts.length > 0 && (
            <div>
              <dt>Fonts</dt>
              <dd>{pack.brand.fonts.join(", ")}</dd>
            </div>
          )}
          {pack.brand.logos.length > 0 && (
            <div>
              <dt>Logo</dt>
              <dd className="pk-links">
                {pack.brand.logos.slice(0, 6).map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.title} ↗
                  </a>
                ))}
              </dd>
            </div>
          )}
          {pack.brand.tone && (
            <div>
              <dt>How they sound</dt>
              <dd>{pack.brand.tone}</dd>
            </div>
          )}
          {pack.brand.dos && (
            <div>
              <dt>Always</dt>
              <dd>{pack.brand.dos}</dd>
            </div>
          )}
        </dl>
        {!pack.brand.colours.length && !pack.brand.logos.length && <p className="pk-gap">No logo or colours yet.</p>}
      </section>

      <section className="card card-pad" aria-labelledby="pk-changes">
        <h2 className="cw-h" id="pk-changes">
          What they asked us to change lately
        </h2>
        {pack.changes.length ? (
          <ul className="pk-changes">
            {pack.changes.map((c) => (
              <li key={c.at + c.text}>
                {c.text}
                <small>
                  {c.video}, {shortDate(c.at)}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sl-hint">Nothing yet.</p>
        )}
      </section>

      <section className="card card-pad" aria-labelledby="pk-details">
        <h2 className="cw-h" id="pk-details">
          Footage and tags
        </h2>
        <p className="cw-sub">Tags tell us when the same person or shoot is in too many videos in a row.</p>
        {pack.variety.map((w) => (
          <p key={w.what} className="cw-alert">
            {w.what}. Use someone or somewhere else, or move one.
          </p>
        ))}
        <div className="wn-fields">
          <label className="wn-field">
            <span>Link to the footage</span>
            <input type="url" value={f.footage} maxLength={1000} placeholder="https://" onChange={(e) => setF({ ...f, footage: e.target.value })} />
          </label>
          <div className="wn-two">
            <label className="wn-field">
              <span>Music</span>
              <select value={f.music} onChange={(e) => setF({ ...f, music: e.target.value as "yes" | "no" | "" })}>
                <option value="">Not said yet</option>
                <option value="yes">Yes</option>
                <option value="no">No music</option>
              </select>
            </label>
            <label className="wn-field">
              <span>What kind, or which track</span>
              <input value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </label>
          </div>
          <div className="wn-two">
            <label className="wn-field">
              <span>Shoot</span>
              <select value={f.shoot} onChange={(e) => setF({ ...f, shoot: e.target.value })}>
                <option value="">Not picked</option>
                {pack.shoots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="wn-field">
              <span>Filmed on</span>
              <input type="date" value={f.filmed} onChange={(e) => setF({ ...f, filmed: e.target.value })} />
            </label>
          </div>
          <label className="wn-field">
            <span>Place</span>
            <input value={f.place} maxLength={160} onChange={(e) => setF({ ...f, place: e.target.value })} />
          </label>
          <PickPeople names={pack.people.map((p) => p.name)} value={f.people} onChange={(people) => setF({ ...f, people })} />
          <button type="button" className="btn btn-primary" onClick={put} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          {error && (
            <p className="sy-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <h3 className="vm-sub">Who said yes to being filmed</h3>
        <People clientId={pack.clientId} people={pack.people} />
      </section>

      <div className="pk-quality">
        <CheckList list="quality" clientId={pack.clientId} subjectId={v.id} title="Before you send it" />
      </div>
    </div>
  );
}
