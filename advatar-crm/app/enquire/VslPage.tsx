"use client";

import { plain } from "@/lib/plain-error";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { EnquiryFlow } from "@/app/form/EnquiryFlow";
import { cloudinaryCleanUrl, cloudinaryPosterUrl, driveFileId, drivePreviewUrl, driveStreamUrl, driveThumbUrl, playerFor } from "@/lib/video-links";
import {
  linkPlatform,
  mediaKind,
  mediaLinkProblem,
  newId,
  type PlatformId,
  type VslCase,
  type VslContent,
  type VslLinkSection,
  type VslMediaItem,
} from "@/lib/vsl";
import { RichBlocks, RichText, richPlain, richToHtml } from "@/lib/rich-text";
import { RichEdit } from "./RichEdit";
import { evenOutLogo } from "@/lib/vsl-logo";
import { saveVslAction, uploadVslLogoAction } from "./actions";

/**
 * The VSL page. Visitors see it as it is; the CEO and operations, when
 * signed in, get a bar at the top to edit it in place: every heading
 * and paragraph becomes a box to type in, and the logos and case
 * studies get their add, move and remove buttons. Nothing changes for
 * visitors until Save.
 */

const FORM_ID = "vsl-form";

function toForm() {
  document.getElementById(FORM_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function VslPage({ initial, canEdit, ready }: { initial: VslContent; canEdit: boolean; ready: boolean }) {
  const [saved, setSaved] = useState<VslContent>(initial);
  const [draft, setDraft] = useState<VslContent>(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const c = editing ? draft : saved;

  function patch(p: Partial<VslContent>) {
    setDraft((d) => ({ ...d, ...p }));
    setNotice(null);
  }
  function patchSection(key: "next" | "about" | "work", p: Partial<VslLinkSection>) {
    setDraft((d) => ({ ...d, [key]: { ...d[key], ...p } }));
  }

  async function save() {
    setBusy("Saving…");
    setError(null);
    const res = await saveVslAction(draft).catch(() => ({ error: "That didn’t save. Check your connection and try again.", content: undefined }));
    setBusy(null);
    if (res.error || !res.content) return setError(res.error ?? "That didn’t save.");
    setSaved(res.content);
    setDraft(res.content);
    setEditing(false);
    setNotice("Saved. Visitors now see these changes.");
  }

  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <div className="vsl">
      {canEdit && (
        <div className="vsl-editbar" role="region" aria-label="Edit this page">
          {editing ? (
            <>
              <span>
                <strong>Editing.</strong> Visitors see your changes once you save.
              </span>
              <span style={{ flex: 1 }} />
              <button type="button" className="btn" onClick={() => { setDraft(saved); setEditing(false); setError(null); }} disabled={Boolean(busy)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={Boolean(busy) || !changed}>
                {busy ?? "Save changes"}
              </button>
            </>
          ) : (
            <>
              <span>
                {ready ? "You can edit this page." : "Run database update 0062 in Supabase to save changes to this page."}
                {notice ? ` ${notice}` : ""}
              </span>
              <span style={{ flex: 1 }} />
              <a href="/app/dashboard" className="vm-link">
                Back to the CRM
              </a>
              <button type="button" className="btn btn-primary" onClick={() => { setDraft(saved); setEditing(true); setNotice(null); }}>
                Edit page
              </button>
            </>
          )}
          {error && (
            <p role="alert" className="vsl-editbar-error">
              {error}
            </p>
          )}
        </div>
      )}

      <header className="vsl-top">
        <div className="vsl-brand">
          <Logo height={34} variant="full" />
          <a className="vsl-site" href="https://www.advatar.co.uk" target="_blank" rel="noopener noreferrer">
            www.advatar.co.uk
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 17 17 7M8 7h9v9" />
            </svg>
          </a>
        </div>
        <ThemeToggle size={28} />
      </header>

      {/* 1. The pitch */}
      <section className="vsl-hero">
        {editing ? (
          <>
            <RichEdit multiline={false} value={c.title} onChange={(v) => patch({ title: v })} label="Title" className="vsl-title-edit" />
            <div className="vsl-field vsl-mobile-title-field">
              <span>Title on phones (optional). Most people from Instagram see this one. Up to about 50 characters fits two big lines; leave empty to use the title above.</span>
              <RichEdit multiline={false} value={c.mobile_title} onChange={(v) => patch({ mobile_title: v })} label="Title on phones" />
              <PhoneFitNote value={c.mobile_title.trim() ? c.mobile_title : c.title} usingPhoneTitle={Boolean(c.mobile_title.trim())} />
            </div>
          </>
        ) : (
          c.title.trim() && (
            <FitTitle hasPhoneTitle={Boolean(c.mobile_title.trim())}>
              {c.mobile_title.trim() ? (
                <>
                  <span className="vsl-title-desktop">
                    <RichText value={c.title} />
                  </span>
                  <span className="vsl-title-phone">
                    <RichText value={c.mobile_title} />
                  </span>
                </>
              ) : (
                <RichText value={c.title} />
              )}
            </FitTitle>
          )
        )}
        {editing ? (
          <RichEdit value={c.subheading} onChange={(v) => patch({ subheading: v })} label="Subheading" className="vsl-sub-edit" />
        ) : (
          c.subheading.trim() && (
            <FitSub>
              <RichText value={c.subheading} />
            </FitSub>
          )
        )}

        {editing ? (
          <label className="vsl-field">
            <span>Video link (Cloudinary or Google Drive)</span>
            <input value={c.video_url} onChange={(e) => patch({ video_url: e.target.value })} placeholder="https://res.cloudinary.com/… or https://drive.google.com/file/d/…" />
            <LinkNote url={c.video_url} />
          </label>
        ) : null}
        <Media url={c.video_url} hero placeholder={editing ? "Paste the video link above to show it here." : null} />

        <div className="vsl-proof">
          {editing ? (
            <>
              <label className="vsl-check">
                <input type="checkbox" checked={c.show_stars} onChange={(e) => patch({ show_stars: e.target.checked })} /> Show the five stars
              </label>
              <label className="vsl-field">
                <span>Proof, next to the stars</span>
                <input value={c.proof_headline} onChange={(e) => patch({ proof_headline: e.target.value })} />
              </label>
              <label className="vsl-field">
                <span>Proof, the small line</span>
                <input value={c.proof_line} onChange={(e) => patch({ proof_line: e.target.value })} />
              </label>
            </>
          ) : (
            <>
              {(c.show_stars || c.proof_headline) && (
                <p className="vsl-proof-top">
                  {c.show_stars && (
                    <span className="vsl-stars" aria-label="Five stars">
                      ★★★★★
                    </span>
                  )}
                  {c.proof_headline && <strong>{c.proof_headline}</strong>}
                </p>
              )}
              {c.proof_line && <p className="vsl-proof-line">{c.proof_line}</p>}
            </>
          )}
        </div>
      </section>

      {/* 2. The form */}
      <section id={FORM_ID} className="vsl-form">
        <Edit editing={editing} as="h2" className="vsl-h2 vsl-center" value={c.form_heading} onChange={(v) => patch({ form_heading: v })} label="Heading above the form" />
        <EnquiryFlow embedded source="vsl" />
      </section>

      {/* 3. Logos */}
      {(editing || c.logos.length > 0) && (
        <section className="vsl-logos">
          <Edit editing={editing} as="h2" className="vsl-logos-head" value={c.logos_heading} onChange={(v) => patch({ logos_heading: v })} label="Heading above the logos" />
          {c.logos.length > 0 && <LogoStrip logos={c.logos} />}
          {editing && <LogoManager logos={c.logos} onChange={(logos) => patch({ logos })} />}
        </section>
      )}

      {/* 4. Case studies and testimonials */}
      {(editing || c.cases.length > 0) && (
        <section className="vsl-section">
          <Edit editing={editing} as="h2" className="vsl-h2 vsl-center" value={c.cases_heading} onChange={(v) => patch({ cases_heading: v })} label="Heading above the case studies" />
          {editing && (
            <div className="vsl-edit-row">
              <label className="vsl-field">
                <span>Text beside the button under each one</span>
                <input value={c.case_cta_text} onChange={(e) => patch({ case_cta_text: e.target.value })} />
              </label>
              <label className="vsl-field">
                <span>Button</span>
                <input value={c.case_cta_button} onChange={(e) => patch({ case_cta_button: e.target.value })} />
              </label>
            </div>
          )}
          <div className="vsl-cases">
            {c.cases.map((item, i) => (
              <CaseCard
                key={item.id}
                item={item}
                editing={editing}
                ctaText={c.case_cta_text}
                ctaButton={c.case_cta_button}
                onChange={(p) => patch({ cases: c.cases.map((x) => (x.id === item.id ? { ...x, ...p } : x)) })}
                onMove={(dir) => patch({ cases: move(c.cases, i, dir) })}
                onRemove={() => patch({ cases: c.cases.filter((x) => x.id !== item.id) })}
                first={i === 0}
                last={i === c.cases.length - 1}
              />
            ))}
          </div>
          {editing && (
            <div className="vsl-add">
              <button type="button" className="btn" onClick={() => patch({ cases: [...c.cases, blankCase("case_study")] })}>
                + Add a case study
              </button>
              <button type="button" className="btn" onClick={() => patch({ cases: [...c.cases, blankCase("testimonial")] })}>
                + Add a testimonial
              </button>
            </div>
          )}
        </section>
      )}

      {/* 5–7. Where to go next on the main website */}
      {(["next", "about", "work"] as const).map((key) => (
        <LinkBlock key={key} section={c[key]} editing={editing} onChange={(p) => patchSection(key, p)} />
      ))}

      {/* 8. Back to the form */}
      <section className="vsl-final">
        <Edit editing={editing} as="h2" className="vsl-h2" value={c.final_heading} onChange={(v) => patch({ final_heading: v })} label="Last heading" />
        {editing ? (
          <label className="vsl-field" style={{ maxWidth: 320, margin: "0 auto" }}>
            <span>Button</span>
            <input value={c.final_button} onChange={(e) => patch({ final_button: e.target.value })} />
          </label>
        ) : (
          <button type="button" className="vsl-btn" onClick={toForm}>
            {c.final_button || "Fill in the form"}
          </button>
        )}
      </section>
    </div>
  );
}

// =================================================================
// Pieces
// =================================================================

/**
 * The page's big title, as large as it can be on as few lines as
 * possible: two lines on a computer (64px down to 34px); on a phone the
 * fewest lines that still read as a headline (44px down to 26px). A
 * shorter phone title, if set, is the one measured on a phone.
 */
function FitTitle({ children, hasPhoneTitle }: { children: ReactNode; hasPhoneTitle: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      const phone = window.innerWidth < 720;
      const fits = (size: number, lines: number) => {
        el.style.fontSize = `${size}px`;
        const line = parseFloat(getComputedStyle(el).lineHeight) || size * 1.08;
        return el.getBoundingClientRect().height <= line * lines + 2;
      };
      // Always two lines: as large as fits. On a phone a long title
      // comes out small; a shorter "title on phones" keeps it big.
      const tries: [number, number, number][] = phone
        ? [[2, 44, 13], [3, 44, 13]]
        : [[2, 64, 30], [3, 64, 30]];
      for (const [lines, max, min] of tries) {
        for (let size = max; size >= min; size -= 1) if (fits(size, lines)) return;
      }
      el.style.fontSize = phone ? "26px" : "34px";
    };
    fit();
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fit();
      }
    };
    window.addEventListener("resize", onResize);
    // The page's font arrives after the first paint, and is a different width.
    document.fonts?.ready.then(fit).catch(() => undefined);
    return () => window.removeEventListener("resize", onResize);
  });
  return (
    <h1 ref={ref} className={`vsl-title ${hasPhoneTitle ? "has-phone-title" : ""}`}>
      {children}
    </h1>
  );
}

