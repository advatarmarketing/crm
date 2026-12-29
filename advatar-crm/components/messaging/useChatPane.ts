"use client";

import { useRef, useState } from "react";

const PHONE = "(max-width: 760px)";

/**
 * On a phone the names and the chat can't both fit, so pressing a name
 * swaps the list for that person's chat, and Back swaps it back to where
 * you were. On a computer both stay on screen and this only marks which
 * was pressed (.dm-layout and .chat in globals.css).
 */
export function useChatPane() {
  const [open, setOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const was = useRef(0);

  const phone = () => window.matchMedia(PHONE).matches;
  // Two frames: one for React to swap the panes, one for the page to settle.
  const after = (go: () => void) => requestAnimationFrame(() => requestAnimationFrame(go));

  return {
    open,
    top,
    show() {
      if (phone() && !open) was.current = window.scrollY;
      setOpen(true);
      if (phone()) after(() => top.current?.scrollIntoView({ block: "start" }));
    },
    back() {
      setOpen(false);
      after(() => window.scrollTo({ top: was.current }));
    },
  };
}
