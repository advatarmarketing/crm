/** How to switch on Fathom (0090). Shown to the CEO until the secret is in Vercel. */
export function FathomSetup({ url }: { url: string }) {
  return (
    <details className="card card-pad-sm sl-setup">
      <summary>Fathom isn&rsquo;t switched on yet, so calls don&rsquo;t arrive by themselves</summary>
      <ol>
        <li>In Fathom, open Settings, then API access, and add a webhook.</li>
        <li>
          For the address, paste <code>{url}</code>
        </li>
        <li>Tick transcript, summary and action items.</li>
        <li>Fathom shows a secret that starts with whsec_. Copy it.</li>
        <li>
          In Vercel, open this project, then Settings, then Environment Variables. Add <code>FATHOM_WEBHOOK_SECRET</code>, paste the secret as its value and redeploy.
        </li>
      </ol>
      <p className="sl-hint">Never paste the secret in a chat or an email. Until it&rsquo;s set, anything sent here is refused. You can still paste a call&rsquo;s summary on a client&rsquo;s Steps tab.</p>
    </details>
  );
}
