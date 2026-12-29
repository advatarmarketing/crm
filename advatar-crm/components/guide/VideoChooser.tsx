"use client";

import Link from "next/link";
import { useState } from "react";
import type { ChooserGroup, ChooserVideo } from "@/lib/guide/chooser";
import { choose, makeMain, type Choice } from "@/lib/guide/choices";
import { styleHref, watchUrl } from "@/lib/guide/types";
import { ClickPlayer } from "./ClickPlayer";
import { MusicNote } from "./MusicNote";
import { useSave } from "./useSave";

type Tab = "todo" | "keep" | "remove";
const tabOf = (c: Choice | null): Tab => c ?? "todo";

/**
 * Keep or remove each video, and pick each style's main one (0102). A video
 * you've just chosen stays where it is until you change tab, so nothing jumps
 * about and a wrong press is easy to put right.
 */
export function VideoChooser({ groups }: { groups: ChooserGroup[] }) {
  const { save, busy, error } = useSave();
  const [picked, setPicked] = useState<Record<string, Choice>>({});
  const now = (v: ChooserVideo): Choice | null => picked[v.id] ?? v.choice;
  const all = [...new Map(groups.flatMap((g) => g.videos).map((v) => [v.id, v])).values()];
  const inTab = (t: Tab) => all.filter((v) => tabOf(now(v)) === t);
  const [tab, setTab] = useState<Tab>(() => (inTab("todo").length ? "todo" : "keep"));
  const [held, setHeld] = useState<string[]>(() => inTab(tab).map((v) => v.id));
  const open = (t: Tab) => {
    setTab(t);
    setHeld(inTab(t).map((v) => v.id));
  };

  async function say(ids: string[], choice: Choice) {
    const before = picked;
    setPicked((p) => ({ ...p, ...Object.fromEntries(ids.map((id) => [id, choice])) }));
    if (!(await save((db) => choose(db, ids, choice)))) setPicked(before);
  }
  async function main(g: ChooserGroup, v: ChooserVideo) {
    if (await save((db) => makeMain(db, g.styleId!, { url: watchUrl(v.id), title: v.title, channel: v.channel }))) setPicked((p) => ({ ...p, [v.id]: "keep" }));
  }

  const left = inTab("todo");
  const phone = left.filter((v) => v.phone);
  const shown = groups.map((g) => ({ ...g, videos: g.videos.filter((v) => held.includes(v.id) || tabOf(now(v)) === tab) })).filter((g) => g.videos.length || (g.styleId && !g.main && tab !== "remove"));
  const tabs: [Tab, string][] = [
    ["todo", "To choose"],
    ["keep", "Showing to your team"],
    ["remove", "Removed"],
  ];

  return (
    <div className="vg">
      <MusicNote />
      <div className="cvid-bar">
        <div className="seg cvid-tabs" role="tablist" aria-label="Which videos">
          {tabs.map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => open(t)}>
              {label} ({inTab(t).length})
            </button>
          ))}
        </div>
        {tab === "todo" && phone.length > 0 && (
          <button type="button" className="btn" disabled={busy} onClick={() => say(phone.map((v) => v.id), "remove")}>
            Remove the phone and DJI ones ({phone.length})
          </button>
        )}
        {tab === "todo" && left.length > 0 && (
          <button type="button" className="btn" disabled={busy} onClick={() => confirm(`Remove all ${left.length} you haven't chosen? You can put any of them back from Removed.`) && void say(left.map((v) => v.id), "remove")}>
            Remove all the rest
          </button>
        )}
      </div>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      {!shown.some((g) => g.videos.length) && <p className="cw-empty">{tab === "todo" ? "All chosen. New ones wait here when they're found." : tab === "keep" ? "Nothing showing yet. Press Keep on the ones you want." : "Nothing removed."}</p>}
      {shown.map((g) => (
        <section key={g.key} id={g.key} className="cvid-group" aria-labelledby={`cvid-${g.key}`}>
          <div className="cvid-head">
            <h2 className="cw-h" id={`cvid-${g.key}`}>
              {g.title}
            </h2>
            {g.styleId && (
              <p className="cw-sub">
                {g.main ? (
                  <>
                    Main video: <strong>{g.main}</strong>
                  </>
                ) : (
                  "No main video yet."
                )}{" "}
                <Link href={styleHref(g.key)}>{g.main ? "See the page, or paste a different one" : "Paste your own"}</Link>
              </p>
            )}
          </div>
          <ul className="cvid-list">
            {g.videos.map((v) => {
              const c = now(v);
              return (
                <li key={v.id} data-choice={c ?? undefined}>
                  <ClickPlayer url={watchUrl(v.id)} title={v.title} channel={v.channel} note={false} />
                  {((v.main && c !== "remove") || v.phone) && (
                    <p className="cvid-tags">
                      {v.main && c !== "remove" && <span className="pill">Main video{c === "keep" ? "" : ", if you keep it"}</span>}
                      {v.phone && <span className="pill pill-warn">Phone or DJI</span>}
                    </p>
                  )}
                  <div className="cvid-act">
                    <button type="button" className="btn cvid-keep" aria-pressed={c === "keep"} disabled={busy} onClick={() => say([v.id], "keep")} aria-label={`Keep ${v.title}`}>
                      {c === "keep" ? "✓ Kept" : "Keep"}
                    </button>
                    <button type="button" className="btn cvid-remove" aria-pressed={c === "remove"} disabled={busy} onClick={() => say([v.id], "remove")} aria-label={`Remove ${v.title}`}>
                      {c === "remove" ? "✕ Removed" : "Remove"}
                    </button>
                    {g.styleId && !v.main && c !== "remove" && (
                      <button type="button" className="btn" disabled={busy} onClick={() => main(g, v)} aria-label={`Make ${v.title} the main video for ${g.title}`}>
                        Make it the main video
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
