"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { TalkPanel } from "./TalkPanel";

/** The microphone on every page, for the CEO (0098). The list stays as it was if it's closed and opened again. */
export function TalkButton() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const path = usePathname();

  // Following a link from an answer closes it, so the page can be seen.
  const was = useRef(path);
  useEffect(() => {
    if (was.current !== path) setOpen(false);
    was.current = path;
  }, [path]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="vc-fab"
        hidden={open}
        aria-label="Talk to the CRM"
        title="Talk to the CRM"
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <Mic />
      </button>
      {used && (
        <TalkPanel
          open={open}
          onClose={() => {
            setOpen(false);
            setTimeout(() => button.current?.focus(), 0);
          }}
        />
      )}
    </>
  );
}

export const Mic = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </svg>
);
