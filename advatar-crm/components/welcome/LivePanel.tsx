"use client";

import Link from "next/link";
import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { shortDate } from "@/lib/system-format";
import type { LiveMoment } from "@/lib/welcome/load";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

/** A client's live moments, for their client lead (0093): reply within the hour, a clear yes or no the same day. */
export function LivePanel({ moments, canAnswer }: { moments: LiveMoment[]; canAnswer: boolean }) {
  return (
    <>
      {moments.map((m) => (
        <Moment key={m.id} m={m} canAnswer={canAnswer} />
      ))}
    </>
  );
}

function Moment({ m, canAnswer }: { m: LiveMoment; canAnswer: boolean }) {
  const { call, busy, error } = useSystem();
  const [saying, setSaying] = useState<"yes" | "no" | null>(null);
  const [note, setNote] = useState("");
  const [day, setDay] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(Date.now() + 86400000)));
  const answer = (p_answer: string) => call("live_moment_answer", { p_id: m.id, p_answer, p_note: note || null, p_day: p_answer === "yes" ? day : null });
  return (
    <section className="card card-pad-sm lv-team" data-answer={m.answer ?? "waiting"} aria-label="Something's happening">
      <h2 className="cw-h">{m.answer ? `We said ${m.answer}` : "Something's happening now"}</h2>
      <p className="cw-sub">
        Sent {shortDate(m.created_at)} at {clock(m.created_at)}
        {!m.answer && (m.replied_at ? " · you've replied, they still need a yes or no today" : " · reply within the hour")}
      </p>
      <p className="lv-what">{m.what}</p>
      {(m.when_text || m.where_text) && <p className="sl-hint">{[m.when_text && `When: ${m.when_text}`, m.where_text && `Where: ${m.where_text}`].filter(Boolean).join(" · ")}</p>}
      {m.note && <p className="lv-note">We said: {m.note}</p>}
      {m.video_id && (
        <Link className="btn" href={`/app/packs/video/${m.video_id}`}>
          Open the video, it&rsquo;s first in the queue
        </Link>
      )}
      {!m.answer && canAnswer && !saying && (
        <div className="sl-row">
          <button type="button" className="btn btn-primary" onClick={() => setSaying("yes")}>
            Yes, let&rsquo;s do it
          </button>
          <button type="button" className="btn" onClick={() => setSaying("no")}>
            Not this one
          </button>
          {!m.replied_at && (
            <button type="button" className="btn" disabled={busy} onClick={() => answer("seen")}>
              Tell them we&rsquo;ve seen it
            </button>
          )}
        </div>
      )}
      {saying && !m.answer && (
        <form
          className="sy-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await answer(saying)) setSaying(null);
          }}
        >
          <label>
            <span>{saying === "yes" ? "What happens next (they'll read this)" : "Why not, in a line (they'll read this)"}</span>
            <textarea rows={2} maxLength={600} value={note} required={saying === "no"} autoFocus onChange={(e) => setNote(e.target.value)} />
          </label>
          {saying === "yes" && (
            <label>
              <span>Goes out on</span>
              <input type="date" value={day} required onChange={(e) => setDay(e.target.value)} />
            </label>
          )}
          <div className="sl-row">
            <button type="submit" className="btn btn-primary" disabled={busy || (saying === "no" && note.trim().length < 3)}>
              {busy ? "Sending…" : saying === "yes" ? "Say yes and put it first" : "Say no"}
            </button>
            <button type="button" className="sy-linkbtn" onClick={() => setSaying(null)}>
              Back
            </button>
          </div>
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
