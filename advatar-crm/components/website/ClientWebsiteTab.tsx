"use client";

import Link from "next/link";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { connectSiteAction, type ConnectInput } from "@/app/app/clients/[id]/website-actions";
import { ManualSite, type ManualCtx } from "@/components/builder/ManualSite";
import { slugify } from "@/lib/builder/brief";
import type { SiteView } from "@/lib/builder/jobs";
import type { ClientWebsite, WebSite } from "@/lib/client-website";

/**
 * A client's Website tab (Phase 3). One place for their website and
 * their CRM:
 *   - nothing yet: connect their website, their CRM or both, or build
 *     one with us (the Builder, with this client picked);
 *   - connected: Overview, Visitors, Leads and Search & SEO.
 * The CEO and operations managers see all of it; connecting, keys and
 * changes are the CEO's (0075, 0078).
 */

export type WebsiteSubTab = "overview" | "visitors" | "leads" | "seo";
type Mode = "website" | "crm" | "both";

const SUBTABS: { id: WebsiteSubTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "visitors", label: "Visitors" },
  { id: "leads", label: "Leads" },
  { id: "seo", label: "Search & SEO" },
];

const WHAT = { site: "Website", crm: "CRM" } as const;

export function ClientWebsiteTab({
  clientId,
  clientName,
  isCeo,
  origin,
  data,
  views,
  initial,
  visitors,
  leads,
  seo,
}: {
  clientId: string;
  clientName: string;
  isCeo: boolean;
  origin: string | null;
  data: ClientWebsite;
  /** The connect steps for each linked project (CEO only). */
  views: Record<string, SiteView[]>;
  initial: WebsiteSubTab;
  visitors: ReactNode;
  leads: ReactNode;
  seo: ReactNode;
}) {
  const [sub, setSub] = useState<WebsiteSubTab>(initial);
  const hasAny = data.sites.length > 0;

  if (!data.available) {
    return (
      <div className="cw" data-testid="client-website-tab">
        <p className="cw-note">The website tools need the Builder&rsquo;s database updates (0075 to 0079) before they can be used.</p>
      </div>
    );
  }

  if (!hasAny) {
    return (
      <div className="cw" data-testid="client-website-tab">
        {data.building.length > 0 && <Building data={data} isCeo={isCeo} />}
        <ConnectChooser clientId={clientId} clientName={clientName} isCeo={isCeo} has={{ site: false, crm: false }} building={data.building.length > 0} />
      </div>
    );
  }

  const panel = sub === "visitors" ? visitors : sub === "leads" ? leads : sub === "seo" ? seo : null;
  const emptyText: Record<Exclude<WebsiteSubTab, "overview">, string> = {
    visitors: data.hasWebsite
      ? "No visitors counted yet. They show here once the tracker line is on their website (Overview → Connect, key and changes)."
      : "Visitors are counted on a website. Connect their website to see them here.",
    leads: "No leads yet. They arrive here once their website or CRM sends them in with its key.",
    seo: "Search & SEO shows once their website is connected.",
  };

  return (
    <div className="cw" data-testid="client-website-tab">
      <div className="cw-subtabs" role="tablist" aria-label="Website">
        {SUBTABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={sub === t.id}
            className="cw-subtab"
            data-testid={`cw-tab-${t.id}`}
            onClick={() => {
              setSub(t.id);
              // Keep the address in step, so a refresh or a shared link lands here.
              try {
                const u = new URL(window.location.href);
                u.searchParams.set("tab", "website");
                u.searchParams.set("wt", t.id);
                window.history.replaceState(null, "", u.toString());
              } catch {
                /* not important */
              }
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {sub === "overview" ? (
        <Overview clientId={clientId} clientName={clientName} isCeo={isCeo} origin={origin} data={data} views={views} />
      ) : panel ? (
        <div data-testid={`cw-panel-${sub}`}>{panel}</div>
      ) : (
        <p className="cw-note" data-testid={`cw-empty-${sub}`}>
          {emptyText[sub]}
        </p>
      )}
    </div>
  );
}

/* ---------- Nothing connected yet ---------- */

function ConnectChooser({
  clientId,
  clientName,
  isCeo,
  has,
  building,
  compact = false,
}: {
  clientId: string;
  clientName: string;
  isCeo: boolean;
  has: { site: boolean; crm: boolean };
  building: boolean;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const options: { id: Mode; title: string; text: string }[] = [];
  if (!has.site) options.push({ id: "website", title: "Connect their website", text: "Count visitors with our tracker line, and see their Google search numbers." });
  if (!has.crm) options.push({ id: "crm", title: "Connect their CRM", text: "Their CRM sends us each new lead, and tells us when one is booked or won." });
  if (!has.site && !has.crm) options.push({ id: "both", title: "Connect both", text: "A website and a separate CRM, connected together in one go." });

  return (
    <section className={compact ? "cw-connect cw-connect-compact" : "cw-connect"} data-testid="cw-connect">
      {!compact && (
        <>
          <h2 className="cw-h">Connect {clientName}&rsquo;s website or CRM</h2>
          <p className="cw-lead">
            Once it&rsquo;s connected, their visitors, leads and Google search numbers show here, and in Performance.
            {!isCeo && " Only the CEO can connect one."}
          </p>
        </>
      )}
      <div className="cw-cards">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="cw-card"
            aria-pressed={mode === o.id}
            disabled={!isCeo}
            data-testid={`cw-connect-${o.id}`}
            onClick={() => setMode(mode === o.id ? null : o.id)}
          >
            <span className="cw-card-title">{o.title}</span>
            <span className="cw-card-text">{o.text}</span>
          </button>
        ))}
        {!compact && !building && (
          <Link href={`/app/builder/new?client=${clientId}`} className="cw-card cw-card-build" data-testid="cw-build" aria-disabled={!isCeo} onClick={(e) => !isCeo && e.preventDefault()}>
            <span className="cw-card-title">Not made yet? Build it with us &rarr;</span>
            <span className="cw-card-text">Opens the Builder with {clientName} already picked. It&rsquo;s connected from the start.</span>
          </Link>
        )}
      </div>
      {!isCeo && <p className="cw-note">Connecting a website or CRM, and making its key, is for the CEO.</p>}
      {isCeo && mode && <ConnectForm key={mode} clientId={clientId} mode={mode} onCancel={() => setMode(null)} />}
    </section>
  );
}

function ConnectForm({ clientId, mode, onCancel }: { clientId: string; mode: Mode; onCancel: () => void }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [crmUrl, setCrmUrl] = useState("");
  const [leadUrl, setLeadUrl] = useState("");
  const [hasCode, setHasCode] = useState(true);
  const [crmHasCode, setCrmHasCode] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const needsCrm = mode !== "website";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const input: ConnectInput =
      mode === "crm"
        ? { kind: "crm", url, hasCode, leadUrl }
        : mode === "both"
          ? { kind: "both", url, hasCode, crmUrl, crmHasCode, leadUrl }
          : { kind: "website", url, hasCode };
    start(async () => {
      const res = await connectSiteAction(clientId, input);
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  const codeQuestion = (label: string, value: boolean, set: (v: boolean) => void, name: string) => (
    <div className="pe-field" role="group" aria-label={label}>
      <span className="bd-label">{label}</span>
      <label className="lf-radio">
        <input type="radio" name={name} checked={value} onChange={() => set(true)} /> We have its code on GitHub (Claude Code connects it properly)
      </label>
      <label className="lf-radio">
        <input type="radio" name={name} checked={!value} onChange={() => set(false)} /> No code (Wix, Squarespace and the like: we add one line)
      </label>
    </div>
  );

  return (
    <form className="cw-form" onSubmit={submit} data-testid="cw-form">
      <div className="lf-grid">
        <label className="pe-field">
          <span className="bd-label">{mode === "crm" ? "The CRM's address" : "The website's address"}</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={mode === "crm" ? "https://crm.theirbusiness.co.uk" : "https://theirbusiness.co.uk"} inputMode="url" data-testid="cw-url" />
        </label>
        {mode === "both" && (
          <label className="pe-field">
            <span className="bd-label">The CRM&rsquo;s address</span>
            <input value={crmUrl} onChange={(e) => setCrmUrl(e.target.value)} placeholder="https://crm.theirbusiness.co.uk" inputMode="url" data-testid="cw-crm-url" />
          </label>
        )}
        {needsCrm && (
          <label className="pe-field">
            <span className="bd-label">Opening one lead in their CRM (optional)</span>
            <input value={leadUrl} onChange={(e) => setLeadUrl(e.target.value)} placeholder="https://crm.theirbusiness.co.uk/leads/{external_id}" data-testid="cw-lead-url" />
          </label>
        )}
      </div>
      {needsCrm && <p className="cw-hint">The lead link lets the team jump from a lead here straight to it in their CRM. Put {"{external_id}"} where the lead&rsquo;s number goes.</p>}
      {codeQuestion(mode === "both" ? "The website's code" : "Its code", hasCode, setHasCode, "cw-code")}
      {mode === "both" && codeQuestion("The CRM's code", crmHasCode, setCrmHasCode, "cw-crm-code")}
      <div className="bd-build-row">
        <button type="submit" className="btn btn-primary" disabled={pending || !url.trim() || (mode === "both" && !crmUrl.trim())} data-testid="cw-submit">
          {pending ? "Connecting…" : mode === "both" ? "Add both" : mode === "crm" ? "Add their CRM" : "Add their website"}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
      {error && (
        <p className="dl-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/* ---------- A build of ours in progress ---------- */

function Building({ data, isCeo }: { data: ClientWebsite; isCeo: boolean }) {
  return (
    <section className="cw-building" data-testid="cw-building">
      {data.building.map((b) => (
        <div key={b.id} className="cw-build-row">
          <div>
            <span className="cw-kicker">We&rsquo;re building their {b.kind === "both" ? "website and CRM" : b.kind === "crm" ? "CRM" : "website"}</span>
            <strong className="cw-build-name">{b.name}</strong>
            <span className="cw-build-status">
              {b.statusText}
              {b.updatedAgo ? ` · updated ${b.updatedAgo}` : ""}
            </span>
          </div>
          {isCeo && (
            <Link href={`/app/builder/${b.id}`} className="btn" data-testid="cw-open-build">
              Open in Builder
            </Link>
          )}
        </div>
      ))}
    </section>
  );
}

/* ---------- Connected ---------- */

function Overview({
  clientId,
  clientName,
  isCeo,
  origin,
  data,
  views,
}: {
  clientId: string;
  clientName: string;
  isCeo: boolean;
  origin: string | null;
  data: ClientWebsite;
  views: Record<string, SiteView[]>;
}) {
  const [more, setMore] = useState(false);
  const missing = !data.hasWebsite || !data.hasCrm;
  return (
    <div className="cw-overview">
      {data.building.length > 0 && <Building data={data} isCeo={isCeo} />}
      <div className="cw-sites">
        {data.sites.map((s) => (
          <SiteCard key={s.id} site={s} clientId={clientId} clientName={clientName} isCeo={isCeo} origin={origin} view={views[s.projectId]?.find((v) => v.id === s.id) ?? null} many={(views[s.projectId]?.length ?? 0) > 1} />
        ))}
      </div>
      {missing && isCeo && (
        <div className="cw-more">
          <button type="button" className="btn" onClick={() => setMore((v) => !v)} aria-expanded={more} data-testid="cw-add-other">
            {data.hasWebsite ? "Connect their CRM too" : "Connect their website too"}
          </button>
          {more && <ConnectChooser clientId={clientId} clientName={clientName} isCeo={isCeo} has={{ site: data.hasWebsite, crm: data.hasCrm }} building={data.building.length > 0} compact />}
        </div>
      )}
    </div>
  );
}

function SiteCard({
  site,
  clientId,
  clientName,
  isCeo,
  origin,
  view,
  many,
}: {
  site: WebSite;
  clientId: string;
  clientName: string;
  isCeo: boolean;
  origin: string | null;
  view: SiteView | null;
  many: boolean;
}) {
  const [current, setCurrent] = useState<SiteView | null>(view);
  const check = site.check;
  const health = !check
    ? { ok: null as boolean | null, text: "Not checked yet" }
    : check.live.ok
      ? { ok: true, text: `Loads fine${site.checkedAgo ? ` (checked ${site.checkedAgo})` : ""}` }
      : { ok: false, text: `Doesn't load${check.live.status ? ` (error ${check.live.status})` : check.live.error ? ` (${check.live.error})` : ""}` };
  const heard = [site.trackerSeenAt ? { t: site.trackerSeenAt, a: site.trackerAgo } : null, site.lastSeenAt ? { t: site.lastSeenAt, a: site.lastSeenAgo } : null]
    .filter(Boolean)
    .sort((a, b) => (a!.t < b!.t ? 1 : -1))[0];
  const ticks: { label: string; done: boolean; hint: string }[] = [];
  if (site.role === "site") ticks.push({ label: "Visitors seen", done: !!site.trackerSeenAt, hint: "The tracker line is on the site and counting" });
  if (site.hasCode) ticks.push({ label: `${WHAT[site.role]} checked in`, done: !!site.lastSeenAt, hint: "It reached us with its key" });
  ticks.push({ label: "First lead", done: site.leadCount > 0, hint: "A lead arrived from it" });

  const ctx: ManualCtx = useMemo(
    () => ({
      name: site.projectName,
      clientName,
      clientId,
      instruction: "",
      summary: null,
      origin,
      templates: { site: null, crm: null },
      slug: slugify(clientName || site.projectName),
      linked: true,
    }),
    [site.projectName, clientName, clientId, origin]
  );

  return (
    <article className="cw-site" data-testid={`cw-site-${site.role}`}>
      <header className="cw-site-top">
        <span className="cw-kicker">{WHAT[site.role]}</span>
        <span className={site.connected ? "pill pill-ok" : "pill"}>{site.connected ? "Connected" : "Not heard from yet"}</span>
        {site.mode !== "linked" && <span className="pill">Built by us</span>}
      </header>
      <a href={site.url} target="_blank" rel="noreferrer" className="cw-site-url">
        {site.url.replace(/^https?:\/\//, "")} &#8599;
      </a>
      <dl className="cw-facts">
        <div>
          <dt>Last heard from</dt>
          <dd>{heard?.a ?? "Not yet"}</dd>
        </div>
        <div>
          <dt>Health</dt>
          <dd className={health.ok === false ? "cw-bad" : health.ok ? "cw-good" : undefined}>{health.text}</dd>
        </div>
        <div>
          <dt>Leads</dt>
          <dd>{site.leadCount}</dd>
        </div>
        {check && check.tag !== null && site.role === "site" && (
          <div>
            <dt>Tracker line</dt>
            <dd className={check.tag ? "cw-good" : "cw-bad"}>{check.tag ? "Found on the page" : "Not found on the page"}</dd>
          </div>
        )}
      </dl>
      <ul className="cw-ticks" aria-label="Connection">
        {ticks.map((t) => (
          <li key={t.label} className={t.done ? "cw-tick cw-tick-done" : "cw-tick"} title={t.hint}>
            <span aria-hidden="true">{t.done ? "✓" : "○"}</span> {t.label}
          </li>
        ))}
      </ul>
      {isCeo && site.mode !== "linked" && (
        <div className="bd-build-row">
          <Link href={`/app/builder/${site.projectId}`} className="btn">
            Open in Builder
          </Link>
        </div>
      )}
      {isCeo && site.mode === "linked" && current && (
        <details className="cw-steps" open={!site.connected} data-testid="cw-steps">
          <summary>Connect, key and changes</summary>
          <ManualSite site={current} projectId={site.projectId} ctx={ctx} otherPart={null} many={many} patch={setCurrent} />
        </details>
      )}
    </article>
  );
}
