"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createLinkedAction } from "@/app/app/builder/manual-actions";

export function LinkSiteForm({ clients, startClient }: { clients: { id: string; name: string }[]; startClient: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState(startClient);
  const [kind, setKind] = useState<"website" | "crm" | "both">("website");
  const [crmUrl, setCrmUrl] = useState("");
  const [leadUrl, setLeadUrl] = useState("");
  const [url, setUrl] = useState("");
  const [hasCode, setHasCode] = useState(true);
  const [repo, setRepo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createLinkedAction({ name, clientId: clientId || null, kind, url, hasCode, repo, crmUrl, crmHasCode: hasCode, leadUrl });
      if (!res.ok) return setError(res.error);
      router.push(`/app/builder/${res.id}`);
    });
  }

  return (
    <form className="bd-card lf" onSubmit={submit}>
      <div className="lf-grid">
        <label className="pe-field">
          <span className="bd-label">Name</span>
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Hope Trust website" required />
        </label>
        <label className="pe-field">
          <span className="bd-label">Client</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">No client yet</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="pe-field" role="group" aria-label="What is it">
          <span className="bd-label">What is it</span>
          <div className="bd-chips">
            <button type="button" className="bd-chip" aria-pressed={kind === "website"} onClick={() => setKind("website")}>
              Website
            </button>
            <button type="button" className="bd-chip" aria-pressed={kind === "crm"} onClick={() => setKind("crm")}>
              CRM
            </button>
            <button type="button" className="bd-chip" aria-pressed={kind === "both"} onClick={() => setKind("both")}>
              Both
            </button>
          </div>
        </div>
        <label className="pe-field">
          <span className="bd-label">{kind === "both" ? "The website's address" : kind === "crm" ? "The CRM's address" : "Its address"}</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={kind === "crm" ? "https://crm.hopetrust.org.uk" : "https://hopetrust.org.uk"} required />
        </label>
        {kind === "both" && (
          <label className="pe-field">
            <span className="bd-label">The CRM's address</span>
            <input value={crmUrl} onChange={(e) => setCrmUrl(e.target.value)} placeholder="https://crm.hopetrust.org.uk" required />
          </label>
        )}
        {kind !== "website" && (
          <label className="pe-field">
            <span className="bd-label">Opening one lead in their CRM (optional)</span>
            <input value={leadUrl} onChange={(e) => setLeadUrl(e.target.value)} placeholder="https://crm.hopetrust.org.uk/leads/{external_id}" />
          </label>
        )}
      </div>
      <div className="pe-field" role="group" aria-label="Its code">
        <span className="bd-label">Its code</span>
        <label className="lf-radio">
          <input type="radio" name="code" checked={hasCode} onChange={() => setHasCode(true)} />
          It's on GitHub (e.g. built with Claude Code): Claude Code can connect its forms and make changes
        </label>
        <label className="lf-radio">
          <input type="radio" name="code" checked={!hasCode} onChange={() => setHasCode(false)} />
          It's on Wix, WordPress, Squarespace or similar: just the visitor tracker
        </label>
      </div>
      {hasCode && (
        <label className="pe-field">
          <span className="bd-label">Code store (optional)</span>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/owner/name" />
        </label>
      )}
      <div className="bd-build-row">
        <button type="submit" className="btn btn-primary" disabled={pending || !name.trim() || !url.trim() || (kind === "both" && !crmUrl.trim())}>
          {pending ? "Linking…" : "Link it"}
        </button>
      </div>
      {error && <p className="dl-error">{error}</p>}
    </form>
  );
}