/**
 * While editing: how the title will sit on an iPhone, worked out live
 * by laying it out at the width of the narrowest common iPhone (375px,
 * less the page's margins) in the title's own font.
 */
function PhoneFitNote({ value, usingPhoneTitle }: { value: string; usingPhoneTitle: boolean }) {
  const [fit, setFit] = useState<{ lines: number; size: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () => {
      const h = document.createElement("h1");
      h.className = "vsl-title";
      Object.assign(h.style, { position: "absolute", visibility: "hidden", left: "0", top: "0", width: "343px", transform: "none", margin: "0", lineHeight: "1.12" });
      // Safe: richToHtml escapes everything but the formatting tags.
      h.innerHTML = richToHtml(value).replace(/<mark>/g, '<mark class="vsl-hl">');
      document.body.appendChild(h);
      let found: { lines: number; size: number } | null = null;
      for (const [lines, min] of [[2, 24], [3, 26], [4, 26]] as const) {
        for (let size = 44; size >= min && !found; size -= 1) {
          h.style.fontSize = `${size}px`;
          const line = parseFloat(getComputedStyle(h).lineHeight) || size * 1.12;
          if (h.getBoundingClientRect().height <= line * lines + 2) found = { lines, size };
        }
        if (found) break;
      }
      h.remove();
      if (alive) setFit(found ?? { lines: 5, size: 26 });
    };
    const t = window.setTimeout(run, 150);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [value]);
  if (!fit || !value.trim()) return null;
  const chars = richPlain(value).length;
  if (fit.lines === 2) {
    return (
      <span className="vsl-link-note is-good">
        ✓ On an iPhone {usingPhoneTitle ? "this" : "the title"} shows on two lines at {fit.size}px.
      </span>
    );
  }
  return (
    <span className="vsl-link-note is-problem">
      On an iPhone {usingPhoneTitle ? "this" : "the title"} needs {fit.lines} lines ({chars} characters).{" "}
      {usingPhoneTitle ? "Shorten it to about 50 characters for two lines." : "Add a phone title of about 40–50 characters here for two lines."}
    </span>
  );
}

