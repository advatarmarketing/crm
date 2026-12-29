"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { StyleView as View } from "@/lib/guide/load";
import { GROUPS, checklistOf, driveUrl, styleHref, watchUrl, type Recording, type StyleRef } from "@/lib/guide/types";
import { youtubeId } from "@/lib/performance/youtube";
import { linkFromPaste } from "@/lib/video-links";
import { choose, makeMain } from "@/lib/guide/choices";
import { ClickPlayer } from "./ClickPlayer";
import { StyleEditor } from "./StyleEditor";
import { useSave } from "./useSave";

/**
 * One style (0094): an example first, then the checklist, the guidelines, and
 * videos to learn from. A checklist belongs to one client's one video, so it
 * starts fresh every time.
 */
export function StyleView({ view, canManage, hasAi }: { view: View; canManage: boolean; hasAi: boolean }) {
  const { style, video, videos } = view;
  const router = useRouter();
  const { save, error, busy } = useSave();
  const [done, setDone] = useState<string[]>(view.run?.done_items ?? []);
  const [runId, setRunId] = useState(view.run?.id ?? null);
  const [editing, setEditing] = useState(false);
  const all = checklistOf(style);
  const n = all.filter((i) => done.includes(i.id)).length;
  const exampleId = youtubeId(style.example_url ?? "");
  const exampleDead = Boolean(exampleId && view.dead.includes(exampleId));

  async function tick(id: string) {
    if (!video) return;
    const before = done;
    const next = done.includes(id) ? done.filter((d) => d !== id) : [...done, id];
    setDone(next);
    const finished = all.every((i) => next.includes(i.id)) ? new Date().toISOString() : null;
    const res = await save(
      (db) =>
        runId
          ? db.from("style_runs").update({ done_items: next, finished_at: finished }).eq("id", runId).select("id").single()
          : db.from("style_runs").insert({ style_id: style.id, client_id: video.clientId, video_id: video.id, done_items: next, finished_at: finished }).select("id").single(),
      false
    );
    if (!res) setDone(before);
    else if (!runId) setRunId(res.id);
  }

  return (
    <div className="vg-page">
      <p className="vg-top">
        <Link href="/app/tools?stage=styles">← All styles</Link>
        {canManage && (
          <button type="button" className="btn" onClick={() => setEditing((x) => !x)} aria-expanded={editing}>
            {editing ? "Close editing" : "Edit this style"}
          </button>
        )}
      </p>
      <h2 className="page-title">{style.title}</h2>
      {editing && <StyleEditor key={JSON.stringify(style)} style={style} onDone={() => setEditing(false)} />}

      {style.example_url && !exampleDead ? (
        <ClickPlayer url={style.example_url} title={style.example_title ?? style.title} channel={style.example_channel} big />
      ) : (
        canManage && <p className="access-note">{exampleDead ? "The main video doesn't play any more, so it's hidden. Put a new one below." : "No main video chosen yet."}</p>
      )}
      {canManage && <MainVideo view={view} />}
      {style.used_for && <p className="vg-for">{style.used_for}</p>}

      <nav className="vg-links" aria-label="Goes with this">
        {view.pillarGuides.map((g) => (
          <Link key={g.href} className="btn btn-primary" href={g.href}>
            {video!.client}: {g.label}
          </Link>
        ))}
        <Link className="btn" href="/app/tools/basics">
          Craft basics
        </Link>
        {style.ai_help && hasAi && (
          <Link className="btn" href={`/app/tools/ai${video ? `?video=${video.id}` : ""}`}>
            AI help
          </Link>
        )}
      </nav>

      <div className="vg-two">
        <div className="vg-main">
          <section aria-labelledby="vg-check">
            <div className="vg-check-head">
              <h3 className="cw-h" id="vg-check">
                Checklist
              </h3>
              <span className="pk-count" data-done={(all.length > 0 && n === all.length) || undefined}>
                {n} of {all.length}
              </span>
            </div>
            <label className="vg-which">
              <span>Which video is this for?</span>
              <select value={video?.id ?? ""} onChange={(e) => router.push(styleHref(style.key, e.target.value || null), { scroll: false })}>
                <option value="">Pick the video first</option>
                {[...new Set(videos.map((v) => v.client))].map((c) => (
                  <optgroup key={c} label={c}>
                    {videos
                      .filter((v) => v.client === c)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {video && <div className="vg-bar" aria-hidden><span style={{ width: `${all.length ? (n / all.length) * 100 : 0}%` }} /></div>}
            {GROUPS.filter((g) => style[g.id].length).map((g) => (
              <div key={g.id} className="vg-group">
                <h4>{g.label}</h4>
                <ul>
                  {style[g.id].map((i) => (
                    <li key={i.id}>
                      <label className="sy-tick">
                        <input type="checkbox" checked={done.includes(i.id)} disabled={!video || (busy && !runId)} onChange={() => void tick(i.id)} />
                        <span>{i.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {error && (
              <p className="sy-error" role="alert">
                {error}
              </p>
            )}
          </section>
          {style.guidelines.length > 0 && (
            <section aria-labelledby="vg-guide">
              <h3 className="cw-h" id="vg-guide">
                Guidelines
              </h3>
              <ul className="vg-bullets">
                {style.guidelines.map((g) => (
                  <li key={g.id}>{g.text}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <Watch view={view} canManage={canManage} />
      </div>
    </div>
  );
}

function MainVideo({ view }: { view: View }) {
  const { style } = view;
  const { save, busy, error, setError } = useSave();
  const [link, setLink] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const url = linkFromPaste(link);
    if (!url || !/^https:\/\/([a-z]+\.)*(youtube\.com|youtu\.be|google\.com)\//i.test(url)) return setError("Paste a YouTube or Google Drive link.");
    if (await save((db) => makeMain(db, style.id, { url, title: style.title, channel: null }))) setLink("");
  }
  return (
    <form className="vg-replace" onSubmit={go}>
      <label>
        <span>{style.example_url ? "Change the main video" : "Choose the main video"}: paste a link</span>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="YouTube or Drive link" type="url" inputMode="url" maxLength={1000} />
      </label>
      <button className="btn" disabled={busy || !link.trim()}>
        Use this one
      </button>
      <Link className="btn" href={`/app/tools/guide/videos#${style.key}`}>
        {view.undecided ? `Choose from ${view.undecided} video${view.undecided === 1 ? "" : "s"}` : "Choose the videos"}
      </Link>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Watch({ view, canManage }: { view: View; canManage: boolean }) {
  const refs = view.refs.filter((r) => !view.dead.includes(r.youtube_id));
  const recs = canManage ? view.recordings : view.recordings.filter((r) => r.drive_id);
  const [tab, setTab] = useState<"web" | "ours">(refs.length || !recs.length ? "web" : "ours");
  return (
    <aside className="vg-side" aria-label="Videos to learn from">
      <div className="seg" role="tablist" aria-label="Which videos">
        <button type="button" role="tab" aria-selected={tab === "web"} className={tab === "web" ? "on" : ""} onClick={() => setTab("web")}>
          From the web
        </button>
        <button type="button" role="tab" aria-selected={tab === "ours"} className={tab === "ours" ? "on" : ""} onClick={() => setTab("ours")}>
          Our recordings
        </button>
      </div>
      {tab === "web" ? <Refs view={view} refs={refs} canManage={canManage} /> : <Recordings view={view} recs={recs} canManage={canManage} />}
    </aside>
  );
}

function Refs({ view, refs, canManage }: { view: View; refs: StyleRef[]; canManage: boolean }) {
  const { save, busy, error, setError } = useSave();
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const id = youtubeId(link);
    if (!id) return setError("Paste a YouTube link.");
    if (!title.trim()) return setError("Give it a short title.");
    const ok = await save(async (db) => {
      const kept = await choose(db, [id], "keep");
      if (kept.error) return kept;
      return db.from("style_refs").upsert({ style_id: view.style.id, youtube_id: id, title: title.trim(), status: "approved", source: "us", position: (refs.at(-1)?.position ?? 0) + 1 }, { onConflict: "style_id,youtube_id" });
    });
    if (ok) {
      setLink("");
      setTitle("");
    }
  }
  const move = (i: number, by: -1 | 1) => {
    const next = [...refs];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return save(async (db) => (await Promise.all(next.map((r, n) => (r.position === n ? { error: null } : db.from("style_refs").update({ position: n }).eq("id", r.id))))).find((r) => r.error) ?? { error: null });
  };
  return (
    <div className="vg-watch">
      {refs.length === 0 && <p className="cw-empty">Nothing here yet.</p>}
      {refs.map((r, i) => (
        <div key={r.id}>
          <ClickPlayer url={watchUrl(r.youtube_id)} title={r.title} channel={r.channel} />
          {canManage && (
            <p className="vg-order">
              <button type="button" className="btn" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${r.title} up`}>
                ↑
              </button>
              <button type="button" className="btn" disabled={busy || i === refs.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${r.title} down`}>
                ↓
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => save((db) => choose(db, [r.youtube_id], "remove"))} aria-label={`Remove ${r.title}`}>
                Remove
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => save((db) => makeMain(db, view.style.id, { url: watchUrl(r.youtube_id), title: r.title, channel: r.channel }))} aria-label={`Make ${r.title} the main video`}>
                Make it the main video
              </button>
            </p>
          )}
        </div>
      ))}
      {canManage && (
        <details className="wp-told">
          <summary>Add a YouTube video</summary>
          <form className="vg-form" onSubmit={add}>
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="YouTube link" aria-label="YouTube link" maxLength={500} />
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Short title" aria-label="Short title" maxLength={200} />
            <button className="btn" disabled={busy}>
              Add it
            </button>
          </form>
        </details>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Recordings({ view, recs, canManage }: { view: View; recs: Recording[]; canManage: boolean }) {
  const { save, busy, error } = useSave();
  return (
    <div className="vg-watch">
      {recs.length === 0 && <p className="cw-empty">No recordings for this style yet.</p>}
      {recs.map((r) => (
        <div key={r.id} className="vg-rec">
          {r.drive_id ? (
            <ClickPlayer url={driveUrl(r.drive_id)} title={r.title} channel={r.length} />
          ) : (
            <p className="vg-cap">
              <strong>{r.title}</strong>
              <span className="pill pill-warn">Waiting for the video</span>
              {canManage && (
                <Link href="/app/tools/guide#recordings" className="btn">
                  Add its link
                </Link>
              )}
            </p>
          )}
          {canManage && r.drive_id && (
            <p className="vg-order">
              <button type="button" className="btn" disabled={busy} onClick={() => save((db) => makeMain(db, view.style.id, { url: driveUrl(r.drive_id!), title: r.title, channel: null }))} aria-label={`Make ${r.title} the main video`}>
                Make it the main video
              </button>
            </p>
          )}
          {r.stops_early && r.note && <p className="vg-note">{r.note}</p>}
          {r.chapters.length > 0 && (
            <details className="wp-told">
              <summary>What&rsquo;s in it, and when</summary>
              <ul className="vg-chapters">
                {r.chapters.map((c) => (
                  <li key={c.at + c.title}>
                    <span>{c.at}</span> {c.title}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
