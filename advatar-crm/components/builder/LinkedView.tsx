"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveBuild, deleteBuild } from "@/app/app/builder/actions";
import { updateLinkedAction } from "@/app/app/builder/manual-actions";
import { ManualSite, type ManualCtx } from "@/components/builder/ManualSite";
import { slugify, type BuildKind, type BuildStatus } from "@/lib/builder/brief";
import type { SiteView } from "@/lib/builder/jobs";

/**
 * A site that already existed, linked to a client (0078): its details,
 * the connect steps, the connection check, the portal button and
 * changes by prompt.
 */
export function LinkedView({
  project,
  client: startClient,
  clients,
  sites: startSites,
  origin,
}: {
  project: { id: string; name: string; kind: BuildKind; status: BuildStatus; clientId: string | null };
  client: { id: string; name: string } | null;
  clients: { id: string; name: string }[];
  sites: SiteView[];
  origin: string | null;
}) {
  const router = useRouter();
  const [sites, setSites] = useState(startSites);
  const [name, setName] = useState(project.name);
  const [clientId, setClientId] = useState(startClient?.id ?? "");
  const [status, setStatus] = useState(project.status);
  // One part, or a website and a CRM linked together ("both").
  const codeOf = (list: SiteView[]) => Object.fromEntries(list.map((x) => [x.id, x.manual.hasCode]));
  const [hasCode, setHasCode] = useState<Record<string, boolean>>(codeOf(startSites));
  const [saved, setSaved] = useState({ name: project.name, clientId: startClient?.id ?? "", hasCode: codeOf(startSites) });
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const clientName = clients.find((c) => c.id === saved.clientId)?.name ?? null;
  const dirty = name !== saved.name || clientId !== saved.clientId || sites.some((x) => hasCode[x.id] !== saved.hasCode[x.id]);

  const ctx: ManualCtx = useMemo(
    () => ({
      name: saved.name,
      clientName,
      clientId: saved.clientId || null,
      instruction: "",
      summary: null,
      origin,
      templates: { site: null, crm: null },
      slug: slugify(clientName || saved.name),
      linked: true,
    }),
    [saved, clientName, origin]
  );

  function save() {
    if (!sites.length) return;
    setError(null);
    setNote(null);
    start(async () => {
      let latest = sites;
      for (const x of sites) {
        const res = await updateLinkedAction(project.id, x.id, { name, clientId: clientId || null, hasCode: hasCode[x.id] ?? true });
        if (!res.ok) return setError(res.error);
        latest = res.sites;
      }
      setSites(latest);
      setSaved({ name: name.trim(), clientId, hasCode: { ...hasCode } });
      setNote("Saved");
      router.refresh();
    });
  }

  function archive(on: boolean) {
    start(async () => {
      const res = await archiveBuild(project.id, on);
      if (res.ok) setStatus(res.status);
      else setError(res.error);
    });
  }

  function remove() {
    if (!window.confirm(`Remove “${saved.name}” from the CRM? The site itself isn't touched, and its leads stay on the client's page.`)) return;
    start(async () => {
      const res = await deleteBuild(project.id);
      if (res.ok) router.push("/app/builder");
      else setError(res.error);
    });
  }

  return (
    <div className="lv">
      <section className="bd-card lv-details">
        <div className="bd-side-top">
          <span className={status === "archived" ? "pill" : "pill pill-ok"}>{status === "archived" ? "Archived" : "Linked site"}</span>
          <span className="bd-proj-kind">{project.kind === "crm" ? "CRM" : project.kind === "both" ? "Website and CRM" : "Website"}</span>
        </div>
        <div className="lv-fields">
          <label className="pe-field">
            <span className="bd-label">Name</span>
            <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="pe-field">
            <span className="bd-label">Client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">No client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {sites.map((x) => (
          <label key={x.id} className="pe-switch">
            <input type="checkbox" checked={hasCode[x.id] ?? true} onChange={(e) => setHasCode((h) => ({ ...h, [x.id]: e.target.checked }))} />
            We have {sites.length > 1 ? (x.role === "crm" ? "the CRM's" : "the website's") : "its"} code on GitHub (so Claude Code can change it)
          </label>
        ))}
        <div className="bd-build-row">
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending || !dirty}>
            Save details
          </button>
          {note && !dirty && <span className="bd-hint">{note}</span>}
          {saved.clientId && (
            <Link href={`/app/clients/${saved.clientId}`} className="btn">
              Client page
            </Link>
          )}
        </div>
        {error && <p className="dl-error">{error}</p>}
      </section>

      <section className="bd-card" id="bd-build">
        <h2>{sites.length > 1 ? "The website and CRM" : "The site"}</h2>
        {sites.length ? (
          sites.map((x) => (
            <ManualSite
              key={`${x.id}-${saved.hasCode[x.id]}`}
              site={x}
              projectId={project.id}
              ctx={ctx}
              otherPart={null}
              many={sites.length > 1}
              patch={(s) => setSites((list) => list.map((y) => (y.id === s.id ? s : y)))}
            />
          ))
        ) : (
          <p className="bd-hint">Run migration 0078 in Supabase, then refresh.</p>
        )}
      </section>

      <div className="bd-danger">
        {status === "archived" ? (
          <button type="button" className="btn" onClick={() => archive(false)} disabled={pending}>
            Bring back from the archive
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => archive(true)} disabled={pending}>
            Archive
          </button>
        )}
        <button type="button" className="btn btn-danger" onClick={remove} disabled={pending}>
          Remove from the CRM
        </button>
      </div>
    </div>
  );
}
