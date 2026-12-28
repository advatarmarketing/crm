"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { checkNowAction, loadGuideAction, previewGuideAction, type Preview } from "@/app/app/tools/guide/actions";
import { driveUrl, styleHref, watchUrl, type Recording, type StyleRef } from "@/lib/guide/types";
import { driveFileId } from "@/lib/video-links";
import { ClickPlayer } from "./ClickPlayer";
import { useSave } from "./useSave";

export interface SetupData {
  styles: { id: string; key: string; title: string }[];
  review: StyleRef[];
  recordings: Recording[];
  dead: { youtube_id: string; why: string; title: string; where: string }[];
  priv: { drive_folder: string | null; drive_mode: "folder" | "paste" | null; drive_ok: boolean | null; drive_note: string | null; drive_at: string | null; youtube_ok: boolean | null; youtube_note: string | null; youtube_at: string | null; loaded_at: string | null };
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Where the CEO loads the guide, and looks after its videos (0094). */
export function GuideSetup({ data }: { data: SetupData }) {
  return (
    <div className="vg">
      <Load loadedAt={data.priv.loaded_at} />
      <Review review={data.review} styles={data.styles} />
      <Recordings recordings={data.recordings} styles={data.styles} />
      <Keys priv={data.priv} />
      {data.dead.length > 0 && (
        <section className="card card-pad" aria-labelledby="gs-dead">
          <h2 className="cw-h" id="gs-dead">
            Hidden because they don&rsquo;t play any more
          </h2>
          <p className="cw-sub">Checked every Tuesday. They come back by themselves if YouTube puts them back.</p>
          <ul className="vg-bullets">
            {data.dead.map((d) => (
              <li key={d.youtube_id}>
                <a href={watchUrl(d.youtube_id)} target="_blank" rel="noopener noreferrer">
                  {d.title}
                </a>{" "}
                ({d.where}): {d.why.toLowerCase()}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Load({ loadedAt }: { loadedAt: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [plan, setPlan] = useState<Preview | null>(null);
  const [allow, setAllow] = useState<string[]>([]);
  const [busy, setBusy] = useState<false | "check" | "load">(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function pick(f: File | undefined) {
    setError(null);
    setDone(null);
    setPlan(null);
    setAllow([]);
    if (!f) return;
    setBusy("check");
    try {
      const text = await f.text();
      const res = await previewGuideAction(text);
      if (!res.ok) setError(res.error);
      else {
        setFile({ name: f.name, text });
        setPlan(res.plan);
      }
    } catch {
      setError("That file couldn't be read. Try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function load() {
    if (!file) return;
    setBusy("load");
    setError(null);
    try {
      const res = await loadGuideAction(file.text, allow);
      if (!res.ok) setError(res.error);
      else {
        setDone(res.saved ? "✓ Loaded. Everything in the list is in." : "Nothing needed changing.");
        setPlan(null);
        setFile(null);
        router.refresh();
      }
    } catch {
      setError("That didn't finish. Check your internet and press Load again: it carries on from where it stopped.");
    } finally {
      setBusy(false);
    }
  }
  const groups = plan ? [...new Set(plan.changes.map((c) => c.where))] : [];
  const nothing = plan && !plan.writes && !plan.asks.length;

  return (
    <section className="card card-pad" aria-labelledby="gs-load">
      <h2 className="cw-h" id="gs-load">
        Load the guide
      </h2>
      <p className="cw-sub">
        Choose your guide file (it ends in .json). You&rsquo;ll see what will change before anything is saved. It only fills empty places: anything you&rsquo;ve written yourself stays.
        {loadedAt && ` Last loaded ${when(loadedAt)}.`}
      </p>
      <label className="btn btn-primary vg-file" data-busy={busy || undefined}>
        {busy === "check" ? "Checking the file…" : "Choose the file"}
        <input ref={input} type="file" accept=".json,application/json" onChange={(e) => void pick(e.target.files?.[0])} disabled={Boolean(busy)} />
      </label>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="jy-ok" role="status">
          {done} <Link href="/app/tools?stage=styles">See the styles</Link>
        </p>
      )}
      {plan && (
        <div className="vg-plan">
          <h3 className="cw-h">{nothing ? "Nothing to add. It's all in already." : `What will be added (${plan.changes.length})`}</h3>
          {groups.map((g) => (
            <details key={g} className="wp-told">
              <summary>
                {g} ({plan.changes.filter((c) => c.where === g).length})
              </summary>
              <ul className="vg-bullets">
                {plan.changes
                  .filter((c) => c.where === g)
                  .map((c, i) => (
                    <li key={i}>{c.what}</li>
                  ))}
              </ul>
            </details>
          ))}
          {plan.asks.length > 0 && (
            <div className="vg-asks">
              <h3 className="cw-h">Already signed off for someone. Change the words?</h3>
              <p className="cw-sub">Their sign-off stays either way. Tick the ones you&rsquo;re happy to reword.</p>
              {plan.asks.map((a) => (
                <label key={a.id} className="sy-tick">
                  <input type="checkbox" checked={allow.includes(a.id)} onChange={() => setAllow((x) => (x.includes(a.id) ? x.filter((y) => y !== a.id) : [...x, a.id]))} />
                  <span>
                    <strong>{a.where}</strong>: “{a.from}” becomes “{a.to}”
                    <small>Signed off for {a.people.join(", ")}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
          {plan.keeps.length > 0 && (
            <details className="wp-told">
              <summary>Yours is different, so yours stays ({plan.keeps.length})</summary>
              <ul className="vg-both">
                {plan.keeps.map((k, i) => (
                  <li key={i}>
                    <strong>
                      {k.where}: {k.what}
                    </strong>
                    <div>
                      <p>
                        <small>Yours (staying)</small>
                        {k.mine}
                      </p>
                      <p>
                        <small>In the file</small>
                        {k.file}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.notes.map((n) => (
            <p key={n} className="cw-sub">
              {n}
            </p>
          ))}
          {!nothing && (
            <span className="sl-row">
              <button type="button" className="btn btn-primary sl-big" onClick={load} disabled={Boolean(busy)}>
                {busy === "load" ? "Loading…" : "Load"}
              </button>
              <button type="button" className="btn" onClick={() => setPlan(null)} disabled={Boolean(busy)}>
                Not now
              </button>
            </span>
          )}
        </div>
      )}
    </section>
  );
}

function Review({ review, styles }: { review: StyleRef[]; styles: SetupData["styles"] }) {
  const { save, busy, error } = useSave();
  const say = (ids: string[], status: "approved" | "rejected") => save((db) => db.from("style_refs").update({ status }).in("id", ids));
  return (
    <section className="card card-pad" aria-labelledby="gs-review" id="review">
      <h2 className="cw-h" id="gs-review">
        To review {review.length > 0 && <span className="pill pill-warn">{review.length}</span>}
      </h2>
      <p className="cw-sub">{review.length ? "Found on YouTube for your styles. Staff only see the ones you approve." : "Nothing waiting. New videos are looked for every Tuesday."}</p>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      {styles
        .filter((s) => review.some((r) => r.style_id === s.id))
        .map((s) => (
          <div key={s.id} className="vg-review">
            <h3>{s.title}</h3>
            <ul>
              {review
                .filter((r) => r.style_id === s.id)
                .map((r) => (
                  <li key={r.id}>
                    <ClickPlayer url={watchUrl(r.youtube_id)} title={r.title} channel={r.channel} />
                    <span className="sl-row">
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => say([r.id], "approved")} aria-label={`Approve ${r.title}`}>
                        Approve
                      </button>
                      <button type="button" className="btn" disabled={busy} onClick={() => say([r.id], "rejected")} aria-label={`Reject ${r.title}`}>
                        Reject
                      </button>
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
    </section>
  );
}

function Recordings({ recordings, styles }: { recordings: Recording[]; styles: SetupData["styles"] }) {
  const { save, busy, error, setError } = useSave();
  const [links, setLinks] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const live = recordings.filter((r) => !r.hidden);
  const rank = (r: Recording) => (!r.style_id ? 0 : !r.drive_id ? 1 : 2);
  const rows = [...live].sort((a, b) => rank(a) - rank(b));
  const keyOf = new Map(styles.map((s) => [s.id, s.key]));
  async function attach(r: Recording) {
    const id = driveFileId(links[r.id]);
    if (!id) return setError("Paste the video's Google Drive link (Share → Copy link).");
    if (await save((db) => db.from("recordings").update({ drive_id: id }).eq("id", r.id))) setLinks((x) => ({ ...x, [r.id]: "" }));
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const id = driveFileId(link);
    if (!title.trim()) return setError("Give it a title.");
    if (!id) return setError("Paste the video's Google Drive link (Share → Copy link).");
    if (await save((db) => db.from("recordings").insert({ title: title.trim(), drive_id: id, position: 500 }))) {
      setTitle("");
      setLink("");
    }
  }
  return (
    <section className="card card-pad" aria-labelledby="gs-rec" id="recordings">
      <h2 className="cw-h" id="gs-rec">
        Our recordings
      </h2>
      <p className="cw-sub">Staff see a recording once it has a video and a style. The videos stay in your Google Drive.</p>
      <ul className="vg-recs">
        {rows.map((r) => (
          <li key={r.id}>
            <div>
              <strong>{r.title}</strong>
              <small>{[r.length, r.filename].filter(Boolean).join(" · ")}</small>
              {!r.drive_id ? <span className="pill pill-warn">Waiting for the video</span> : !r.style_id ? <span className="pill pill-warn">Choose a style</span> : <span className="pill pill-ok">Showing to staff</span>}
            </div>
            <label className="vg-which">
              <span>Style</span>
              <select value={r.style_id ?? ""} disabled={busy} onChange={(e) => save((db) => db.from("recordings").update({ style_id: e.target.value || null }).eq("id", r.id))} aria-label={`Style for ${r.title}`}>
                <option value="">Not chosen</option>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            {r.drive_id ? (
              <span className="sl-row">
                <a className="btn" href={driveUrl(r.drive_id)} target="_blank" rel="noopener noreferrer">
                  Open in Drive
                </a>
                {r.style_id && (
                  <Link className="btn" href={styleHref(keyOf.get(r.style_id) ?? "")}>
                    See its style
                  </Link>
                )}
                <button type="button" className="btn" disabled={busy} onClick={() => save((db) => db.from("recordings").update({ drive_id: null }).eq("id", r.id))} aria-label={`Take the link off ${r.title}`}>
                  Change the link
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => save((db) => db.from("recordings").update({ hidden: true }).eq("id", r.id))} aria-label={`Leave out ${r.title}`}>
                  Leave it out
                </button>
              </span>
            ) : (
              <span className="sl-row vg-paste">
                <input value={links[r.id] ?? ""} onChange={(e) => setLinks((x) => ({ ...x, [r.id]: e.target.value }))} placeholder="Paste its Drive link" aria-label={`Drive link for ${r.title}`} />
                <button type="button" className="btn" disabled={busy || !links[r.id]?.trim()} onClick={() => attach(r)}>
                  Save link
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {recordings.some((r) => r.hidden) && (
        <details className="wp-told">
          <summary>Left out ({recordings.filter((r) => r.hidden).length})</summary>
          <ul className="vg-bullets">
            {recordings
              .filter((r) => r.hidden)
              .map((r) => (
                <li key={r.id}>
                  {r.title}{" "}
                  <button type="button" className="btn vg-small" disabled={busy} onClick={() => save((db) => db.from("recordings").update({ hidden: false }).eq("id", r.id))}>
                    Put it back
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}
      <details className="wp-told">
        <summary>Add another recording</summary>
        <form className="vg-form" onSubmit={add}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title of the recording" maxLength={200} />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Google Drive link" aria-label="Google Drive link" maxLength={1000} />
          <button className="btn" disabled={busy}>
            Add it
          </button>
        </form>
      </details>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Keys({ priv }: { priv: SetupData["priv"] }) {
  const router = useRouter();
  const { save, busy, error } = useSave();
  const [folder, setFolder] = useState(priv.drive_folder ?? "");
  const [checking, setChecking] = useState<null | "youtube" | "drive">(null);
  const [said, setSaid] = useState<string | null>(null);
  async function check(what: "youtube" | "drive") {
    setChecking(what);
    setSaid(null);
    try {
      const res = await checkNowAction(what);
      setSaid(`${res.ok ? "✓" : "✕"} ${res.note}`);
      router.refresh();
    } catch {
      setSaid("✕ That didn't finish. Try again in a minute.");
    } finally {
      setChecking(null);
    }
  }
  const state = (ok: boolean | null, note: string | null, at: string | null) => (ok === null ? "Not checked yet" : `${ok ? "✓ Working" : "✕ Not working"}${note ? `: ${note}` : ""}${at ? ` (${when(at)})` : ""}`);
  return (
    <section className="card card-pad" aria-labelledby="gs-keys" id="keys">
      <h2 className="cw-h" id="gs-keys">
        Is it connected?
      </h2>
      <dl className="vg-keys">
        <div>
          <dt>YouTube</dt>
          <dd data-ok={priv.youtube_ok ?? undefined}>{state(priv.youtube_ok, priv.youtube_note, priv.youtube_at)}</dd>
          <button type="button" className="btn" disabled={checking !== null} onClick={() => check("youtube")}>
            {checking === "youtube" ? "Checking…" : "Check and search now"}
          </button>
        </div>
        <div>
          <dt>Google Drive</dt>
          <dd data-ok={priv.drive_mode === "folder" ? priv.drive_ok ?? undefined : undefined}>{priv.drive_mode === "folder" ? state(priv.drive_ok, priv.drive_note, priv.drive_at) : priv.drive_mode === "paste" ? "You paste each link yourself" : "Choose below"}</dd>
          {priv.drive_mode === "folder" && (
            <button type="button" className="btn" disabled={checking !== null} onClick={() => check("drive")}>
              {checking === "drive" ? "Looking…" : "Look in the folder now"}
            </button>
          )}
        </div>
      </dl>
      {said && <p role="status">{said}</p>}
      <fieldset className="vg-choice">
        <legend>How should the recordings get here?</legend>
        <label>
          <input type="radio" name="drive" checked={priv.drive_mode === "folder"} disabled={busy} onChange={() => save((db) => db.from("guide_private").update({ drive_mode: "folder" }).eq("id", true))} />
          <span>
            <strong>Look in my Drive folder every morning</strong>
            <small>The folder has to be shared as “Anyone with the link”. That means anyone who gets that link could watch every recording in it.</small>
          </span>
        </label>
        <label>
          <input type="radio" name="drive" checked={priv.drive_mode === "paste"} disabled={busy} onChange={() => save((db) => db.from("guide_private").update({ drive_mode: "paste" }).eq("id", true))} />
          <span>
            <strong>I&rsquo;ll paste each link myself</strong>
            <small>The folder stays private. Share each video with your team&rsquo;s Google accounts, or they won&rsquo;t be able to play it here.</small>
          </span>
        </label>
      </fieldset>
      {priv.drive_mode === "folder" && (
        <form
          className="sl-row vg-paste"
          onSubmit={(e) => {
            e.preventDefault();
            void save((db) => db.from("guide_private").update({ drive_folder: folder.trim() || null }).eq("id", true));
          }}
        >
          <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Link to the Drive folder" aria-label="Link to the Drive folder" />
          <button className="btn" disabled={busy || folder.trim() === (priv.drive_folder ?? "")}>
            Save the folder
          </button>
        </form>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
