"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addDomainAction,
  checkDomainAction,
  pollBuildAction,
  connectLeadsAction,
  notifyLeadsAction,
  publishAction,
  requestEditAction,
  restoreAction,
  retryAction,
  goBackToVersionAction,
  startBuildAction,
  stopAction,
} from "@/app/app/builder/build-actions";
import type { SiteView } from "@/lib/builder/jobs";
import type { BuildStatus } from "@/lib/builder/brief";
import type { DomainStatus } from "@/lib/builder/vercel";
import { startManualAction } from "@/app/app/builder/manual-actions";
import { ManualSite, type ManualCtx } from "@/components/builder/ManualSite";

const STEP_TEXT: Record<string, string> = {
  repo: "Code store on GitHub",
  database: "Its own database",
  hosting: "Hosting on Vercel",
  agent: "The AI builds it",
  migrations: "Database updated",
  preview: "Preview",
  merge: "Saved as the live version",
  production: "Live",
};

const ROLE: Record<string, string> = { site: "Website", crm: "CRM" };

type Run = (fn: () => Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }>, next?: BuildStatus, onOk?: () => void) => void;

function since(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function host(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * Build → preview → publish, on the brief page. While anything is
 * running it checks every few seconds, which is also what moves the
 * build along (see lib/builder/jobs.ts).
 */
export function BuildPanel({
  projectId,
  status,
  sites,
  setSites,
  missing,
  onStatus,
  clientId,
  mode,
  onMode,
  manual,
  briefReady,
}: {
  clientId: string | null;
  mode: "auto" | "manual" | "linked";
  onMode: (m: "auto" | "manual" | "linked") => void;
  manual: ManualCtx;
  /** All the needed boxes are filled (enough to build with Claude Code). */
  briefReady: boolean;
  projectId: string;
  status: BuildStatus;
  sites: SiteView[];
  setSites: (s: SiteView[]) => void;
  missing: string[];
  onStatus: (s: BuildStatus) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const running = sites.some((s) => s.job?.status === "running");
  const polling = useRef(false);

  useEffect(() => {
    if (!running) return;
    const tick = async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const res = await pollBuildAction(projectId);
        if (res.ok) {
          setSites(res.sites);
          onStatus(res.status as BuildStatus);
        }
      } finally {
        polling.current = false;
      }
    };
    const id = setInterval(tick, 5000);
    void tick();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, projectId]);

  function run(fn: () => Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }>, nextStatus?: BuildStatus, onOk?: () => void) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSites(res.sites);
      if (nextStatus) onStatus(nextStatus);
      onOk?.();
    });
  }

  const neverBuilt = mode === "auto" && (sites.length === 0 || sites.every((s) => !s.job));
  const canBuild = (status === "ready" || status === "failed") && missing.length === 0;
  const canBuildManually = briefReady && !["building", "preview", "live", "archived"].includes(status);
  const patch = (next: SiteView) => setSites(sites.map((s) => (s.id === next.id ? next : s)));
  const roles = new Set(sites.map((s) => s.role));
  // A website + CRM app (0085) is only built with Claude Code, step by step.
  const isApp = !!manual.app;

  return (
    <div className="bp">
      {neverBuilt && (
        <>
          <div className="bp-ways">
            <div className="bp-way" data-testid="bp-way-manual">
              <b>Build it with Claude Code</b>
              <p className="bd-help">
                {isApp
                  ? "The brief is checked first, then you get nine prompts to paste into Claude Code one at a time (plan, logins and security, website, each area, payments, the Advatar connection, a final check). This page keeps track of which step you're on."
                  : "You get step-by-step instructions and one ready prompt to paste into a new Claude Code chat, with the Advatar connection already in it. No setup needed here."}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => run(() => startManualAction(projectId), "building", () => onMode("manual"))}
                disabled={!canBuildManually || pending}
              >
                {pending ? "Starting…" : "Build it with Claude Code"}
              </button>
            </div>
            {!isApp && <div className="bp-way">
              <b>Build it automatically</b>
              {status === "ready" || status === "failed" ? (
                missing.length ? (
                  <p className="bd-help">
                    Needs a one-time setup first: connect {missing.join(", ")} in <Link href="/app/builder?tab=setup">Builder → Setup</Link>.
                  </p>
                ) : (
                  <p className="bd-help">
                    Makes a private code store on GitHub, a Vercel site and, if it needs one, its own database. Then the AI builds it, usually in 10–30 minutes. You
                    get a preview to check; nothing goes live until you press Publish.
                  </p>
                )
              ) : (
                <p className="bd-help">The AI builds and hosts it for you, once the brief says Ready to build and Setup is done.</p>
              )}
              <button type="button" className="btn" onClick={() => run(() => startBuildAction(projectId), "building")} disabled={!canBuild || pending}>
                {pending ? "Starting…" : "Build it"}
              </button>
            </div>}
          </div>
        </>
      )}

      {sites.map((site) =>
        mode === "manual" || mode === "linked" ? (
          <ManualSite
            key={site.id}
            site={site}
            projectId={projectId}
            ctx={manual}
            otherPart={roles.size > 1 ? (site.role === "crm" ? "site" : "crm") : null}
            many={sites.length > 1}
            patch={patch}
            onStatus={onStatus}
          />
        ) : (
          <SiteBlock key={site.id} site={site} projectId={projectId} clientId={clientId} many={sites.length > 1} pending={pending} run={run} />
        )
      )}

      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

