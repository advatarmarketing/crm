"use client";

import { useState } from "react";
import { youtubeId } from "@/lib/performance/youtube";
import { driveThumbUrl, playerFor } from "@/lib/video-links";
import { MusicNote } from "./MusicNote";

type Props = { url: string; title: string; channel?: string | null; big?: boolean };

/** A video, with the Moises Live note by its title. `note` is off only where the page already says it once. */
export function ClickPlayer({ note = true, ...p }: Props & { note?: boolean }) {
  return note ? (
    <div className="vg-video">
      <Player {...p} />
      <MusicNote />
    </div>
  ) : (
    <Player {...p} />
  );
}

/** A still with a play button. The player itself loads only when it's pressed. */
function Player({ url, title, channel, big = false }: Props) {
  const [on, setOn] = useState(false);
  const [blank, setBlank] = useState(false);
  const id = youtubeId(url);
  const src = playerFor(null, url);
  const still = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : driveThumbUrl(url, big ? 1280 : 640);
  const label = (
    <span className="vg-cap">
      <strong>{title}</strong>
      {channel && <small>{channel}</small>}
    </span>
  );
  if (src && src.kind !== "link" && on)
    return (
      <div className="vg-player" data-big={big || undefined}>
        {src.kind === "native" ? (
          <video src={src.src} controls autoPlay playsInline />
        ) : (
          <iframe src={`${src.src}${src.via === "youtube" ? "?autoplay=1&rel=0" : ""}`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        )}
        {label}
      </div>
    );
  const inside = (
    <>
      <span className="vg-still">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {still && !blank && <img ref={(el) => void (el?.complete && !el.naturalWidth && el.src && setBlank(true))} src={still} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBlank(true)} />}
        <span className="vg-play" aria-hidden>
          ▶
        </span>
      </span>
      {label}
    </>
  );
  return src && src.kind !== "link" ? (
    <button type="button" className="vg-player" data-big={big || undefined} onClick={() => setOn(true)} aria-label={`Play: ${title}`}>
      {inside}
    </button>
  ) : (
    <a className="vg-player" data-big={big || undefined} href={url} target="_blank" rel="noopener noreferrer">
      {inside}
    </a>
  );
}
