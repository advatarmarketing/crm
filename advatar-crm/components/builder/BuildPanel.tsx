"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addDomainAction,
  checkDomainAction,
  pollBuildAction,
  publishAction,
  retryAction,
  startBuildAction,
  stopAction,
} from "@/app/app/builder/build-actions";
import type { SiteView } from "@/lib/builder/jobs";
import type { BuildStatus } from "@/lib/builder/brief";
import type { DomainStatus } from "@/lib/builder/vercel";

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
}: {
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

  function run(fn: () => Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }>, nextStatus?: BuildStatus) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSites(res.sites);
      if (nextStatus) onStatus(nextStatus);
    });
  }

  const neverBuilt = sites.length === 0 || sites.every((s) => !s.job);
  const canBuild = (status === "ready" || status === "failed") && missing.length === 0;

  return (
    <div className="bp">
      {neverBuilt && (
        <>
          {status === "ready" || status === "failed" ? (
            missing.length ? (
              <div className="bp-warn">
                <b>One thing first:</b> connect {missing.join(", ")} in <Link href="/app/builder?tab=setup">Builder → Setup</Link>. It's a one-time job.
              </div>
            ) : (
              <p className="bd-help">
                Pressing Build makes a private code store on GitHub, a Vercel site and, if it needs one, its own database. Then the AI builds it, usually in
                10–30 minutes. You get a preview to check; nothing goes live until you press Publish.
              </p>
            )
          ) : null}
          <div className="bd-build-row">
            <button type="button" className="btn btn-primary" onClick={() => run(() => startBuildAction(projectId), "building")} disabled={!canBuild || pending}>
              {pending ? "Starting…" : "Build it"}
            </button>
          </div>
        </>
      )}

      {sites.map((site) => (
        <SiteBlock key={site.id} site={site} projectId={projectId} many={sites.length > 1} pending={pending} run={run} />
      ))}

      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

function SiteBlock({
  site,
  projectId,
  many,
  pending,
  run,
}: {
  site: SiteView;
  projectId: string;
  many: boolean;
  pending: boolean;
  run: (fn: () => Promise<{ ok: true; sites: SiteView[] } | { ok: false; error: string }>, next?: BuildStatus) => void;
}) {
  const job = site.job;
  const [showLog, setShowLog] = useState(false);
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

      {site.liveUrl && (
        <div className="bp-live">
          <span className="pill pill-ok">Live</span>
          <a href={site.liveUrl} target="_blank" rel="noreferrer" data-testid="bp-live-link">
            {host(site.liveUrl)} ↗
          </a>
        </div>
      )}

      {site.liveUrl && <DomainBox site={site} projectId={projectId} />}
    </div>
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
