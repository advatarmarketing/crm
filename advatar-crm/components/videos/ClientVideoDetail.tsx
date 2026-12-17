"use client";

import { BOX_LABEL, prettyDay, type BoxState } from "@/lib/videos";
import type { BoardCut, BoardThumb, BoardVideo } from "@/lib/portal-video-board";
import { ClientVideoReview, type ReviewMode } from "./ClientVideoReview";

/**
 * One video, opened from the client's boxes: the same layout as the
 * team's view, with only what the client should see.
 *
 *   - Its status, pillar, date and month, the steps it goes through,
 *     and one line on what happens next, in the client's words.
 *   - The script, only while the video is still being planned. Once
 *     it's filmed (or posted) the video speaks for itself.
 *   - The player once the team has shared it (posted videos always are).
 *   - Feedback only as their package allows (ClientVideoReview):
 *     none: nothing to do; approve: one button; full: notes and changes.
 *
 * Never shown: the team's own feedback, filming and editing guides,
 * anything to edit.
 */

type StepState = "done" | "now" | "todo" | "alert";

const SCRIPT: { key: "description" | "hook" | "body" | "cta"; label: string }[] = [
  { key: "description", label: "What it is" },
  { key: "hook", label: "Hook" },
  { key: "body", label: "The main part" },
  { key: "cta", label: "Call to action" },
];

const postedDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });

export function ClientVideoDetail({
  video,
  number,
  monthLabel,
  backLabel,
  state,
  cut,
  thumb,
  mode,
  today,
  onClose,
  onPrev,
  onNext,
}: {
  video: BoardVideo;
  number: number | null;
  monthLabel: string | null;
  backLabel: string;
  state: BoxState;
  cut: BoardCut | null;
  thumb: BoardThumb | null;
  mode: ReviewMode;
  today: string;
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}) {
  const name = number ? `Video ${number}` : "Video";
  const posted = Boolean(video.postedAt);
  const scripted = Boolean(video.hook?.trim() || video.body?.trim());
  const watchable = Boolean(cut);
  const reviews = mode !== "none";
  const decision = cut?.decision ?? null;
  const when = video.publishOn ? prettyDay(video.publishOn) : null;
  // The script is for planning: shown until the video is made or posted.
  const showScript = !posted && !video.made;

  const next = posted
    ? "It’s live on your social media."
    : watchable
      ? !reviews
        ? `Ready. Nothing for you to do: we’ll post it for you${when ? ` on ${when}` : ""}.`
        : decision === "approved"
          ? `You approved it. We’ll post it${when ? ` on ${when}` : " soon"}.`
          : decision === "changes_requested"
            ? "Your changes are with the team. You’ll get a notification when the new version is ready."
            : mode === "approve"
              ? "Ready for you. Watch it, then approve it below."
              : "Ready for you. Watch it, then approve it or tell us what to change."
      : video.made
        ? `It’s filmed and being edited. You’ll get a notification when it’s ready${reviews ? " to watch" : ""}.`
        : scripted
          ? "The script is ready. Filming is next."
          : "Planned. The script is being written.";

  const steps: { label: string; state: StepState }[] = [
    { label: "Script", state: scripted || video.made || posted ? "done" : "now" },
    { label: "Video", state: watchable || posted ? "done" : scripted || video.made ? "now" : "todo" },
    ...(reviews
      ? [
          {
            label: decision === "changes_requested" ? "Your changes" : "Your review",
            state: (posted || decision === "approved"
              ? "done"
              : decision === "changes_requested"
                ? "alert"
                : watchable
                  ? "now"
                  : "todo") as StepState,
          },
        ]
      : []),
    { label: "Posted", state: posted ? "done" : watchable && (!reviews || decision === "approved") ? "now" : "todo" },
  ];

  const meta = [posted ? `Posted ${prettyDay(postedDay(video.postedAt!))}` : when ? `${video.publishOn! < today ? "Went out" : "Goes out"} ${when}` : null, video.pillar]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className={`vd vbox--${state} fade-in`} data-testid="client-video" data-video-id={video.id}>
      <nav className="vd-nav">
        <button type="button" className="back-link" onClick={onClose}>
          ← {backLabel}
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={onPrev ?? undefined} disabled={!onPrev} aria-label="Previous video">
          ←
        </button>
        <button type="button" className="btn" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next video">
          →
        </button>
      </nav>

      <header className="vd-hero">
        <div className="vd-hero-top">
          <span className="vd-number">{name}</span>
          <span className="vd-state" data-testid="client-video-state">
            <span className="vbox-dot" aria-hidden />
            {BOX_LABEL[state]}
          </span>
        </div>
        <h2 className="vd-title">{video.title?.trim() || (video.pillar?.trim() ? `${video.pillar.trim()} video` : "Title coming soon")}</h2>

        <dl className="vd-meta vd-meta-read">
          <div>
            <dt className="vm-label">Content pillar</dt>
            <dd>{video.pillar?.trim() || "Not chosen yet"}</dd>
          </div>
          <div>
            <dt className="vm-label">{posted ? "Posted" : "Goes out"}</dt>
            <dd>{posted ? prettyDay(postedDay(video.postedAt!)) : when ?? "Date coming soon"}</dd>
          </div>
          {monthLabel && (
            <div>
              <dt className="vm-label">Month</dt>
              <dd>{monthLabel}</dd>
            </div>
          )}
        </dl>

        <ol className="vd-steps" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s.label} className={`is-${s.state}`} aria-current={s.state === "now" || s.state === "alert" ? "step" : undefined}>
              <span aria-hidden>{s.state === "done" ? "✓" : i + 1}</span>
              {s.label}
            </li>
          ))}
        </ol>

        <p className="vd-next" role="status" data-testid="client-video-next">
          <strong>Next:</strong> {next}
        </p>
      </header>

      {cut ? (
        <div className="vd-client-cut" data-testid="client-video-cut">
          <ClientVideoReview
            anchorId={`open-${video.id}`}
            title={video.title?.trim() || name}
            kind={cut.kind}
            meta={meta || null}
            url={cut.url}
            streamUrl={cut.streamUrl}
            aspect={video.aspect}
            submissionId={cut.submissionId}
            version={cut.version}
            decision={cut.decision}
            mode={mode}
            posted={posted}
            roundsLeft={cut.roundsLeft}
            notes={cut.notes}
            hideHeading
          />
          {thumb && (
            <section className="card card-pad vd-card" aria-label="Thumbnail">
              <h3 className="vm-sub">Thumbnail</h3>
              <div className="vd-thumb-has vd-thumb-inline">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb.url} alt={`Thumbnail for ${name}`} className="vd-thumb-img" />
                <div className="vd-thumb-actions">
                  <a className="btn" href={thumb.url} download={thumb.name ?? undefined} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                    Download
                  </a>
                </div>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className={showScript ? "vd-cols" : "vd-cols vd-cols-one"}>
          <section className="card card-pad vd-card" aria-label="The video">
            <h3 className="vm-sub">The video</h3>
            <div className="vd-empty" data-testid="client-video-empty">
              <span className="vd-empty-icon" aria-hidden>
                ▶
              </span>
              <p>
                {posted
                  ? "It’s live on your social media."
                  : video.made
                    ? "Being edited. You’ll get a notification when it’s ready."
                    : "Not filmed yet. It’ll appear here once it’s made."}
              </p>
            </div>
          </section>

          {showScript && (
            <section className="card card-pad vd-card" aria-label="The script" data-testid="client-video-script">
              <h3 className="vm-sub">The script</h3>
              {SCRIPT.some((f) => video[f.key]?.trim()) ? (
                <dl className="vd-script">
                  {video.videoType?.trim() && (
                    <div>
                      <dt className="vm-label">Type of video</dt>
                      <dd>{video.videoType.trim()}</dd>
                    </div>
                  )}
                  {SCRIPT.filter((f) => video[f.key]?.trim()).map((f) => (
                    <div key={f.key}>
                      <dt className="vm-label">{f.label}</dt>
                      <dd>{video[f.key]!.trim()}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="vm-hint" style={{ margin: 0 }}>
                  The script is being written. It’ll show here when it’s ready.
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </article>
  );
}
