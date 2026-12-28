"use client";

import { useEffect } from "react";

/** For the pages outside the CRM: the enquiry page, a proposal, signing in. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[page] error", error);
  }, [error]);
  return (
    <main className="page page-xs" style={{ paddingTop: 64 }}>
      <h1 className="page-title page-title-accent">That page didn&rsquo;t load</h1>
      <p style={{ fontFamily: "var(--font-body)", fontSize: 14.5, color: "var(--text-2)", lineHeight: 1.65, margin: "24px 0 0", maxWidth: "58ch" }}>
        That&rsquo;s on us, not you. Wait a few seconds and try again. If it still won&rsquo;t open, tell the person who sent you the link{error.digest ? ` and give them this code: ${error.digest}` : ""}.
      </p>
      <button type="button" onClick={reset} className="btn btn-primary" style={{ margin: "28px 0 0" }}>
        Try again
      </button>
    </main>
  );
}
