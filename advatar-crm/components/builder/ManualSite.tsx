"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  addChangeAction,
  checkConnectionAction,
  finishChangeAction,
  makeKeyAction,
  packStepAction,
  portalButtonAction,
  portalStatsAction,
  saveLinksAction,
} from "@/app/app/builder/manual-actions";
import { notifyLeadsAction } from "@/app/app/builder/build-actions";
import {
  NO_CODE_HELP,
  buildPrompt,
  changePrompt,
  connectPrompt,
  envRows,
  parseHandback,
  trackerTag,
  type Connector,
  type Role,
} from "@/lib/builder/manual";
import type { SiteView } from "@/lib/builder/jobs";
import type { Brief, BuildStatus } from "@/lib/builder/brief";
import { appPack, currentStep, type AppPhase } from "@/lib/builder/app-pack";
import { parseMetricSpecs } from "@/lib/builder/metrics";

export interface ManualCtx {
  name: string;
  clientName: string | null;
  clientId: string | null;
  /** The full build instruction from the brief (manual builds). */
  instruction: string;
  summary: string | null;
  /** The Advatar CRM's own address (null when NEXT_PUBLIC_SITE_URL isn't set). */
  origin: string | null;
  templates: { site: { name: string; repo: string } | null; crm: { name: string; repo: string } | null };
  slug: string;
  linked: boolean;
  /** A website + CRM in one app (0085): the brief, for the check and the nine-step pack. */
  app?: { brief: Brief };
}

const WHAT: Record<Role, string> = { site: "website", crm: "CRM" };

function ago(iso: string | null) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

function host(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function CopyButton({ text, label = "Copy", className = "btn", testId }: { text: string; label?: string; className?: string; testId?: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  return (
    <button
      type="button"
      className={className}
      data-testid={testId}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("fail");
        }
        setTimeout(() => setState("idle"), 2000);
      }}
    >
      {state === "done" ? "Copied ✓" : state === "fail" ? "Select and copy it instead" : label}
    </button>
  );
}

function Step({
  id,
  n,
  title,
  done,
  onToggle,
  children,
  disabled,
  now,
  noTick,
}: {
  id: string;
  n: number;
  title: string;
  done: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
  disabled: boolean;
  now?: boolean;
  noTick?: boolean;
}) {
  return (
    <li className="mp-step" data-done={done ? "" : undefined} data-step={id} data-now={now ? "" : undefined} aria-current={now ? "step" : undefined}>
      <div className="mp-step-head">
        <span className="mp-n" aria-hidden="true">
          {done ? "✓" : n}
        </span>
        <b>{title}</b>
        {!noTick && (
          <label className="mp-tick">
            <input type="checkbox" checked={done} onChange={(e) => onToggle(e.target.checked)} disabled={disabled} />
            Done
          </label>
        )}
      </div>
      <div className="mp-step-body">{children}</div>
    </li>
  );
}

/**
 * A site built with Claude Code (manual) or linked from elsewhere: the
 * step-by-step pack, linking it back, the connection check, the client's
 * portal button, and changes as ready prompts.
 */
