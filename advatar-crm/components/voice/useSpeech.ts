"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The phone or browser's own speech-to-text. Nothing is recorded or kept by the CRM. Not every
 * browser has it, so the text box is always there as well.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;

export function useSpeech(onWords: (words: string) => void) {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const [hearing, setHearing] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Rec>(null);
  const want = useRef(false);
  const half = useRef("");
  const say = useRef(onWords);
  say.current = onWords;

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    // On an iPhone, the app opened from the home screen has the feature but it never hears anything.
    const homeScreen = Boolean(w.navigator.standalone);
    setCan(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition) && !homeScreen);
    return () => {
      want.current = false;
      rec.current?.abort?.();
    };
  }, []);

  const start = useCallback(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Speech) return;
    setProblem(null);
    want.current = true;
    const listen = () => {
      const r: Rec = new Speech();
      rec.current = r;
      r.lang = "en-GB";
      r.interimResults = true;
      // Android repeats itself in one long listen, so it's one sentence at a time and starts again.
      r.continuous = !/android/i.test(navigator.userAgent);
      let kept = 0;
      r.onresult = (e: Rec) => {
        let now = "";
        for (let i = kept; i < e.results.length; i++) {
          const t = e.results[i][0].transcript as string;
          if (e.results[i].isFinal) {
            say.current(t.trim());
            kept = i + 1;
          } else now += t;
        }
        half.current = now.trim();
        setHearing(half.current);
      };
      r.onerror = (e: Rec) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        want.current = false;
        setProblem(
          e.error === "not-allowed" || e.error === "service-not-allowed"
            ? "The microphone is switched off for this site. Allow it in your browser's settings, or type below."
            : e.error === "network"
              ? "No connection, so it can't listen. Type below, or try again when you're back."
              : "It couldn't hear you. Try again, or type below."
        );
      };
      r.onend = () => {
        // Whatever was still being worked out when it stopped is kept, not lost.
        if (half.current) say.current(half.current);
        half.current = "";
        setHearing("");
        if (want.current) {
          try {
            listen();
          } catch {
            want.current = false;
            setOn(false);
          }
        } else setOn(false);
      };
      r.start();
    };
    try {
      listen();
      setOn(true);
    } catch {
      want.current = false;
      setProblem("It couldn't start listening. Type below instead.");
    }
  }, []);

  const stop = useCallback(() => {
    want.current = false;
    rec.current?.stop?.();
  }, []);

  return { can, on, hearing, problem, start, stop };
}
