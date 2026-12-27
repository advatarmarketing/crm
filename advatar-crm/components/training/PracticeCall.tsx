"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { practiceFinishAction, practiceSayAction } from "@/app/app/journey/sales/actions";
import { PASS, PRACTICE_NAME, type PracticeRun } from "@/lib/training/types";
import { ScoreCard } from "./ScoreCard";

// Chrome, Edge and Safari can listen; the types aren't in TypeScript yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Listener = any;
const NO_NET = "No connection. Check your internet and try again.";

/** A practice call, typed or out loud. The other side is a computer, and it says so. */
export function PracticeCall({ run: first, testTitle, mine }: { run: PracticeRun; testTitle: string | null; /** Their own call: the CEO can read someone else's, not carry it on. */ mine: boolean }) {
  const [run, setRun] = useState(first);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "say" | "score">("");
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [loud, setLoud] = useState(false);
  const [listening, setListening] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  const [canHear, setCanHear] = useState(false);
  const ear = useRef<Listener>(null);
  const end = useRef<HTMLDivElement>(null);
  const done = Boolean(run.finished_at);

  useEffect(() => {
    setCanTalk("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
    setCanHear("speechSynthesis" in window);
    return () => {
      ear.current?.abort?.();
      window.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => {
    if (!done && run.lines.length > 1) end.current?.scrollIntoView({ block: "nearest" });
  }, [run.lines.length, done, busy]);

  const speak = useCallback((t: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "en-GB";
    window.speechSynthesis.speak(u);
  }, []);

  async function say(words: string) {
    const t = words.trim();
    if (!t || busy) return;
    setBusy("say");
    setError(null);
    const before = run.lines;
    setRun({ ...run, lines: [...before, { us: true, t }] });
    setText("");
    const r = await practiceSayAction(run.id, t).catch(() => ({ error: NO_NET, lines: undefined, ended: false }));
    setBusy("");
    if (!r.lines) {
      // Nothing is lost: their words go back in the box.
      setRun({ ...run, lines: before });
      setText(t);
      return setError(r.error);
    }
    setRun({ ...run, lines: r.lines });
    if (r.ended) setOver(true);
    if (loud) speak(r.lines[r.lines.length - 1].t);
  }

  function listen() {
    if (listening) return ear.current?.stop();
    window.speechSynthesis?.cancel();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const l = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)();
    l.lang = "en-GB";
    l.continuous = true;
    l.interimResults = true;
    const had = text.trim();
    l.onresult = (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => setText([had, Array.from(e.results).map((x) => x[0].transcript.trim()).join(" ")].filter(Boolean).join(" ").slice(0, 1200));
    l.onerror = (e: { error: string }) => {
      if (e.error === "not-allowed") setError("Your browser is blocking the microphone. Allow it, or type instead.");
    };
    l.onend = () => setListening(false);
    ear.current = l;
    setLoud(canHear);
    setListening(true);
    setError(null);
    l.start();
  }

  async function finish() {
    ear.current?.abort?.();
    setBusy("score");
    setError(null);
    const r = await practiceFinishAction(run.id).catch(() => ({ error: NO_NET, run: undefined }));
    setBusy("");
    if (r.run) {
      setRun(r.run);
      window.scrollTo({ top: 0 });
    } else setError(r.error);
  }

  return (
    <div className="sl-call tr-call">
      <p>
        <Link href="/app/journey/sales?tab=practice">← Practice</Link>
      </p>
      <h1 className="page-title">{run.client_name}</h1>
      <p className="tr-tag">
        <span className="pill pill-info">{testTitle ?? "Practice"}</span> {PRACTICE_NAME[run.kind]}. This is a computer, not a real client.
      </p>
      {done && run.score !== null && run.points && (
        <>
          <ScoreCard score={run.score} points={run.points} good={run.good} goodQuote={run.good_quote} fix={run.fix} fixQuote={run.fix_quote} />
          {testTitle && <p className={run.score >= PASS ? "tr-ok" : "tr-focus"}>{run.score >= PASS ? "That counts as a pass." : `A pass is ${PASS} out of 10. Go over the weak parts, then try again.`}</p>}
          <p className="sl-row">
            <Link className="btn btn-primary" href="/app/journey/sales">
              Back to your training
            </Link>
          </p>
          <h2 className="tr-h">The call</h2>
        </>
      )}
      <ol className="tr-talk" aria-live="polite">
        {run.lines.map((l, i) => (
          <li key={i} data-us={l.us || undefined}>
            <small>{l.us ? (mine ? "You" : "Them") : run.client_name.split(/[ ,]/)[0]}</small>
            {l.t}
          </li>
        ))}
        {busy === "say" && (
          <li className="tr-dots" aria-label="They're thinking">
            <i /> <i /> <i />
          </li>
        )}
      </ol>
      {!done && mine && (
        <>
          <div ref={end} />
          {over && <p className="tr-focus">They&rsquo;ve hung up. See how you did.</p>}
          {error && <p className="sy-error" role="alert">{error}</p>}
          <form
            className="tr-say"
            onSubmit={(e) => {
              e.preventDefault();
              ear.current?.stop?.();
              void say(text);
            }}
          >
            {!over && (
              <textarea
                rows={2}
                value={text}
                maxLength={1200}
                aria-label="What you say"
                placeholder={listening ? "Listening…" : "What you say"}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ear.current?.stop?.();
                    void say(text);
                  }
                }}
              />
            )}
            <div className="sl-row">
              {!over && (
                <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !text.trim()}>
                  Say it
                </button>
              )}
              {!over && canTalk && (
                <button type="button" className="btn" data-on={listening || undefined} onClick={listen} disabled={Boolean(busy)}>
                  {listening ? "Stop listening" : "Talk"}
                </button>
              )}
              {canHear && (
                <label className="tr-check">
                  <input type="checkbox" checked={loud} onChange={(e) => setLoud(e.target.checked)} /> <span>Hear them</span>
                </label>
              )}
              <button type="button" className={over ? "btn btn-primary" : "sy-linkbtn"} disabled={Boolean(busy) || run.lines.filter((l) => l.us).length < 3} onClick={finish}>
                {busy === "score" ? "Scoring…" : "Finish and see my score"}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
