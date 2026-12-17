"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Media } from "@/lib/proposals/content";
import { PIcon } from "./PIcon";

/**
 * Pictures and videos as the proposal shows them (0057): a tile that
 * plays muted on a loop, and taps open full screen with sound. Shared
 * by the proposal and the client's "Your service" page (0084).
 */

export function isVideo(url: string) {
  return /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) || /\/video\/upload\//.test(url);
}

export function MediaBox({ m, preview, className = "", zoom = true }: { m: Media; preview: boolean; className?: string; zoom?: boolean }) {
  const [open, setOpen] = useState(false);
  const video = !!m.url && isVideo(m.url);
  const canZoom = zoom && !!m.url;
  return (
    <>
      <figure
        className={`pp-media ${className}`}
        data-kind={video ? "video" : "image"}
        data-zoom={canZoom ? "true" : undefined}
        onClick={canZoom ? () => setOpen(true) : undefined}
        tabIndex={canZoom ? 0 : undefined}
        role={canZoom ? "button" : undefined}
        aria-label={canZoom ? (video ? "Watch this video" : "View this picture") : undefined}
        onKeyDown={
          canZoom
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpen(true);
                }
              }
            : undefined
        }
      >
        {m.url ? (
          video ? (
            <video src={m.url} autoPlay muted loop playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.url} alt={m.caption} loading="lazy" />
          )
        ) : (
          <div className="pp-ph" aria-hidden="true">
            <PIcon name="camera" size={26} />
            {preview && <span>Add a Cloudinary link</span>}
          </div>
        )}
        {m.caption && <figcaption>{m.caption}</figcaption>}
      </figure>
      {open && m.url && <MediaViewer m={m} video={video} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The full-screen viewer: the video (with sound and controls) or picture
 * at its own shape and size, never cropped, as big as the screen allows.
 * It's put straight on <body> so the slide's animations can't shrink or
 * clip it, and it keeps its taps and keys to itself so the slideshow
 * behind doesn't move.
 */
export function MediaViewer({ m, video, onClose }: { m: Media; video: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // Don't let the arrow keys change the slide behind.
      if (["Escape", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div
      className="pp-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={m.caption || (video ? "Video" : "Picture")}
      onClick={(e) => {
        stop(e);
        onClose();
      }}
      onTouchStart={stop}
      onTouchEnd={stop}
      onKeyDown={stop}
    >
      <button type="button" className="pp-viewer-close" aria-label="Close" onClick={onClose}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <figure className="pp-viewer-box" onClick={stop}>
        {video ? (
          <video src={m.url} autoPlay controls playsInline preload="auto" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.url} alt={m.caption} />
        )}
        {m.caption && <figcaption>{m.caption}</figcaption>}
      </figure>
    </div>,
    document.body,
  );
}
