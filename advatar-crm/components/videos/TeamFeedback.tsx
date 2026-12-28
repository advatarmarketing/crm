"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatTimecode, parseTimecode, type UploadEntry } from "@/lib/uploads";

/**
 * "Feedback for the team" on a video: the CEO, operations or staff
 * telling whoever made the video what to change, and the videographer
 * answering. Team only: the client never sees this thread (the
 * 'team' audience of submission_feedback, 0028).
 *
 * Each note from the team is also turned into tick-boxes on "Changes to
 * make" by the database, and whoever made the video is notified, with
 * a link straight back here (0065). A videographer's answer notifies
 * the CEO and the team, and doesn't become a change to make.
 */

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function TeamFeedback({
  upload,
  side,
  onPlayAt,
  onReload,
}: {
  upload: UploadEntry;
  /** "team": the CEO, operations or staff giving feedback. "maker": the videographer answering. */
  side: "team" | "maker" | "view";
  onPlayAt?: (seconds: number) => void;
  onReload: () => Promise<void> | void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [me, setMe] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null));
  }, [supabase]);

  const notes = upload.notes.filter((n) => n.audience === "team");

  // Who made it: whoever added each version, else whoever started it.
  const makers = useMemo(() => {
    const names = new Map<string, string>();
    for (const v of upload.versions) if (v.submitted_by && v.submittedByName) names.set(v.submitted_by, v.submittedByName);
    if (names.size === 0 && upload.created_by && upload.personName) names.set(upload.created_by, upload.personName);
    if (me) names.delete(me);
    return Array.from(names.values());
  }, [upload, me]);
  const to = makers.length === 0 ? "whoever uploaded it" : makers.length === 1 ? makers[0] : `${makers.slice(0, -1).join(", ")} and ${makers[makers.length - 1]}`;
  const first = makers.length === 1 ? makers[0].split(/\s+/)[0] : null;

  async function send() {
    if (busy) return;
    const text = body.trim();
    if (!text) return;
    const seconds = at.trim() ? parseTimecode(at.trim()) : null;
    if (at.trim() && seconds === null) return setError("Write the time like 0:12 or 1:05, or leave it empty.");
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.from("submission_feedback").insert({
      submission_id: upload.id,
      version: upload.current_version,
      body: text.slice(0, 4000),
      audience: "team",
      timecode_seconds: seconds,
      author_id: me,
    } as never);
    setBusy(false);
    if (e) {
      return setError(
        /row-level security/i.test(e.message)
          ? side === "maker"
            ? "Answering isn’t switched on yet: database update 0065 still needs running."
            : "You can’t give feedback on this video."
          : e.message
      );
    }
    setBody("");
    setAt("");
    setSent(side === "maker" ? "Sent. The CEO and the team are told." : `Sent to ${to}. Each point is on the changes to make.`);
    await onReload();
  }

  return (
    <section className="card card-pad vd-card vd-feedback" aria-labelledby={`fb-${upload.id}`}>
      <h3 className="vm-sub" id={`fb-${upload.id}`}>
        {side === "maker" ? "Feedback from the team" : "Feedback for the team"}
      </h3>
      <p className="vm-hint" style={{ marginTop: 0 }}>
        {side === "team"
          ? `Goes to ${to}, who made this video, and each point is added to the changes to make. Only the team sees it, never the client.`
          : side === "maker"
            ? "What the CEO and the team think of this video. Answer here and they’re told. The client never sees this."
            : "Only the team sees this, never the client."}
      </p>

      {notes.length === 0 ? (
        <p className="vm-hint">No feedback yet.</p>
      ) : (
        <ul className="vd-fb-list">
          {notes.map((n) => (
            <li key={n.id} className={n.authorId && n.authorId === me ? "is-mine" : undefined}>
              <p>
                {n.timecode_seconds !== null &&
                  (onPlayAt ? (
                    <button type="button" className="pill pill-accent vd-time" title="Jump to this moment" onClick={() => onPlayAt(n.timecode_seconds!)}>
                      {formatTimecode(n.timecode_seconds)}
                    </button>
                  ) : (
                    <span className="pill vd-time">{formatTimecode(n.timecode_seconds)}</span>
                  ))}
                {n.body}
              </p>
              <span className="vm-hint">
                {n.authorName ?? "Someone"} · {when(n.created_at)}
                {n.version ? ` · on version ${n.version}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      {side !== "view" && (
        <form
          className="vd-fb-form"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label>
            <span className="vm-label">{side === "maker" ? "Your answer" : first ? `Your feedback for ${first}` : "Your feedback"}</span>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setSent(null);
              }}
              placeholder={side === "maker" ? "e.g. Done, the colour is fixed in version 2" : "e.g. Tighten the first 3 seconds\nThe captions cover his face at 0:12"}
              maxLength={4000}
            />
          </label>
          <div className="vd-fb-row">
            <label className="vd-fb-at">
              <span className="vm-label">At (optional)</span>
              <input value={at} onChange={(e) => setAt(e.target.value)} placeholder="0:12" inputMode="numeric" />
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy || !body.trim()}>
              {busy ? "Sending…" : side === "maker" ? "Send answer" : first ? `Send to ${first}` : "Send feedback"}
            </button>
          </div>
          {side === "team" && <p className="vm-hint">One point per line: each line becomes its own tick-box.</p>}
        </form>
      )}
      {sent && (
        <p className="vd-email-done" role="status">
          ✓ {sent}
        </p>
      )}
      {error && (
        <p className="vm-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
