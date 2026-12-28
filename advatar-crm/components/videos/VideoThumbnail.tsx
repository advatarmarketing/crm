"use client";

import { plain } from "@/lib/plain-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * A video's thumbnail (0066): upload it, see it, download it.
 *
 * The image lives in the private `video-thumbnails` bucket at
 * <client>/<video>/<file>; the video row only remembers which file it
 * is (set through set_video_thumbnail, so the videographer on the
 * client can do it too). It loads its own row, so a database without
 * 0066 costs this box and nothing else on the page.
 *
 * `canUpload`: the team and the videographer. The client gets a
 * read-only version on their Videos page, with the Download button.
 */

const BUCKET = "video-thumbnails";
const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic"];

function safeName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "thumbnail";
  const ext = (dot > 0 ? name.slice(dot + 1) : "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  return `${base}.${ext}`;
}

export function VideoThumbnail({
  videoId,
  clientId,
  canUpload,
  variant = "card",
}: {
  videoId: string;
  clientId: string;
  canUpload: boolean;
  /** "card": its own section on the video page. "inline": a strip under the client's video. */
  variant?: "card" | "inline";
}) {
  const supabase = useMemo(() => createClient(), []);
  const file = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"loading" | "off" | "ready">("loading");
  const [path, setPath] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from("content_videos").select("thumbnail_path, thumbnail_name").eq("id", videoId).maybeSingle();
    if (e) return setState("off");
    const row = data as { thumbnail_path: string | null; thumbnail_name: string | null } | null;
    setPath(row?.thumbnail_path ?? null);
    setName(row?.thumbnail_name ?? null);
    setPreview(null);
    if (row?.thumbnail_path) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(row.thumbnail_path, 3600);
      setPreview(signed?.signedUrl ?? null);
    }
    setState("ready");
  }, [supabase, videoId]);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(f: File | null | undefined) {
    if (!f) return;
    setError(null);
    if (!TYPES.includes(f.type)) return setError("Use a PNG, JPEG, WebP, GIF or HEIC image.");
    if (f.size > MAX_BYTES) return setError("That image is over 15 MB. Save a smaller copy and try again.");
    setBusy("Uploading…");
    const next = `${clientId}/${videoId}/${Date.now()}-${safeName(f.name)}`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(next, f, { contentType: f.type, upsert: false });
    if (upErr) {
      setBusy(null);
      return setError(/bucket/i.test(upErr.message) ? "Thumbnails aren’t switched on yet: database update 0066 still needs running." : `The upload didn’t work: ${plain(upErr)}`);
    }
    const { error: setErr } = await supabase.rpc("set_video_thumbnail" as never, { target_video: videoId, path: next, file_name: f.name } as never);
    if (setErr) {
      await supabase.storage.from(BUCKET).remove([next]);
      setBusy(null);
      return setError(plain(setErr));
    }
    // The old image isn't needed once the new one is saved.
    if (path && path !== next) await supabase.storage.from(BUCKET).remove([path]);
    setBusy(null);
    if (file.current) file.current.value = "";
    await load();
  }

  async function remove() {
    if (!path) return;
    setBusy("Removing…");
    setError(null);
    const { error: e } = await supabase.rpc("set_video_thumbnail" as never, { target_video: videoId, path: null, file_name: null } as never);
    if (e) {
      setBusy(null);
      return setError(plain(e));
    }
    await supabase.storage.from(BUCKET).remove([path]);
    setBusy(null);
    await load();
  }

  async function download() {
    if (!path) return;
    setError(null);
    const { data, error: e } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600, { download: name || "thumbnail" });
    if (e || !data?.signedUrl) return setError("Couldn’t get the download ready. Try again.");
    const a = document.createElement("a");
    a.href = data.signedUrl;
    a.download = name || "thumbnail";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  if (state === "loading") return null;
  if (state === "off") {
    return variant === "card" && canUpload ? (
      <section className="card card-pad vd-card vd-thumb">
        <h3 className="vm-sub">Thumbnail</h3>
        <p className="vm-hint">Thumbnails aren’t switched on yet: database update 0066 still needs running.</p>
      </section>
    ) : null;
  }
  // The client only sees a thumbnail that's there.
  if (!canUpload && !path) return null;

  const body = (
    <>
      {path ? (
        <div className="vd-thumb-has">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={`Thumbnail${name ? `: ${name}` : ""}`} className="vd-thumb-img" />
          ) : (
            <div className="vd-thumb-img vd-thumb-missing">Preview unavailable</div>
          )}
          <div className="vd-thumb-actions">
            <button type="button" className="btn btn-primary" onClick={download} disabled={Boolean(busy)}>
              ⬇ Download{variant === "inline" ? " thumbnail" : ""}
            </button>
            {canUpload && (
              <>
                <button type="button" className="btn" onClick={() => file.current?.click()} disabled={Boolean(busy)}>
                  Replace
                </button>
                <button type="button" className="vm-link vd-check-remove" onClick={remove} disabled={Boolean(busy)}>
                  Remove
                </button>
              </>
            )}
            {name && <span className="vm-hint vd-thumb-name">{name}</span>}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={drag ? "vd-thumb-drop is-over" : "vd-thumb-drop"}
          onClick={() => file.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            upload(e.dataTransfer.files?.[0]);
          }}
          disabled={Boolean(busy)}
        >
          <strong>{busy ?? "+ Upload a thumbnail"}</strong>
          <span>Click to choose an image, or drop one here. PNG, JPEG or WebP, up to 15 MB.</span>
        </button>
      )}
      {canUpload && <input ref={file} type="file" accept={TYPES.join(",")} hidden onChange={(e) => upload(e.target.files?.[0])} />}
      {busy && path && (
        <p className="vm-hint" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className="vm-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </>
  );

  if (variant === "inline") return <div className="vd-thumb vd-thumb-inline">{body}</div>;
  return (
    <section className="card card-pad vd-card vd-thumb">
      <h3 className="vm-sub">Thumbnail</h3>
      {body}
    </section>
  );
}
