"use client";

import { useState, useTransition } from "react";
import { testGoogleAction } from "@/app/app/builder/build-actions";
import { CopyText } from "@/components/seo/SeoControls";

export interface GoogleSetupProps {
  email: string | null;
  keyProblem: string | null;
  psiReady: boolean;
}

const L = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children} ↗
  </a>
);

/**
 * Builder → Setup → Google (0082): the Search Console service account
 * and the PageSpeed key. Only whether each is there is shown, plus the
 * service account's email (an address, not a secret).
 */
export function GoogleSetup({ email, keyProblem, psiReady }: GoogleSetupProps) {
  const [res, setRes] = useState<{ sc: { ok: boolean; text: string }; psi: { ok: boolean; text: string } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function test() {
    setError(null);
    start(async () => {
      const r = await testGoogleAction();
      if (!r.ok) return setError(r.error);
      setRes({ sc: r.sc, psi: r.psi });
    });
  }
  return (
    <section className="bd-card" data-testid="google-setup">
      <h2>Google search and speed</h2>
      <p className="bd-help">
        For each client website’s Search & SEO tab. Both are free. The keys go in Vercel → the Advatar CRM project → Settings → Environment Variables, then
        redeploy. Never paste them into a chat or email.
      </p>
      <ul className="bs-conns">
        <li data-ready={email ? "" : undefined}>
          <div className="bs-conn-head">
            <b>Google Search Console (what people search to find each site)</b>
            <span className={email ? "pill pill-ok" : "pill pill-warn"} data-testid="google-sc-status">
              {email ? "Connected" : "Not connected"}
            </span>
          </div>
          {email ? (
            <>
              <p className="bd-hint">Each client adds this email to their site in Search Console (Settings → Users and permissions → Add user → Restricted). The Search & SEO tab shows them the same steps.</p>
              <p className="seo-email">
                <code data-testid="google-sc-email">{email}</code>
                <CopyText text={email} label="Copy" className="btn seo-mini" testId="google-sc-copy" />
              </p>
            </>
          ) : (
            <>
              {keyProblem && <p className="bs-bad">{keyProblem}</p>}
              <details className="bd-instruction" open={!keyProblem}>
                <summary>How to set it up (about 10 minutes, once)</summary>
                <ol className="seo-steps">
                  <li>
                    Sign in to Google with the Advatar Google account, then open <L href="https://console.cloud.google.com/projectcreate">Google Cloud → New project</L>. Name it
                    “Advatar SEO” and press <b>Create</b>. (It’s free: no card is needed for this.)
                  </li>
                  <li>
                    Open <L href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com">Google Search Console API</L>, check “Advatar SEO” is the project at
                    the top, and press <b>Enable</b>.
                  </li>
                  <li>
                    Open <L href="https://console.cloud.google.com/iam-admin/serviceaccounts/create">Create service account</L>. Name: <code>advatar-seo</code>. Press{" "}
                    <b>Create and continue</b>, skip the roles, then <b>Done</b>.
                  </li>
                  <li>
                    Click the new service account → the <b>Keys</b> tab → <b>Add key</b> → <b>Create new key</b> → <b>JSON</b> → <b>Create</b>. A small file downloads.
                    (If Google says key creation is blocked by an organisation policy, make the project under a personal Google account instead.)
                  </li>
                  <li>
                    In Vercel, add a setting named <code>GOOGLE_SC_KEY</code>
                    <CopyText text="GOOGLE_SC_KEY" label="Copy name" className="btn seo-mini" />. Open the downloaded file in Notepad or TextEdit, copy everything in it, and paste
                    it as the value. Save, then redeploy. Then delete the file from your computer.
                  </li>
                  <li>Come back here: this shows “Connected” and the email each client adds.</li>
                </ol>
              </details>
            </>
          )}
          {res && <p className={res.sc.ok ? "bs-ok" : "bs-bad"}>{res.sc.text}</p>}
        </li>
        <li data-ready={psiReady ? "" : undefined}>
          <div className="bs-conn-head">
            <b>Google PageSpeed (how fast each site is)</b>
            <span className={psiReady ? "pill pill-ok" : "pill pill-warn"} data-testid="google-psi-status">
              {psiReady ? "Connected" : "Not connected"}
            </span>
          </div>
          {!psiReady && (
            <details className="bd-instruction">
              <summary>How to set it up (about 3 minutes, once)</summary>
              <ol className="seo-steps">
                <li>
                  In the same “Advatar SEO” project, open <L href="https://console.cloud.google.com/apis/library/pagespeedonline.googleapis.com">PageSpeed Insights API</L> and
                  press <b>Enable</b>.
                </li>
                <li>
                  Open <L href="https://console.cloud.google.com/apis/credentials">Credentials</L> → <b>Create credentials</b> → <b>API key</b>. Copy the key it shows.
                </li>
                <li>
                  Press <b>Edit API key</b> → under API restrictions choose <b>Restrict key</b> → tick <b>PageSpeed Insights API</b> → <b>Save</b>.
                </li>
                <li>
                  In Vercel, add <code>PAGESPEED_API_KEY</code>
                  <CopyText text="PAGESPEED_API_KEY" label="Copy name" className="btn seo-mini" /> with the key as its value. Save, then redeploy.
                </li>
              </ol>
            </details>
          )}
          {res && <p className={res.psi.ok ? "bs-ok" : "bs-bad"}>{res.psi.text}</p>}
        </li>
      </ul>
      <p className="bd-hint">
        New sites built or connected with Claude Code also read <code>GOOGLE_SITE_VERIFICATION</code> from their own Vercel settings, so a site can be verified in Search
        Console (HTML tag method) without changing its code.
      </p>
      <div className="bd-build-row">
        <button type="button" className="btn" onClick={test} disabled={pending || (!email && !psiReady)} data-testid="google-test">
          {pending ? "Checking… (up to a minute)" : "Test Google"}
        </button>
      </div>
      {error && <p className="bs-bad">{error}</p>}
    </section>
  );
}