function SiteBlock({
  site,
  projectId,
  clientId,
  many,
  pending,
  run,
}: {
  site: SiteView;
  projectId: string;
  clientId: string | null;
  many: boolean;
  pending: boolean;
  run: Run;
}) {
  const job = site.job;
  const [showLog, setShowLog] = useState(false);
  const versions = site.history.filter((h) => h.kind !== "publish" && h.previewUrl);
  const currentIdx = versions.findIndex((h) => h.branch === site.branch);
  const previous = currentIdx >= 0 ? versions[currentIdx + 1] ?? null : null;
  if (!job && !site.previewUrl) return null;

  return (
    <div className="bp-site" data-testid={`bp-${site.role}`}>
      {many && <h3 className="bp-role">{ROLE[site.role]}</h3>}

      {job && job.status === "running" && (
        <div className="bp-progress">
          <ol className="bp-steps">
            {job.steps.map((s) => {
              const idx = job.steps.indexOf(s);
              const cur = job.steps.indexOf(job.step);
              const state = idx < cur ? "done" : idx === cur ? "now" : "todo";
              return (
                <li key={s} data-state={state}>
                  <span className="bp-dot" aria-hidden="true" />
                  {STEP_TEXT[s] ?? s}
                </li>
              );
            })}
          </ol>
          <p className="bp-now" aria-live="polite">
            {job.message ?? "Working…"}
          </p>
          <p className="bp-meta">
            Started {since(job.startedAt)} ago{job.costUsd > 0 ? ` · AI cost so far $${job.costUsd.toFixed(2)}` : ""}
          </p>
          <EventLog events={job.events} />
          <button type="button" className="btn bp-stop" onClick={() => window.confirm("Stop this? You can press Try again later to carry on.") && run(() => stopAction(projectId, job.id))} disabled={pending}>
            Stop
          </button>
        </div>
      )}

      {job && job.status === "failed" && (
        <div className="bp-failed">
          <p>
            <b>{job.kind === "publish" ? "Publishing stopped." : job.kind === "edit" ? "The change stopped." : "The build stopped."}</b> {job.error}
          </p>
          <div className="bd-build-row">
            <button type="button" className="btn btn-primary" onClick={() => run(() => retryAction(projectId, job.id), "building")} disabled={pending}>
              Try again
            </button>
            <button type="button" className="btn" onClick={() => setShowLog((v) => !v)}>
              {showLog ? "Hide what happened" : "What happened"}
            </button>
          </div>
          {showLog && <EventLog events={job.events} />}
        </div>
      )}

      {site.previewUrl && (
        <Preview
          url={site.previewUrl}
          label={site.unpublished ? "Preview (not live yet)" : "Preview (same as live)"}
          footer={
            <div className="bd-build-row">
              {site.unpublished && job?.status !== "running" && previous && (
                <button type="button" className="btn" onClick={() => run(() => goBackToVersionAction(projectId, site.id, previous.id))} disabled={pending}>
                  Undo this change
                </button>
              )}
              {site.unpublished && job?.status !== "running" && (
                <button type="button" className="btn btn-primary" onClick={() => window.confirm("Put this version live?") && run(() => publishAction(projectId, site.id), "building")} disabled={pending}>
                  {site.liveUrl ? "Publish this version" : "Publish (put it live)"}
                </button>
              )}
              {site.repo && (
                <a className="btn" href={`https://github.com/${site.repo}`} target="_blank" rel="noreferrer">
                  The code ↗
                </a>
              )}
            </div>
          }
        />
      )}

      {(site.previewUrl || site.liveUrl) && job?.status !== "running" && <ChangeBox site={site} projectId={projectId} pending={pending} run={run} />}

      {site.liveUrl && (
        <div className="bp-live">
          <span className="pill pill-ok">Live</span>
          <a href={site.liveUrl} target="_blank" rel="noreferrer" data-testid="bp-live-link">
            {host(site.liveUrl)} ↗
          </a>
        </div>
      )}

      {site.liveUrl && <DomainBox site={site} projectId={projectId} />}

      {site.repo && <LeadsBox site={site} projectId={projectId} clientId={clientId} pending={pending} run={run} />}

      <Versions site={site} projectId={projectId} pending={pending} run={run} />
    </div>
  );
}

