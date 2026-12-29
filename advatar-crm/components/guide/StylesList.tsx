"use client";

import Link from "next/link";
import { useState } from "react";
import type { StyleCard } from "@/lib/guide/load";
import { styleHref } from "@/lib/guide/types";
import { youtubeId } from "@/lib/performance/youtube";
import { driveThumbUrl } from "@/lib/video-links";
import { MusicNote } from "./MusicNote";
import { useSave } from "./useSave";

/** Every style, one card each (0094). The CEO adds and reorders them here. */
export function StylesList({ styles, canManage, pages }: { styles: StyleCard[]; canManage: boolean; pages: string[] }) {
  const { save, busy, error, setError } = useSave();
  const [name, setName] = useState("");
  const [sorting, setSorting] = useState(false);

  async function move(i: number, by: -1 | 1) {
    const next = [...styles];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    await save(async (db) => {
      const all = await Promise.all(next.map((s, n) => (s.position === n ? { error: null } : db.from("styles").update({ position: n }).eq("id", s.id))));
      return all.find((r) => r.error) ?? { error: null };
    });
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const title = name.trim();
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    if (key.length < 2) return setError("Give it a name first.");
    if (await save((db) => db.from("styles").insert({ key, title, position: styles.length }))) setName("");
  }

  return (
    <div className="vg">
      <nav className="vg-links" aria-label="More guides">
        {pages.includes("basics") && (
          <Link className="btn" href="/app/tools/basics">
            Craft basics
          </Link>
        )}
        {pages.includes("several") && (
          <Link className="btn" href="/app/tools/several">
            Running several clients
          </Link>
        )}
        {pages.includes("ai") && (
          <Link className="btn" href="/app/tools/ai">
            AI help
          </Link>
        )}
        {canManage && (
          <Link className="btn btn-primary" href="/app/tools/guide/videos">
            Choose the videos
          </Link>
        )}
        {canManage && (
          <Link className="btn" href="/app/tools/guide">
            Guide set-up
          </Link>
        )}
      </nav>
      {styles.length === 0 ? (
        <p className="cw-empty">{canManage ? "No styles yet. Load your guide file on Guide set-up, or add one below." : "The style guides aren't ready yet."}</p>
      ) : (
        <ul className="vg-cards">
          {styles.map((s, i) => {
            const id = youtubeId(s.example_url ?? "");
            const still = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : driveThumbUrl(s.example_url, 640);
            return (
              <li key={s.id}>
                <Link href={styleHref(s.key)} className="vg-card" data-off={!s.active || undefined}>
                  <span className="vg-still">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {still && <img src={still} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} />}
                    {!s.example_url && <span className="vg-none">{canManage ? "No main video chosen yet" : "Video coming soon"}</span>}
                  </span>
                  <span className="vg-card-text">
                    <strong>{s.title}</strong>
                    {s.used_for && <small>{s.used_for}</small>}
                    {s.example_url && <MusicNote plain />}
                    {!s.active && <span className="pill">Hidden from staff</span>}
                  </span>
                </Link>
                {sorting && (
                  <span className="vg-order">
                    <button type="button" className="btn" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${s.title} up`}>
                      ↑
                    </button>
                    <button type="button" className="btn" disabled={busy || i === styles.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${s.title} down`}>
                      ↓
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canManage && (
        <form className="sl-row vg-add" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of a new style" aria-label="Name of a new style" maxLength={120} />
          <button className="btn" disabled={busy || !name.trim()}>
            Add a style
          </button>
          {styles.length > 1 && (
            <button type="button" className="btn" onClick={() => setSorting((x) => !x)} aria-pressed={sorting}>
              {sorting ? "Done" : "Change the order"}
            </button>
          )}
        </form>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
