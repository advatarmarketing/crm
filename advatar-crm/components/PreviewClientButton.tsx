"use client";

import Link from "next/link";
import { useState } from "react";
import { startViewAs, stopViewAs } from "@/app/app/settings/logins/actions";
import { ViewAsWindow } from "@/app/app/settings/logins/view-as-window";

/**
 * "Preview their CRM", in the corner of a client's page. The same
 * read-only window as on Logins (lib/view-as.ts), opened on this
 * client's own login, so there's no going to Logins to find them.
 * "Walkthrough" opens it with the client's guided tour playing, the
 * way they'll see it the first time they sign in.
 *
 * The CEO and operations managers: startViewAs refuses anyone else
 * (and operations anything but a client they can see), and the page
 * only draws this for them.
 */
export function PreviewClientButton({ clientName, loginId }: { clientName: string; loginId: string | null }) {
  const [href, setHref] = useState<string | null>(null);
  const [busy, setBusy] = useState<"crm" | "tour" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!loginId) {
    return (
      <Link href="/app/settings/logins" className="pcb-none" title="They need a client login before you can preview it">
        No client login yet · create one
      </Link>
    );
  }

  async function open(withTour: boolean) {
    setBusy(withTour ? "tour" : "crm");
    setError(null);
    const r = await startViewAs(loginId!).catch(() => ({ error: "Could not open the preview. Try again.", href: null }));
    setBusy(null);
    if (r.error || !r.href) return setError(r.error ?? "Could not open the preview.");
    setHref(withTour ? `${r.href}&tour=1` : r.href);
  }

  async function close() {
    setHref(null);
    await stopViewAs().catch(() => undefined);
  }

  return (
    <div className="pcb">
      <button type="button" className="btn btn-primary pcb-main" onClick={() => open(false)} disabled={busy !== null}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {busy === "crm" ? "Opening…" : "Preview their CRM"}
      </button>
      <button type="button" className="btn pcb-tour" onClick={() => open(true)} disabled={busy !== null} title="Open their CRM with the walkthrough they get the first time they sign in">
        {busy === "tour" ? "Opening…" : "▶ Walkthrough"}
      </button>
      {error && (
        <p className="vm-error pcb-error" role="alert">
          {error}
        </p>
      )}
      {href && <ViewAsWindow name={clientName} roleLabel="Client" href={href} onClose={close} />}
    </div>
  );
}