export function ManualSite({
  site,
  projectId,
  ctx,
  otherPart,
  many,
  patch,
  onStatus,
}: {
  site: SiteView;
  projectId: string;
  ctx: ManualCtx;
  otherPart: Role | null;
  many: boolean;
  patch: (s: SiteView) => void;
  onStatus?: (s: BuildStatus) => void;
}) {
  const m = site.manual;
  const role = site.role;
  const [packDone, setPackDone] = useState<string[]>(m.packDone);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isApp = !!ctx.app;
  const appMetrics = useMemo(() => (ctx.app ? parseMetricSpecs(typeof ctx.app.brief.business_numbers === "string" ? ctx.app.brief.business_numbers : "") : []), [ctx.app]);
  const connector: Connector = { origin: ctx.origin, publicId: m.publicId ?? "site_unknown", role, ...(isApp ? { app: { metrics: appMetrics } } : {}) };
  const hasCode = m.hasCode;
  const live = site.liveUrl;
  const connected = !!m.lastSeenAt || !!m.trackerSeenAt;

  const template = role === "crm" ? ctx.templates.crm ?? ctx.templates.site : ctx.templates.site;
  const repoName = `${ctx.slug}-${role === "crm" ? "crm" : isApp ? "app" : "site"}`.slice(0, 90);

  const pack9 = useMemo(
    () =>
      ctx.app
        ? appPack({ name: ctx.name, clientName: ctx.clientName, instruction: ctx.instruction, brief: ctx.app.brief, repoName, origin: ctx.origin, publicId: m.publicId ?? "site_unknown" })
        : null,
    [ctx.app, ctx.name, ctx.clientName, ctx.instruction, repoName, ctx.origin, m.publicId]
  );

  const prompt = useMemo(() => {
    if (ctx.linked) return connectPrompt({ role, name: ctx.name, clientName: ctx.clientName, liveUrl: live, connector });
    return buildPrompt({
      role,
      instruction: ctx.instruction,
      templateName: template?.name ?? null,
      templateRepo: template?.repo ?? null,
      needsDatabase: site.database,
      otherPart,
      repoName,
      connector,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, role, live, template, site.database, otherPart, repoName, m.publicId]);

  if (!m.available) {
    return (
      <div className="bp-warn">
        Run migration <b>0078</b> in Supabase to use building with Claude Code.
      </div>
    );
  }

  function toggle(step: string, done: boolean) {
    setPackDone((d) => (done ? [...d, step] : d.filter((x) => x !== step)));
    start(async () => {
      const res = await packStepAction(projectId, site.id, step, done);
      if (res.ok) setPackDone(res.packDone);
      else setError(res.error);
    });
  }

  const steps: PackItem[] = [];
  if (!ctx.linked) {
    steps.push({
      id: "repo",
      title: "Make its code store on GitHub",
      body: (
        <>
          <p>
            Name it <code className="mp-code">{repoName}</code> <CopyButton text={repoName} label="Copy name" className="btn mp-mini" />
          </p>
          <p className="bd-hint">Private, and leave “Add a README” unticked, so it starts empty.</p>
          <a className="btn" href={`https://github.com/new?name=${encodeURIComponent(repoName)}&visibility=private`} target="_blank" rel="noreferrer">
            Open GitHub ↗
          </a>
        </>
      ),
    });
  }
  if (hasCode) {
    steps.push({
      id: "claude",
      title: ctx.linked ? "Open Claude Code with the site's code" : "Start a new Claude Code chat with it",
      body: (
        <>
          <p>
            Start a new chat and pick {ctx.linked ? (m.repoUrl ? <code className="mp-code">{host(m.repoUrl).replace(/^github\.com\//, "")}</code> : "the site's repository") : "the repository you just made"}.
          </p>
          <p className="bd-hint">Not in the list? Give Claude access to it on GitHub: Settings → Applications → Claude → Configure.</p>
          <a className="btn" href="https://claude.ai/code" target="_blank" rel="noreferrer">
            Open Claude Code ↗
          </a>
        </>
      ),
    });
    if (pack9) {
      appSteps(pack9, site, projectId, ctx, repoName).forEach((x) => steps.push(x));
    } else {
    steps.push({
      id: "prompt",
      title: ctx.linked ? "Paste the connect prompt" : "Paste the build prompt",
      body: (
        <>
          <p>
            {ctx.linked
              ? "It adds the Advatar connection and the missing search basics, without changing how the site looks."
              : `It has the whole brief, the template and the Advatar connection in it. Answer anything it asks${site.database ? "; it gives you the database SQL to run in step 5" : ""}.`}
          </p>
          <div className="bd-build-row">
            <CopyButton text={prompt} label="Copy the prompt" className="btn btn-primary" testId={`mp-copy-prompt-${role}`} />
          </div>
          <details className="bd-instruction">
            <summary>See the prompt</summary>
            <pre data-testid={`mp-prompt-${role}`}>{prompt}</pre>
          </details>
        </>
      ),
    });
    steps.push({
      id: "merge",
      title: "Merge its work",
      body: <p>When it's finished it gives you a link to a pull request. Open it and press “Merge pull request”. Keep its hand-back block for the last step.</p>,
    });
    }
    if (site.database && !ctx.linked && !pack9) {
      steps.push({
        id: "database",
        title: "Make its database on Supabase",
        body: (
          <>
            <p>
              New project, named <code className="mp-code">{repoName}</code>, region London. Then SQL Editor → paste the <b>PASTE</b> SQL Claude Code gave you → Run. Then run its <b>VERIFY</b> SQL: every line should say OK.
            </p>
            <a className="btn" href="https://supabase.com/dashboard/new" target="_blank" rel="noreferrer">
              Open Supabase ↗
            </a>
          </>
        ),
      });
    }
    if (!pack9) steps.push({
      id: "vercel",
      title: ctx.linked ? "Add the settings in Vercel" : "Put it online with Vercel",
      body: (
        <>
          <p>
            {ctx.linked
              ? "In the site's Vercel project: Settings → Environment Variables. Add these, then Deployments → Redeploy the latest."
              : "Import the repository, open Environment Variables, add these, then press Deploy."}
          </p>
          <EnvTable site={site} projectId={projectId} origin={ctx.origin} needsDatabase={site.database && !ctx.linked} />
          <a className="btn" href={ctx.linked ? "https://vercel.com/dashboard" : "https://vercel.com/new"} target="_blank" rel="noreferrer">
            Open Vercel ↗
          </a>
        </>
      ),
    });
  }

  const packOpen = ctx.linked ? !connected : !live;
  // "Check the brief" is done when the brief passes; the rest are ticked.
  const doneOf = (id: string) => (id === "check" ? !!pack9?.gate.ok : packDone.includes(id));
  const allDone = steps.every((s) => doneOf(s.id));
  const now = steps.find((s) => !doneOf(s.id))?.id ?? null;
  const nowPhase = pack9 ? currentStep(packDone) : null;
  const pack = steps.length > 0 && (
    <ol className="mp-steps">
      {steps.map((s, i) => (
        <Step key={s.id} id={s.id} n={i + 1} title={s.title} done={doneOf(s.id)} onToggle={(v) => toggle(s.id, v)} disabled={pending || s.locked === true} now={isApp && now === s.id} noTick={s.locked}>
          {s.body}
        </Step>
      ))}
      {!ctx.linked && (
        <li className="mp-step" data-step="connect" data-done={live ? "" : undefined}>
          <div className="mp-step-head">
            <span className="mp-n" aria-hidden="true">
              {live ? "✓" : steps.length + 1}
            </span>
            <b>Link it back here</b>
          </div>
          <div className="mp-step-body">
            <LinksForm site={site} projectId={projectId} patch={patch} onStatus={onStatus} app={isApp} />
          </div>
        </li>
      )}
    </ol>
  );

  return (
    <div className="mp" data-testid={`mp-${role}`}>
      {many && <h3 className="bp-role">{role === "crm" ? "CRM" : "Website"}</h3>}

      {!hasCode && (
        <NoCodeBox origin={ctx.origin} publicId={connector.publicId} />
      )}

      {pack &&
        (packOpen ? (
          <div className="mp-pack">
            <p className="bd-help">
              {ctx.linked
                ? "Connect it with Claude Code in a few steps. Tick each one off as you go; this page remembers where you are."
                : `Build it with Claude Code in ${steps.length + 1} steps. Tick each one off as you go; this page remembers where you are.`}
            </p>
            {pack9 && pack9.gate.ok && (
              <p className="mp-now" data-testid="mp-now">
                {nowPhase
                  ? `You're on step ${steps.findIndex((s) => s.id === now) + 1}: ${steps.find((s) => s.id === now)?.title ?? ""}.`
                  : now
                    ? `Next: ${steps.find((s) => s.id === now)?.title ?? ""}.`
                    : "All nine prompts done. Link it back below."}
              </p>
            )}
            {pack}
          </div>
        ) : (
          <details className="mp-pack-again">
            <summary>{ctx.linked ? "Connect steps" : "Build steps"}{allDone ? " · all done" : ""}</summary>
            {pack}
          </details>
        ))}

      {live && (
        <>
          <div className="bp-live">
            <span className="pill pill-ok">Live</span>
            <a href={live} target="_blank" rel="noreferrer" data-testid="mp-live-link">
              {host(live)} ↗
            </a>
            {m.repoUrl && (
              <a href={m.repoUrl} target="_blank" rel="noreferrer" className="mp-code-link">
                The code ↗
              </a>
            )}
          </div>
          <ConnectionBox site={site} projectId={projectId} patch={patch} />
          <PortalSwitch site={site} projectId={projectId} clientName={ctx.clientName} clientId={ctx.clientId} />
          {hasCode && <ChangesBox site={site} projectId={projectId} ctx={ctx} connector={connector} patch={patch} />}
          <details className="mp-more">
            <summary>Leads, key and settings</summary>
            <LeadsAndKey site={site} projectId={projectId} clientId={ctx.clientId} origin={ctx.origin} patch={patch} />
            <div className="mp-links-again">
              <b>Change the live address{site.role === "crm" ? ", code store or lead link" : " or code store"}</b>
              <LinksForm site={site} projectId={projectId} patch={patch} onStatus={onStatus} app={isApp} />
            </div>
          </details>
        </>
      )}

      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

/** The settings to add in Vercel, with the key shown once. */
function EnvTable({ site, projectId, origin, needsDatabase }: { site: SiteView; projectId: string; origin: string | null; needsDatabase: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(site.leads.hint);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rows = envRows(origin, needsDatabase, site.role);

  function make() {
    if (hint && !window.confirm("Make a new key? The old one stops working now. Put the new one in Vercel and redeploy.")) return;
    setError(null);
    start(async () => {
      const res = await makeKeyAction(projectId, site.id);
      if (!res.ok) return setError(res.error);
      setKey(res.key);
      setHint(res.hint);
    });
  }

  return (
    <div className="mp-env">
      {!origin && (
        <p className="bp-warn">
          The CRM doesn't know its own address yet. Set <b>NEXT_PUBLIC_SITE_URL</b> (e.g. https://app.advatar.co.uk) in this CRM's Vercel settings and redeploy, then come back.
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>
                <code className="mp-code">{r.name}</code> <CopyButton text={r.name} label="Copy" className="btn mp-mini" />
              </td>
              <td>
                {r.name === "ADVATAR_CLIENT_KEY" ? (
                  key ? (
                    <div className="mp-key" data-testid="mp-key">
                      <code className="mp-code">{key}</code> <CopyButton text={key} label="Copy key" className="btn mp-mini" />
                      <span className="bd-hint">Shown once. Paste it into Vercel now; if you lose it, make a new one.</span>
                    </div>
                  ) : (
                    <div className="mp-key">
                      <button type="button" className="btn mp-mini" onClick={make} disabled={pending} data-testid="mp-make-key">
                        {hint ? "Make a new key" : "Make the key"}
                      </button>
                      {hint && <span className="bd-hint">Key ending {hint} is in use.</span>}
                    </div>
                  )
                ) : r.value ? (
                  <>
                    <code className="mp-code">{r.value}</code> <CopyButton text={r.value} label="Copy" className="btn mp-mini" />
                  </>
                ) : (
                  <span className="bd-hint">{r.from}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

/** The live address and code store, typed in or read from the hand-back block. */
function LinksForm({ site, projectId, patch, onStatus, app = false }: { site: SiteView; projectId: string; patch: (s: SiteView) => void; onStatus?: (s: BuildStatus) => void; app?: boolean }) {
  const [url, setUrl] = useState(site.liveUrl ?? "");
  const [repo, setRepo] = useState(site.manual.repoUrl ?? "");
  const [lead, setLead] = useState(site.manual.leadLink ?? "");
  const [block, setBlock] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function read(text: string) {
    setBlock(text);
    // Addresses on this machine only count while developing.
    const h = parseHandback(text, process.env.NODE_ENV !== "production");
    if (h.siteUrl) setUrl(h.siteUrl);
    if (h.repo) setRepo(h.repo);
    if (h.leadUrl) setLead(h.leadUrl);
    const got = [h.siteUrl && "live address", h.repo && "code store", h.leadUrl && "lead link"].filter(Boolean) as string[];
    setNote(got.length ? `Read it: ${got.join(", ").replace(/, ([^,]*)$/, " and $1")} filled in below.` : text.trim() ? "Couldn't find site_url or repo in that. Type them in below instead." : null);
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await saveLinksAction(projectId, site.id, url, repo, site.manual.phase2 || lead.trim() ? lead : undefined);
      if (!res.ok) return setError(res.error);
      const next = res.sites.find((s) => s.id === site.id);
      if (next) patch(next);
      onStatus?.(res.status as BuildStatus);
      setBlock("");
      setNote(null);
    });
  }

  return (
    <div className="mp-links">
      <label className="pe-field">
        <span className="bd-label">Paste the hand-back block from Claude Code (optional)</span>
        <textarea rows={3} value={block} onChange={(e) => read(e.target.value)} placeholder={"ADVATAR-HANDBACK\nsite_url: …\nrepo: …\nEND"} data-testid="mp-handback" />
      </label>
      {note && <p className="bd-hint">{note}</p>}
      <div className="mp-links-row">
        <label className="pe-field">
          <span className="bd-label">Live address</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://their-site.vercel.app" data-testid="mp-url" />
        </label>
        <label className="pe-field">
          <span className="bd-label">Code store (GitHub)</span>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/owner/name" data-testid="mp-repo" />
        </label>
      </div>
      {(site.role === "crm" || app) && (
        <label className="pe-field">
          <span className="bd-label">Link to one lead in their CRM (optional)</span>
          <input value={lead} onChange={(e) => setLead(e.target.value)} placeholder="https://their-crm.vercel.app/leads/{external_id}" data-testid="mp-lead-url" />
          <span className="bd-hint">Adds “View in their CRM” to each lead on the client’s Leads tab. {"{external_id}"} is swapped for the lead’s id.</span>
        </label>
      )}
      <p className="bd-hint">
        The live address is in Vercel, on the project's page under Domains.
        {app ? " Saving links it to the client, checks the connection, and turns on its Website tab, Performance numbers and portal button." : ""}
      </p>
      <div className="bd-build-row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={pending || !url.trim()}>
          {pending ? "Saving and checking…" : "Save and check the connection"}
        </button>
      </div>
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

type Tone = "ok" | "bad" | "wait";

function Row({ tone, title, text }: { tone: Tone; title: string; text: string }) {
  return (
    <li data-tone={tone}>
      <span className="mp-mark" aria-hidden="true">
        {tone === "ok" ? "✓" : tone === "bad" ? "✕" : "…"}
      </span>
      <span>
        <b>{title}</b> <span className="mp-why">{text}</span>
      </span>
    </li>
  );
}

/** Is it online, is the tracker on it, and does its key work. */
function ConnectionBox({ site, projectId, patch }: { site: SiteView; projectId: string; patch: (s: SiteView) => void }) {
  const m = site.manual;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = m.check;

  function check() {
    setError(null);
    start(async () => {
      const res = await checkConnectionAction(projectId, site.id);
      if (!res.ok) return setError(res.error);
      patch({ ...site, manual: { ...m, check: res.result, lastSeenAt: res.lastSeenAt, trackerSeenAt: res.trackerSeenAt, trackerHost: res.trackerHost } });
    });
  }

  const liveRow: [Tone, string] = !c ? ["wait", "Not checked yet."] : c.live.ok ? ["ok", "It answered."] : ["bad", c.live.error ?? "It couldn't be reached."];
  const trackerRow: [Tone, string] = m.trackerSeenAt
    ? ["ok", `Reported in ${ago(m.trackerSeenAt)}${m.trackerHost ? ` from ${m.trackerHost}` : ""}.`]
    : c?.tag
      ? ["wait", "The tag is on the site. It reports in when someone visits a page."]
      : c && c.live.ok
        ? ["bad", "The tracker tag isn't on the home page yet."]
        : ["wait", "Waiting for its first visit."];
  const keyRow: [Tone, string] = c?.ping?.ok
    ? ["ok", `Its key works${m.lastSeenAt ? ` (last heard from ${ago(m.lastSeenAt)})` : ""}.`]
    : c?.ping?.reached
      ? ["bad", "The site answered, but Advatar didn't accept it. Check ADVATAR_CLIENT_KEY and ADVATAR_INGEST_URL in Vercel, then redeploy."]
      : c?.ping
        ? ["bad", "The site doesn't have /api/advatar/ping yet, or the latest version isn't live. Merge Claude Code's work and redeploy."]
        : m.lastSeenAt
          ? ["ok", `Last heard from ${ago(m.lastSeenAt)}.`]
          : ["wait", "Not checked yet."];

  return (
    <div className="mp-conn" data-testid="mp-conn">
      <b>Connection to the Advatar CRM</b>
      <ul className="mp-rows">
        <Row tone={liveRow[0]} title="Online" text={liveRow[1]} />
        <Row tone={trackerRow[0]} title="Visitor tracker" text={trackerRow[1]} />
        {m.hasCode && <Row tone={keyRow[0]} title="Leads connection" text={keyRow[1]} />}
      </ul>
      <div className="bd-build-row">
        <button type="button" className="btn" onClick={check} disabled={pending}>
          {pending ? "Checking…" : "Check connection"}
        </button>
        {c && <span className="bd-hint" suppressHydrationWarning>Checked {ago(c.at)}</span>}
      </div>
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

function PortalSwitch({ site, projectId, clientName, clientId }: { site: SiteView; projectId: string; clientName: string | null; clientId: string | null }) {
  const [on, setOn] = useState(site.manual.portalButton);
  const [stats, setStats] = useState(site.manual.portalStats);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!clientId) return <p className="bd-hint">Link this to a client to give them a button to it on their portal.</p>;
  return (
    <div className="mp-portal">
      <label className="pe-switch">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          data-testid="mp-portal"
          onChange={(e) => {
            const v = e.target.checked;
            setOn(v);
            start(async () => {
              const res = await portalButtonAction(projectId, site.id, v);
              if (!res.ok) {
                setOn(!v);
                setError(res.error);
              }
            });
          }}
        />
        Show a button to this {WHAT[site.role]} on {clientName ? `${clientName}'s` : "the client's"} portal
      </label>
      <p className="bd-hint">They get a card on their home page that opens it in a new tab.</p>
      {on && (
        <>
          <label className="pe-switch">
            <input
              type="checkbox"
              checked={stats}
              disabled={pending || !site.manual.phase2}
              data-testid="mp-portal-stats"
              onChange={(e) => {
                const v = e.target.checked;
                setStats(v);
                start(async () => {
                  const res = await portalStatsAction(projectId, site.id, v);
                  if (!res.ok) {
                    setStats(!v);
                    setError(res.error);
                  }
                });
              }}
            />
            Also show this month’s visitors and leads on that card
          </label>
          <p className="bd-hint">{site.manual.phase2 ? "Just the two numbers. Off unless you turn it on." : "Needs the 0079 database update."}</p>
        </>
      )}
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

function LeadsAndKey({ site, projectId, clientId, origin, patch }: { site: SiteView; projectId: string; clientId: string | null; origin: string | null; patch: (s: SiteView) => void }) {
  const l = site.leads;
  const [pending, start] = useTransition();
  return (
    <div className="mp-leads">
      <p>
        {l.count} lead{l.count === 1 ? "" : "s"} so far
        {clientId && l.count > 0 && (
          <>
            {" · "}
            <Link href={`/app/clients/${clientId}?tab=website&wt=leads`}>See them →</Link>
          </>
        )}
      </p>
      <label className="pe-switch">
        <input
          type="checkbox"
          checked={l.notify}
          disabled={pending}
          onChange={(e) => {
            const v = e.target.checked;
            start(async () => {
              const res = await notifyLeadsAction(projectId, site.id, v);
              if (res.ok) {
                const next = res.sites.find((s) => s.id === site.id);
                if (next) patch(next);
              }
            });
          }}
        />
        Tell me about each new lead
      </label>
      {site.manual.hasCode && <EnvTable site={site} projectId={projectId} origin={origin} needsDatabase={false} />}
    </div>
  );
}

const CHANGE_EXAMPLES: Record<Role, string[]> = {
  site: ["Make the main button green", "Add a WhatsApp button to every page", "Add a page about our volunteers"],
  crm: ["Add a 'Ring size' field to each lead", "Email me when a new lead comes in", "Add a stage called 'Viewing booked'"],
};

/** Changes as ready prompts for Claude Code, and which are done. */
function ChangesBox({ site, projectId, ctx, connector, patch }: { site: SiteView; projectId: string; ctx: ManualCtx; connector: Connector; patch: (s: SiteView) => void }) {
  const m = site.manual;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const open = m.changes.filter((c) => c.status === "open");
  const done = m.changes.filter((c) => c.status === "done");
  const history = done.map((c) => c.note || c.request);

  const promptFor = (request: string) =>
    changePrompt({
      role: site.role,
      name: ctx.name,
      clientName: ctx.clientName,
      liveUrl: site.liveUrl,
      summary: ctx.summary,
      history,
      request,
      hasDatabase: ctx.linked ? null : site.database,
      connector,
    });

  function add() {
    setError(null);
    start(async () => {
      const res = await addChangeAction(projectId, site.id, text);
      if (!res.ok) return setError(res.error);
      patch({ ...site, manual: { ...m, changes: [res.change, ...m.changes] } });
      setText("");
    });
  }

  function finish(id: string, status: "done" | "dropped") {
    setError(null);
    start(async () => {
      const res = await finishChangeAction(projectId, site.id, id, status, notes[id] ?? "");
      if (!res.ok) return setError(res.error);
      patch({ ...site, manual: { ...m, changes: m.changes.map((c) => (c.id === id ? res.change : c)) } });
    });
  }

  return (
    <div className="bp-ask mp-changes" data-testid="mp-changes">
      <label className="bd-label" htmlFor={`mp-ask-${site.id}`}>
        Ask for a change{site.role === "crm" ? " to the CRM" : ""}
      </label>
      <textarea id={`mp-ask-${site.id}`} rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say what you'd like, as you'd tell a designer. One change at a time works best." />
      <div className="bd-chips">
        {CHANGE_EXAMPLES[site.role].map((e) => (
          <button key={e} type="button" className="bd-chip" onClick={() => setText(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className="bd-build-row">
        <button type="button" className="btn btn-primary" disabled={pending || text.trim().length < 3} onClick={add}>
          Make the prompt
        </button>
      </div>
      <p className="bd-hint">You get a ready prompt to paste into Claude Code with this {WHAT[site.role]}'s code. When it's merged and live, mark it done here.</p>

      {open.length > 0 && (
        <ol className="mp-change-list">
          {open.map((c) => {
            const p = promptFor(c.request);
            return (
              <li key={c.id} data-testid="mp-change-open">
                <p className="mp-change-req">“{c.request}”</p>
                <div className="bd-build-row">
                  <CopyButton text={p} label="Copy the prompt" className="btn btn-primary" />
                </div>
                <details className="bd-instruction">
                  <summary>See the prompt</summary>
                  <pre>{p}</pre>
                </details>
                <label className="pe-field">
                  <span className="bd-label">Its “WHAT CHANGED” line (optional)</span>
                  <input value={notes[c.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))} placeholder="WHAT CHANGED: …" />
                </label>
                <div className="bd-build-row">
                  <button type="button" className="btn" onClick={() => finish(c.id, "done")} disabled={pending}>
                    Done: it's live
                  </button>
                  <button type="button" className="btn" onClick={() => finish(c.id, "dropped")} disabled={pending}>
                    Not doing it
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {done.length > 0 && (
        <details className="bp-history">
          <summary>Changes made · {done.length}</summary>
          <ol>
            {done.map((c) => (
              <li key={c.id}>
                <div className="bp-h-top">
                  <b>“{c.request}”</b>
                  <time>{c.doneAt ? new Date(c.doneAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}</time>
                </div>
                {c.note && <p>{c.note}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}

/** A site we don't have the code for: just the tracker tag, and where to paste it. */
function NoCodeBox({ origin, publicId }: { origin: string | null; publicId: string }) {
  const tag = trackerTag(origin, publicId);
  return (
    <div className="mp-nocode">
      <b>Add the visitor tracker to the site</b>
      <p className="bd-help">Paste this one line into the site's header settings. It sets no cookies and doesn't change how the site looks.</p>
      <div className="mp-tag">
        <code className="mp-code" data-testid="mp-tag">
          {tag}
        </code>
        <CopyButton text={tag} label="Copy" className="btn mp-mini" />
      </div>
      <ul className="mp-platforms">
        {NO_CODE_HELP.map((p) => (
          <li key={p.name}>
            <b>{p.name}:</b> {p.where}
          </li>
        ))}
      </ul>
      <p className="bd-hint">Leads from its forms need the site's code. If it's ever moved to GitHub, tick “We have its code” in the details above and you'll get a prompt that connects them.</p>
    </div>
  );
}

interface PackItem {
  id: string;
  title: string;
  body: React.ReactNode;
  /** Can't be ticked yet (e.g. the brief check hasn't passed). */
  locked?: boolean;
}

/**
 * A website + CRM app (0085): "Check the brief", then the nine prompts,
 * with the database and Vercel steps where they're needed.
 */
function appSteps(pack: ReturnType<typeof appPack>, site: SiteView, projectId: string, ctx: ManualCtx, repoName: string): PackItem[] {
  const items: PackItem[] = [];
  const g = pack.gate;
  items.push({
    id: "check",
    title: "Check the brief",
    locked: true,
    body: (
      <div className="mp-gate" data-testid="mp-gate" data-ok={g.ok ? "" : undefined}>
        {g.ok ? (
          <p>
            <b>The brief passes.</b> {g.roles.length} logins ({g.roles.map((r) => r.who.trim()).join(", ")}), {g.metrics.length} business numbers. The prompts below are made from it, so
            change the brief first if anything is wrong.
          </p>
        ) : (
          <>
            <p>
              <b>Fix these in the brief first.</b> The prompts appear once it passes.
            </p>
            <ul className="mp-gate-list">
              {g.problems.map((p) => (
                <li key={p} data-tone="bad">
                  {p}
                </li>
              ))}
            </ul>
          </>
        )}
        {g.warnings.length > 0 && (
          <ul className="mp-gate-list">
            {g.warnings.map((w) => (
              <li key={w} data-tone="warn">
                {w}
              </li>
            ))}
          </ul>
        )}
      </div>
    ),
  });
  if (!g.ok) return items;
  const phase = (p: AppPhase): PackItem => ({
    id: p.id,
    title: `Step ${p.n}: ${p.title}`,
    body: (
      <>
        <p>{p.short}</p>
        <p className="bd-hint">
          {p.n === 0
            ? "Paste it into the Claude Code chat. It writes PLAN.md and stops. Read the plan (open the pull request, then PLAN.md), reply OK or say what to change, then merge it."
            : "Paste it into the same Claude Code chat (or a new one on the same repository). When it gives you a pull request link, open it and press Merge."}
          {/(Foundation|area|Payments)/.test(p.title) ? " If it gives you PASTE and VERIFY SQL, run them in Supabase (SQL Editor) before merging: every VERIFY line should say OK." : ""}
        </p>
        <div className="bd-build-row">
          <CopyButton text={p.prompt} label={`Copy step ${p.n}`} className="btn btn-primary" testId={`mp-copy-${p.id}`} />
        </div>
        <details className="bd-instruction">
          <summary>See the prompt</summary>
          <pre data-testid={`mp-prompt-${p.id}`}>{p.prompt}</pre>
        </details>
      </>
    ),
  });
  const [p0, p1, ...rest] = pack.phases;
  items.push(phase(p0));
  items.push({
    id: "database",
    title: "Make its database on Supabase",
    body: (
      <>
        <p>
          Before step 1: a new project named <code className="mp-code">{repoName}</code>, region London. Step 1 gives you the SQL to run in it.
        </p>
        <a className="btn" href="https://supabase.com/dashboard/new" target="_blank" rel="noreferrer">
          Open Supabase ↗
        </a>
      </>
    ),
  });
  items.push(phase(p1));
  items.push({
    id: "vercel",
    title: "Put it online with Vercel",
    body: (
      <>
        <p>Import the repository, open Environment Variables, add these, then press Deploy. From now on every merge goes live by itself.</p>
        <EnvTable site={site} projectId={projectId} origin={ctx.origin} needsDatabase={true} />
        <a className="btn" href="https://vercel.com/new" target="_blank" rel="noreferrer">
          Open Vercel ↗
        </a>
      </>
    ),
  });
  for (const p of rest) items.push(phase(p));
  return items;
}