/**
 * The subheading: on a phone, one line if it can be read on one line
 * (down to 12px); otherwise as it is, on two.
 */
function FitSub({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      el.style.whiteSpace = "";
      if (window.innerWidth >= 720) return;
      el.style.whiteSpace = "nowrap";
      for (let size = 17; size >= 12; size -= 0.5) {
        el.style.fontSize = `${size}px`;
        if (el.scrollWidth <= el.clientWidth + 1) return;
      }
      el.style.fontSize = "";
      el.style.whiteSpace = "";
    };
    fit();
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fit();
      }
    };
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(fit).catch(() => undefined);
    return () => window.removeEventListener("resize", onResize);
  });
  return (
    <p ref={ref} className="vsl-sub">
      {children}
    </p>
  );
}

/** A piece of text that turns into a box to type in while editing. */
function Edit({
  editing,
  as: Tag,
  value,
  onChange,
  label,
  className,
}: {
  editing: boolean;
  as: "h1" | "h2" | "h3" | "p";
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
}) {
  if (editing) {
    return <input aria-label={label} placeholder={label} className={`vsl-input ${className ?? ""}`} value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  if (!value.trim()) return null;
  return <Tag className={className}>{value}</Tag>;
}

/**
 * Under a media link while editing: what's wrong with it, or for a
 * Google Drive file the one thing that can't be checked from here.
 */
function LinkNote({ url, as = "media" }: { url: string; as?: "media" | "link" }) {
  const problem = mediaLinkProblem(url, as);
  if (problem) return <span className="vsl-link-note is-problem">{problem}</span>;
  if (/(^|\.)(drive|docs)\.google\.com\//i.test(url.replace(/^https:\/\//i, "")))
    return as === "media" ? (
      <span className="vsl-link-note">Make sure it’s shared as “Anyone with the link”, or visitors will see Drive’s “request access” page.</span>
    ) : null;
  return null;
}

/**
 * A photo or video at its own shape: never stretched, never boxed in
 * black. Videos play in the browser's own player (inline on a phone),
 * including Google Drive files, which fall back to Drive's preview
 * frame only if Google won't hand the file over. The hero video
 * autoplays muted, with a button to turn the sound on.
 */
function Media({
  url,
  show = "auto",
  hero = false,
  placeholder,
  onRatio,
}: {
  url: string;
  show?: VslMediaItem["show"];
  hero?: boolean;
  placeholder?: string | null;
  /** Told the media's width ÷ height once it's known (a gallery lays itself out by it). */
  onRatio?: (ratio: number) => void;
}) {
  const kind = mediaKind(url);
  if (!kind) return placeholder ? <div className="vsl-media vsl-media--empty">{placeholder}</div> : null;

  if (driveFileId(url)) {
    if (show === "photo") return <Photo src={driveThumbUrl(url, 2000)!} fallback={drivePreviewUrl(url)} onRatio={onRatio} />;
    return <Video sources={[driveStreamUrl(url)!]} poster={driveThumbUrl(url, 1280)} fallback={drivePreviewUrl(url)} hero={hero} onRatio={onRatio} />;
  }
  if (kind === "image") return <Photo src={url} fallback={null} onRatio={onRatio} />;

  const src = playerFor(null, url);
  if (!src) return null;
  if (src.kind === "native") {
    // Cloudinary's clean re-encoded copy first (see cloudinaryCleanUrl), the file as uploaded if that fails.
    const clean = cloudinaryCleanUrl(url);
    return <Video sources={clean ? [clean, src.src] : [src.src]} poster={cloudinaryPosterUrl(url)} fallback={null} hero={hero} onRatio={onRatio} />;
  }
  if (src.kind === "frame") return <Frame src={src.src} onRatio={onRatio} />;
  return (
    <a href={src.href} target="_blank" rel="noopener noreferrer" className="vsl-btn vsl-btn--quiet">
      Watch the video ↗
    </a>
  );
}

function Frame({ src, onRatio }: { src: string; onRatio?: (r: number) => void }) {
  // A framed player is always drawn 16:9.
  useEffect(() => {
    onRatio?.(16 / 9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  return (
    <iframe
      src={src}
      title="Video"
      loading="lazy"
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      className="vsl-media is-frame"
    />
  );
}

function Photo({ src, fallback, onRatio }: { src: string; fallback: string | null; onRatio?: (r: number) => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  const loaded = () => {
    const img = ref.current;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) onRatio?.(img.naturalWidth / img.naturalHeight);
  };
  // It may have failed, or loaded, before the page's script was running to hear it.
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
    else if (img?.complete) loaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  if (failed && fallback) return <Frame src={fallback} onRatio={onRatio} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="" className="vsl-media vsl-media--img" onLoad={loaded} onError={() => setFailed(true)} />;
}

function Video({
  sources,
  poster,
  fallback,
  hero,
  onRatio,
}: {
  /** Tried in order: the next one when one fails. */
  sources: string[];
  poster: string | null;
  fallback: string | null;
  hero: boolean;
  onRatio?: (r: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [which, setWhich] = useState(0);
  const src = sources[Math.min(which, sources.length - 1)];
  const failed = which >= sources.length;
  const fail = () => setWhich((w) => w + 1);
  const [muted, setMuted] = useState(hero);
  /**
   * The video's own width ÷ height, once known. The box is drawn at
   * exactly this shape: iPhones otherwise size it from a guess, then
   * fill the spare room by cropping the picture from its left edge,
   * which pushed everything in the video off to the right.
   */
  const [ratio, setRatio] = useState<number | null>(null);
  const measure = () => {
    const v = ref.current;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      setRatio(v.videoWidth / v.videoHeight);
      onRatio?.(v.videoWidth / v.videoHeight);
    }
  };

  // It may have failed (or loaded) before the page's script was running to hear it.
  useEffect(() => {
    if (ref.current?.error) fail();
    else measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  /**
   * The picture's true shape, from the still Cloudinary or Drive makes of
   * the full frame. Videos exported from some phone editors carry hidden
   * "show only this part" framing that iPhones obey and other browsers
   * ignore: the iPhone then reports a narrower video (1.65:1 instead of
   * 16:9) with the right-hand side trimmed off, so the middle of the
   * picture sits to the right. When the video reports a narrower shape
   * than its still, the box keeps the still's shape and the picture sits
   * where it belongs in it, so what's in the middle of the video is in
   * the middle of the box.
   */
  const [frame, setFrame] = useState<number | null>(null);
  useEffect(() => {
    if (!poster) return;
    let off = false;
    const img = new Image();
    img.onload = () => {
      if (!off && img.naturalWidth > 0 && img.naturalHeight > 0) setFrame(img.naturalWidth / img.naturalHeight);
    };
    img.src = poster;
    return () => {
      off = true;
    };
  }, [poster]);
  // Only when the iPhone has trimmed the width noticeably (2% or more).
  const trimmed = ratio !== null && frame !== null && ratio < frame * 0.98 && ratio > frame * 0.7 ? ratio / frame : null;

  // Autoplay is only allowed muted, and iOS wants the muted flag set on
  // the element itself before play() (React's `muted` prop isn't enough).
  useEffect(() => {
    const v = ref.current;
    if (!v || !hero) return;
    v.muted = true;
    v.defaultMuted = true;
    v.play().catch(() => undefined);
  }, [hero, src]);

  if (failed && fallback) return <Frame src={fallback} onRatio={onRatio} />;

  const soundOn = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.loop = false;
    v.currentTime = 0;
    v.play().catch(() => undefined);
    setMuted(false);
  };

  return (
    <div
      className={`vsl-video ${hero ? "is-hero" : ""} ${ratio !== null && ratio < 1 ? "is-portrait" : ""} ${trimmed ? "is-trimmed" : ""}`}
      style={trimmed ? { aspectRatio: String(frame) } : undefined}
    >
      <video
        key={src}
        ref={ref}
        src={src}
        poster={poster ?? undefined}
        className="vsl-media vsl-media--video"
        style={
          trimmed
            ? { aspectRatio: String(ratio), width: `${(trimmed * 100).toFixed(3)}%` }
            : { aspectRatio: ratio ? String(ratio) : hero ? "16 / 9" : undefined }
        }
        onLoadedMetadata={measure}
        onResize={measure}
        playsInline
        preload={hero ? "auto" : "metadata"}
        controls={!hero || !muted}
        autoPlay={hero}
        muted={hero}
        loop={hero && muted}
        onError={fail}
        onClick={hero && muted ? soundOn : undefined}
      />
      {hero && muted && (
        <button type="button" className="vsl-sound" onClick={soundOn}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 5 6 9H3v6h3l5 4V5z" />
            <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
          </svg>
          Tap to turn on sound
        </button>
      )}
    </div>
  );
}

/** The moving strip of logos. Doubled so it loops without a seam. */
function LogoStrip({ logos }: { logos: VslContent["logos"] }) {
  // Enough copies that the strip is always wider than the screen.
  const copies = Math.max(2, Math.ceil(12 / logos.length) * 2);
  const run = Array.from({ length: copies }, () => logos).flat();
  return (
    <div className="vsl-marquee" aria-label={logos.map((l) => l.name).filter(Boolean).join(", ")}>
      {/* --n: how many logos pass in one loop; the CSS gives each a fixed time (shorter on phones). */}
      <div className="vsl-marquee-track" style={{ ["--n" as string]: run.length / 2 }}>
        {run.map((l, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${l.id}-${i}`} src={l.url} alt={i < logos.length ? l.name : ""} aria-hidden={i >= logos.length} className="vsl-logo" loading="lazy" />
        ))}
      </div>
    </div>
  );
}

function LogoManager({ logos, onChange }: { logos: VslContent["logos"]; onChange: (l: VslContent["logos"]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const added: VslContent["logos"] = [];
    let i = 0;
    for (const file of Array.from(files)) {
      i++;
      setBusy(`Evening out ${i} of ${files.length}…`);
      try {
        const { dataUrl } = await evenOutLogo(file);
        const res = await uploadVslLogoAction(dataUrl);
        if (res.error || !res.url) {
          setError(`${file.name}: ${res.error ?? "didn’t upload"}`);
          continue;
        }
        added.push({ id: newId("logo"), name: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim(), url: res.url });
      } catch (e) {
        setError(`${file.name}: ${e instanceof Error ? plain(e) : "couldn’t be read"}`);
      }
    }
    setBusy(null);
    if (added.length) onChange([...logos, ...added]);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="vsl-logo-manager">
      <p className="vsl-hint">
        Upload any logo: PNG, JPG, SVG or WebP, on any background. Each one is turned into the same light shape at the same height, so the strip looks
        even. Transparent PNGs come out best.
      </p>
      <div className="vsl-logo-grid">
        {logos.map((l, i) => (
          <div key={l.id} className="vsl-logo-tile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.url} alt="" className="vsl-logo" />
            <input aria-label="Business name" value={l.name} placeholder="Business name" onChange={(e) => onChange(logos.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))} />
            <div className="vsl-tile-actions">
              <button type="button" onClick={() => onChange(move(logos, i, -1))} disabled={i === 0} aria-label="Move left">
                ←
              </button>
              <button type="button" onClick={() => onChange(move(logos, i, 1))} disabled={i === logos.length - 1} aria-label="Move right">
                →
              </button>
              <button type="button" onClick={() => onChange(logos.filter((x) => x.id !== l.id))} aria-label={`Remove ${l.name || "logo"}`}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={Boolean(busy)}>
        {busy ?? "+ Upload logos"}
      </button>
      {error && (
        <p role="alert" className="vsl-error">
          {error}
        </p>
      )}
    </div>
  );
}

function CaseCard({
  item,
  editing,
  ctaText,
  ctaButton,
  onChange,
  onMove,
  onRemove,
  first,
  last,
}: {
  item: VslCase;
  editing: boolean;
  ctaText: string;
  ctaButton: string;
  onChange: (p: Partial<VslCase>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  first: boolean;
  last: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  /** The photo/video showing is landscape: on a phone it takes the card's full width. */
  const [wide, setWide] = useState(false);
  const label = item.kind === "testimonial" ? "Testimonial" : "Case study";

  if (editing) {
    return (
      <article className="vsl-case is-editing">
        <div className="vsl-edit-row">
          <label className="vsl-field">
            <span>Type</span>
            <select value={item.kind} onChange={(e) => onChange({ kind: e.target.value as VslCase["kind"] })}>
              <option value="case_study">Case study</option>
              <option value="testimonial">Testimonial</option>
            </select>
          </label>
          <span style={{ flex: 1 }} />
          <div className="vsl-tile-actions">
            <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Move up">
              ↑
            </button>
            <button type="button" onClick={() => onMove(1)} disabled={last} aria-label="Move down">
              ↓
            </button>
            {confirm ? (
              <>
                <button type="button" onClick={onRemove}>
                  Yes, remove
                </button>
                <button type="button" onClick={() => setConfirm(false)}>
                  Keep
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirm(true)}>
                Remove
              </button>
            )}
          </div>
        </div>
        <div className="vsl-field">
          <span>{item.kind === "testimonial" ? "Headline (optional)" : "Title"}</span>
          <RichEdit multiline={false} value={item.title} onChange={(v) => onChange({ title: v })} label={item.kind === "testimonial" ? "Headline" : "Title"} />
        </div>
        <div className="vsl-field">
          <span>{item.kind === "testimonial" ? "What they said" : "The story and the results"}</span>
          <RichEdit value={item.body} onChange={(v) => onChange({ body: v })} label={item.kind === "testimonial" ? "What they said" : "The story and the results"} />
        </div>
        <div className="vsl-field">
          <span>{item.kind === "testimonial" ? "Who said it" : "Client"}</span>
          <RichEdit multiline={false} value={item.person} onChange={(v) => onChange({ person: v })} label="Sarah, owner of Mehfil" />
        </div>
        <MediaEditor items={item.media} onChange={(media) => onChange({ media })} />
      </article>
    );
  }

  const visuals = item.media.filter((m) => m.type === "media");
  const links = item.media.filter((m) => m.type === "link");
  return (
    <article className={`vsl-case ${visuals.length ? "has-media" : ""} ${wide ? "is-wide" : ""}`}>
      {/* Placed by the grid: on a phone the photos/videos take the left
          half with the heading and details beside them and the story
          underneath, full width; on a computer it's media left, text right. */}
      {visuals.length > 0 && (
        <div className="vsl-case-media">
          <Gallery items={visuals} onShape={setWide} />
        </div>
      )}
      <div className="vsl-case-head">
        <span className="vsl-kicker">{label}</span>
        {item.title && (
          <h3 className="vsl-h3">
            <RichText value={item.title} />
          </h3>
        )}
      </div>
      {item.body && (
        <div className="vsl-case-story">
          <CaseBody value={item.body} quote={item.kind === "testimonial"} />
        </div>
      )}
      {(item.person || links.length > 0) && (
        <div className="vsl-case-meta">
          {item.person && (
            <p className="vsl-person">
              <RichText value={item.person} />
            </p>
          )}
          {links.length > 0 && (
            <div className="vsl-case-links">
              {links.map((l) => (
                <LinkChip key={l.id} item={l} />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="vsl-case-cta">
        <span>{ctaText}</span>
        <button type="button" className="vsl-btn" onClick={toForm}>
          {ctaButton || "Get started"}
        </button>
      </div>
    </article>
  );
}

function LinkBlock({ section, editing, onChange }: { section: VslLinkSection; editing: boolean; onChange: (p: Partial<VslLinkSection>) => void }) {
  if (editing) {
    return (
      <section className="vsl-section vsl-link-block is-editing">
        <label className="vsl-field">
          <span>Heading</span>
          <input value={section.heading} onChange={(e) => onChange({ heading: e.target.value })} />
        </label>
        <div className="vsl-field">
          <span>Text</span>
          <RichEdit value={section.body} onChange={(v) => onChange({ body: v })} label="Text" />
        </div>
        <div className="vsl-edit-row">
          <label className="vsl-field">
            <span>Button</span>
            <input value={section.button} onChange={(e) => onChange({ button: e.target.value })} />
          </label>
          <label className="vsl-field" style={{ flex: 2 }}>
            <span>Button goes to</span>
            <input value={section.url} onChange={(e) => onChange({ url: e.target.value })} />
          </label>
        </div>
      </section>
    );
  }
  if (!section.heading && !section.body) return null;
  return (
    <section className="vsl-section vsl-link-block">
      {section.heading && <h2 className="vsl-h2">{section.heading}</h2>}
      {section.body && (
        <p className="vsl-body">
          <RichText value={section.body} />
        </p>
      )}
      {section.url && (
        <a href={section.url} target="_blank" rel="noopener" className="vsl-btn vsl-btn--quiet">
          {section.button || "Find out more"} →
        </a>
      )}
    </section>
  );
}

/**
 * A case study's photos and videos, one at a time: swipe, or use the
 * arrows or dots. Only the one showing is on the page, so moving on
 * stops a video that was playing, and each keeps its own shape. It
 * tells the card whether what's showing is landscape, so on a phone a
 * horizontal video can take the card's full width and a vertical one
 * sit beside the text.
 */
function Gallery({ items, onShape }: { items: VslMediaItem[]; onShape?: (wide: boolean) => void }) {
  const [at, setAt] = useState(0);
  const ratios = useRef(new Map<string, number>());
  const touch = useRef<{ x: number; y: number } | null>(null);
  const item = items[Math.min(at, items.length - 1)];

  // Coming back to one already seen: its shape is known straight away.
  useEffect(() => {
    const r = ratios.current.get(item.id);
    if (r) onShape?.(r > 1.05);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const go = (n: number) => setAt(Math.max(0, Math.min(items.length - 1, n)));
  const several = items.length > 1;

  return (
    <div
      className="vsl-gallery"
      aria-roledescription={several ? "gallery" : undefined}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start || !several) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) go(at + (dx < 0 ? 1 : -1));
      }}
    >
      <div key={item.id} className="vsl-gallery-stage" aria-label={several ? `${at + 1} of ${items.length}` : undefined}>
        <Media
          url={item.url}
          show={item.show}
          onRatio={(r) => {
            ratios.current.set(item.id, r);
            onShape?.(r > 1.05);
          }}
        />
      </div>
      {several && (
        <>
          <button type="button" className="vsl-gallery-arrow is-prev" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous">
            ‹
          </button>
          <button type="button" className="vsl-gallery-arrow is-next" onClick={() => go(at + 1)} disabled={at >= items.length - 1} aria-label="Next">
            ›
          </button>
          <div className="vsl-gallery-dots">
            {items.map((m, i) => (
              <button key={m.id} type="button" className={i === at ? "is-on" : undefined} aria-label={`Show ${i + 1} of ${items.length}`} onClick={() => go(i)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A case study's story, laid out to read: paragraphs with room between
 * them, lines starting "-" or "•" as a list with ticks and the figures
 * picked out, and "Label:" at the start of a paragraph in bold. A long
 * story is folded after a few lines, with Read more.
 */
function CaseBody({ value, quote }: { value: string; quote: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 4);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => watch.disconnect();
  }, [value, open]);
  return (
    <>
      <div ref={box} className={`vsl-story ${quote ? "is-quote" : ""} ${open ? "is-open" : ""} ${long && !open ? "is-folded" : ""}`}>
        <RichBlocks value={value} />
      </div>
      {(long || open) && (
        <button type="button" className="vsl-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Show less" : "Read more"}
        </button>
      )}
    </>
  );
}

function PlatformIcon({ id }: { id: PlatformId }) {
  const common = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (id) {
    case "instagram":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
          <path d="M14 3c.4 2.6 2.2 4.4 5 4.6" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common}>
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V21M6 11h8" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10.5V17M8 7.5v.01M12 17v-6.5M12 13.5c0-2 1.2-3 2.6-3S17 11.4 17 13.5V17" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M4 4l16 16M20 4L4 20" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </svg>
      );
  }
}

function LinkChip({ item }: { item: VslMediaItem }) {
  const p = linkPlatform(item.url);
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className={`vsl-chip is-${p.id}`}>
      <PlatformIcon id={p.id} />
      <span>{item.label.trim() || p.name}</span>
      <span aria-hidden>↗</span>
    </a>
  );
}

/** While editing: the case study's photos, videos and links, in order. */
function MediaEditor({ items, onChange }: { items: VslMediaItem[]; onChange: (m: VslMediaItem[]) => void }) {
  const set = (id: string, p: Partial<VslMediaItem>) => onChange(items.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const add = (type: VslMediaItem["type"]) => onChange([...items, { id: newId("m"), type, url: "", label: "", show: "auto" }]);
  const visuals = items.filter((m) => m.type === "media" && m.url.trim() && !mediaLinkProblem(m.url, "media"));
  return (
    <div className="vsl-media-editor">
      <span className="vsl-field-label">Photos, videos and links</span>
      {items.length === 0 && <p className="vsl-hint">None yet. Photos and videos show as a gallery; links show as buttons under the text.</p>}
      {items.map((m, i) => (
        <div key={m.id} className="vsl-media-row">
          <div className="vsl-edit-row">
            <span className={`vsl-media-type is-${m.type}`}>
              {m.type === "media" ? "Video or photo" : (
                <>
                  <PlatformIcon id={linkPlatform(m.url).id} /> Link
                </>
              )}
            </span>
            <span style={{ flex: 1 }} />
            <div className="vsl-tile-actions">
              <button type="button" onClick={() => onChange(move(items, i, -1))} disabled={i === 0} aria-label="Move up">
                ↑
              </button>
              <button type="button" onClick={() => onChange(move(items, i, 1))} disabled={i === items.length - 1} aria-label="Move down">
                ↓
              </button>
              <button type="button" onClick={() => onChange(items.filter((x) => x.id !== m.id))}>
                Remove
              </button>
            </div>
          </div>
          <label className="vsl-field">
            <span className="sr-only">{m.type === "media" ? "Video or photo link" : "Link"}</span>
            <input
              value={m.url}
              onChange={(e) => set(m.id, { url: e.target.value })}
              placeholder={
                m.type === "media"
                  ? "Cloudinary or Google Drive link (or a YouTube video)"
                  : "https://www.instagram.com/… , TikTok, YouTube or a website"
              }
            />
            <LinkNote url={m.url} as={m.type} />
          </label>
          {m.type === "media" && driveFileId(m.url) && (
            <label className="vsl-field">
              <span>This Google Drive file is a</span>
              <select value={m.show === "photo" ? "photo" : "video"} onChange={(e) => set(m.id, { show: e.target.value as VslMediaItem["show"] })}>
                <option value="video">Video</option>
                <option value="photo">Photo</option>
              </select>
            </label>
          )}
          {m.type === "link" && (
            <label className="vsl-field">
              <span className="sr-only">Button text</span>
              <input
                value={m.label}
                onChange={(e) => set(m.id, { label: e.target.value })}
                placeholder={`Button text (optional), e.g. “@${"theirbrand"} on ${linkPlatform(m.url).name}”`}
              />
            </label>
          )}
        </div>
      ))}
      <div className="vsl-add" style={{ justifyContent: "flex-start", marginTop: 6 }}>
        <button type="button" className="btn" onClick={() => add("media")}>
          + Add a video or photo
        </button>
        <button type="button" className="btn" onClick={() => add("link")}>
          + Add a link
        </button>
      </div>
      {visuals.length > 0 && (
        <div className="vsl-media-preview">
          <span className="vsl-field-label">How the photos and videos will show</span>
          <Gallery items={visuals} />
        </div>
      )}
    </div>
  );
}

function blankCase(kind: VslCase["kind"]): VslCase {
  return { id: newId("case"), kind, title: "", body: "", person: "", media: [] };
}

function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