/** Whether this site sends its leads to the Advatar CRM, and its key. */
function LeadsBox({ site, projectId, clientId, pending, run }: { site: SiteView; projectId: string; clientId: string | null; pending: boolean; run: Run }) {
  const l = site.leads;
  if (!l.available) {
    return (
      <div className="bp-leads">
        <b>Leads to the Advatar CRM</b>
        <p className="bd-hint">Run migration 0077 in Supabase to connect this site's leads.</p>
      </div>
    );
  }
  return (
    <div className="bp-leads" data-testid="bp-leads">
      <b>Leads to the Advatar CRM</b>
      {l.connected ? (
        <p>
          <span className="pill pill-ok">Connected</span> {l.count} lead{l.count === 1 ? "" : "s"} so far
          {clientId && l.count > 0 && (
            <>
              {" · "}
              <Link href={`/app/clients/${clientId}?tab=website&wt=leads`}>See them →</Link>
            </>
          )}
        </p>
      ) : (
        <p className="bd-hint">Not connected yet. Connecting gives this site its own private key, so every enquiry also lands on the client's page here.</p>
      )}
      {!clientId && <p className="bd-hint">Pick a client for this build (it has none) so its leads have somewhere to go.</p>}
      <label className="pe-switch">
        <input type="checkbox" checked={l.notify} onChange={(e) => run(() => notifyLeadsAction(projectId, site.id, e.target.checked))} disabled={pending} />
        Tell me about each new lead
      </label>
      <div className="bd-build-row">
        <button
          type="button"
          className="btn"
          disabled={pending}
          onClick={() => (!l.connected || window.confirm("Make a new key? The old one stops working now; the site uses the new one from its next publish.")) && run(() => connectLeadsAction(projectId, site.id))}
        >
          {l.connected ? "Make a new key" : "Connect leads"}
        </button>
      </div>
      {l.connected && <p className="bd-hint">Key ending {l.hint}. Only its fingerprint is kept here; the key itself is in the site's Vercel settings.</p>}
    </div>
  );
}

const EXAMPLES: Record<string, string[]> = {
  site: ["Make the main button green", "Add a WhatsApp button to every page", "Change the opening hours to 9am–6pm, Monday to Saturday"],
  crm: ["Add a 'How they found us' field to each lead", "Email me when a new lead comes in", "Rename the stage 'Won' to 'Booked'"],
};

/** Ask for a change in plain words; the AI makes it and a new preview. */
function ChangeBox({ site, projectId, pending, run }: { site: SiteView; projectId: string; pending: boolean; run: Run }) {
  const [text, setText] = useState("");
  const id = `bp-ask-${site.id}`;
  return (
    <div className="bp-ask">
      <label className="bd-label" htmlFor={id}>
        Ask for a change{site.role === "crm" ? " to the CRM" : ""}
      </label>
      <textarea id={id} rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say what you'd like, as you'd tell a designer. One change at a time works best." />
      <div className="bd-chips">
        {EXAMPLES[site.role].map((e) => (
          <button key={e} type="button" className="bd-chip" onClick={() => setText(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className="bd-build-row">
        <button type="button" className="btn btn-primary" disabled={pending || text.trim().length < 3} onClick={() => run(() => requestEditAction(projectId, site.id, text), "building", () => setText(""))}>
          Ask for this change
        </button>
      </div>
      <p className="bd-hint">The AI makes the change and a new preview, usually in a few minutes. Nothing goes live until you publish, and you can undo it. Database changes can't be undone.</p>
    </div>
  );
}

function when(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Every version: go back to an unpublished one, or put an older live one back. */
function Versions({ site, projectId, pending, run }: { site: SiteView; projectId: string; pending: boolean; run: Run }) {
  if (!site.history.length) return null;
  return (
    <details className="bp-history">
      <summary>Changes and versions · {site.history.length}</summary>
      <ol>
        {site.history.map((h) => {
          const version = h.kind !== "publish";
          const current = version && h.branch === site.branch;
          const live = version && !!site.liveUrl && h.branch === site.liveBranch;
          const title = h.kind === "build" ? "First build" : h.kind === "edit" ? `“${h.request ?? "Change"}”` : h.request ? "Earlier version put back live" : "Published";
          return (
            <li key={h.id} data-kind={h.kind}>
              <div className="bp-h-top">
                <b>{title}</b>
                <time>{when(h.finishedAt ?? h.startedAt)}</time>
              </div>
              {version && h.summary && <p>{h.summary}</p>}
              <div className="bp-h-actions">
                {current && <span className="pill pill-info">Current preview</span>}
                {live && <span className="pill pill-ok">Live</span>}
                {version && !current && h.previewUrl && (
                  <button type="button" className="btn" onClick={() => run(() => goBackToVersionAction(projectId, site.id, h.id))} disabled={pending}>
                    Go back to this version
                  </button>
                )}
                {version && h.previewUrl && (
                  <a href={h.previewUrl} target="_blank" rel="noreferrer">
                    See it ↗
                  </a>
                )}
                {h.restorable && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => window.confirm("Put this version back live? Database changes made since then aren't undone.") && run(() => restoreAction(projectId, site.id, h.id), "building")}
                    disabled={pending}
                  >
                    Put this version back live
                  </button>
                )}
                {h.costUsd > 0 && <span className="bd-hint">AI cost ${h.costUsd.toFixed(2)}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

type EventItem = { id: number; at: string; kind: string; message: string };

function EventLog({ events }: { events: EventItem[] }) {
  const list = events.slice(-10);
  if (!list.length) return null;
  return (
    <ul className="bp-log">
      {list.map((e) => (
        <li key={e.id} data-kind={e.kind}>
          <time>{new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</time>
          <span>{e.message}</span>
        </li>
      ))}
    </ul>
  );
}

function Preview({ url, label, footer }: { url: string; label: string; footer?: React.ReactNode }) {
  const [phone, setPhone] = useState(false);
  return (
    <div className="bp-preview">
      <div className="bp-preview-bar">
        <b>{label}</b>
        <div className="bp-toggle" role="group" aria-label="Preview size">
          <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>
            Computer
          </button>
          <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>
            Phone
          </button>
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="bp-open">
          Open in a new tab ↗
        </a>
      </div>
      <div className="bp-frame-wrap" data-phone={phone ? "" : undefined}>
        <iframe src={url} title={label} className="bp-frame" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
      </div>
      {footer}
    </div>
  );
}

function DomainBox({ site, projectId }: { site: SiteView; projectId: string }) {
  const [value, setValue] = useState(site.customDomain ?? "");
  const [status, setStatus] = useState<DomainStatus | null>(null);
  const [verified, setVerified] = useState(site.domainVerified);
  const [saved, setSaved] = useState(site.customDomain);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function add() {
    setError(null);
    start(async () => {
      const res = await addDomainAction(projectId, site.id, value);
      if (!res.ok) return setError(res.error);
      setValue(res.domain);
      setSaved(res.domain);
      setStatus(res.status);
      setVerified(res.status.verified && res.status.configured);
    });
  }
  function check() {
    setError(null);
    start(async () => {
      const res = await checkDomainAction(projectId, site.id);
      if (!res.ok) return setError(res.error);
      setStatus(res.status);
      setVerified(res.status.verified && res.status.configured);
    });
  }

  return (
    <div className="bp-domain">
      <b>Their own web address</b>
      {verified && saved ? (
        <p className="bd-help">
          <span className="pill pill-ok">Working</span> {saved}
        </p>
      ) : (
        <>
          <div className="bp-domain-row">
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="example.co.uk" aria-label="Domain name" />
            <button type="button" className="btn" onClick={add} disabled={pending || !value.trim()}>
              {saved ? "Change" : "Add"}
            </button>
            {saved && (
              <button type="button" className="btn" onClick={check} disabled={pending}>
                Check again
              </button>
            )}
          </div>
          {status && !verified && (
            <div className="bp-dns">
              <p>Where the domain was bought (GoDaddy, 123-reg, Namecheap…), add {status.records.length === 1 ? "this record" : "these records"} in its DNS settings, then press Check again. It can take up to an hour to work.</p>
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Name</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {status.records.map((r, i) => (
                    <tr key={i}>
                      <td>{r.type}</td>
                      <td>{r.name}</td>
                      <td>
                        <code>{r.value}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}
