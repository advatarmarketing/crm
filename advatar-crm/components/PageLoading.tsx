"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";

/** Say this just before opening a page in a way this can't see for itself. */
export const LOADING = "page:loading";

/** The screen goes soft, with a ring turning around our logo. Waits a moment first, so quick pages never flash. */
export function LoadingVeil() {
  return createPortal(
    <div className="veil" role="status" aria-label="Loading">
      <span className="veil-ring" />
      <span className="veil-mark" />
    </div>,
    document.body
  );
}

/** However slow it is, never keep somebody locked out of the page they have. */
const GIVE_UP_MS = 20000;

/**
 * Shows the veil while another page is on its way, whatever asked for it:
 * a link, a button, a pop-up. It listens for Next asking the server for a
 * page. Quiet refreshes of the page you're already on, and pages fetched
 * early in case you want them, don't count.
 */
function Watch() {
  const [on, setOn] = useState(false);
  const turn = useRef(0);
  const here = `${usePathname()}?${useSearchParams()}`;

  // We've arrived.
  useEffect(() => {
    turn.current++;
    setOn(false);
  }, [here]);

  useEffect(() => {
    let timer = 0;
    const stop = (mine: number) => mine === turn.current && setOn(false);
    const start = () => {
      const mine = ++turn.current;
      // On its own turn: said here, React holds it back until the new page is ready, which is too late.
      window.setTimeout(() => mine === turn.current && setOn(true), 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => stop(mine), GIVE_UP_MS);
      return mine;
    };

    const real = window.fetch;
    const watched: typeof fetch = (input, init) => {
      const asked = real(input, init);
      try {
        const h = new Headers(init?.headers);
        if (h.get("RSC") !== "1" || h.get("Next-Router-Prefetch")) return asked;
        const to = new URL(input instanceof Request ? input.url : String(input), window.location.href);
        to.searchParams.delete("_rsc");
        if (to.pathname === window.location.pathname && to.searchParams.toString() === new URLSearchParams(window.location.search).toString()) return asked;
        const mine = start();
        // Arriving turns it off. This is for when we end up where we already were, or it fails.
        asked
          .then((r) => r.clone().arrayBuffer())
          .then(() => window.setTimeout(() => stop(mine), 1500), () => stop(mine));
      } catch {
        /* never get in the way of the page itself */
      }
      return asked;
    };
    window.fetch = watched;

    const back = (e: PageTransitionEvent) => e.persisted && setOn(false);
    window.addEventListener(LOADING, start);
    window.addEventListener("pageshow", back);
    return () => {
      if (window.fetch === watched) window.fetch = real;
      window.clearTimeout(timer);
      window.removeEventListener(LOADING, start);
      window.removeEventListener("pageshow", back);
    };
  }, []);

  // The opening screen (public/sw.js), ready for next time, on every phone and computer.
  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);

  return on ? <LoadingVeil /> : null;
}

export function PageLoading() {
  return (
    <Suspense fallback={null}>
      <Watch />
    </Suspense>
  );
}
