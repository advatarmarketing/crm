"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ServiceStory } from "@/components/service/ServiceStory";
import { ICONS, type IconName } from "@/lib/proposals/content";
import { GROUP_LABELS, emptyDeliverables, newId, type Deliverables, type ItemTag, type ServicePrice, type ServiceSection, type ServiceStory as Story } from "@/lib/service-view";
import {
  applyProposalAction,
  applyTemplateAction,
  clearServiceAction,
  saveServiceAction,
  setServicePriceAction,
  setServiceShownAction,
} from "@/app/app/clients/[id]/service-actions";

export interface SetupOption {
  id: string;
  title: string;
  sub: string;
  packages: { id: string; name: string }[];
  chosen: string | null;
  suggested?: boolean;
}

interface Props {
  clientId: string;
  clientName: string;
  available: boolean;
  canEdit: boolean;
  deliverables: Deliverables | null;
  origin: "saved" | "paid" | null;
  shown: boolean;
  sourceLabel: string;
  proposals: SetupOption[];
  templates: SetupOption[];
  /** The proposal's words and pictures per area (0084). */
  story: Story;
  /** What they pay, worked out on the server; null when not known. */
  price: ServicePrice | null;
  /** Whether the client sees the price (0084). Off by default. */
  showPrice: boolean;
  /** false before 0084. */
  priceSwitch: boolean;
  /** The price comes from the Payment agreement, which only the CEO may see. */
  priceWithheld?: boolean;
  who: { business: string; firstName: string | null };
}

type Mode = "view" | "choose" | "edit";

/**
 * The "Your service" box at the top of a client's Package tab: what
 * the client sees, where it came from, every way to set it up (from
 * any proposal, from a template, or typed in), and whether the client
 * sees what they pay at the end (0084, off by default).
 */
export function ServiceSetup(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<Deliverables>(p.deliverables ?? emptyDeliverables());

  const run = (fn: () => Promise<{ error: string | null }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });

  if (!p.available) {
    return (
      <section className="ss">
        <h2 className="vm-title">What the client sees: &ldquo;Your service&rdquo;</h2>
        <p className="card card-pad ss-warn">
          <strong>Needs database update 0080.</strong> Run it in Supabase (see WHICH_MIGRATIONS.sql), then you can set this up for every client.
        </p>
      </section>
    );
  }

  return (
    <section className="ss" data-testid="service-setup">
      <h2 className="vm-title">What the client sees: &ldquo;Your service&rdquo;</h2>

      {mode === "view" && (
        <>
          <div className={`card card-pad ss-status${p.deliverables ? "" : " ss-warn"}`}>
            {p.deliverables ? (
              <p>
                {p.shown ? "Showing in their portal under " : "Hidden from the client. Normally under "}
                <strong>Your service</strong>, {p.showPrice && (p.price || p.priceWithheld) ? "with what they pay at the end." : "with no prices."} <span className="vm-hint">{p.sourceLabel}</span>
              </p>
            ) : (
              <p data-testid="service-missing">
                <strong>Not set up yet.</strong> {p.clientName} has no &ldquo;Your service&rdquo; page. Set it up from their proposal, a template, or type it in.
              </p>
            )}
            {p.canEdit && (
              <div className="ss-actions">
                <button type="button" className={`btn${p.deliverables ? "" : " btn-primary"}`} onClick={() => setMode("choose")} data-testid="service-choose">
                  {p.deliverables ? "Use a different proposal" : "Set it up"}
                </button>
                {p.deliverables && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setDraft(p.deliverables!);
                      setMode("edit");
                    }}
                    data-testid="service-edit"
                  >
                    Edit what they see
                  </button>
                )}
                {p.origin === "saved" && (
                  <button type="button" className="btn" disabled={pending} onClick={() => run(() => setServiceShownAction(p.clientId, !p.shown))} data-testid="service-toggle">
                    {p.shown ? "Hide from client" : "Show to client"}
                  </button>
                )}
                {p.origin === "saved" && (
                  <button
                    type="button"
                    className="btn"
                    disabled={pending}
                    onClick={() => {
                      if (confirm("Remove what's set up here? If they paid through a proposal, that shows again instead.")) run(() => clearServiceAction(p.clientId));
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            )}
          </div>
          {p.deliverables && <PriceSwitch {...p} pending={pending} onChange={(on) => run(() => setServicePriceAction(p.clientId, on))} />}
          {p.deliverables && (
            <details className="card card-pad" open>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Preview what they see</summary>
              <div style={{ marginTop: 14 }}>
                <ServiceStory d={p.deliverables} story={p.story} price={p.price} audience="team" showPrice={p.showPrice} who={p.who} />
              </div>
            </details>
          )}
        </>
      )}

      {mode === "choose" && (
        <Choose
          {...p}
          pending={pending}
          onCancel={() => setMode("view")}
          onProposal={(id, pkg) => run(() => applyProposalAction(p.clientId, id, pkg), () => setMode("view"))}
          onTemplate={(id, pkg) => run(() => applyTemplateAction(p.clientId, id, pkg), () => setMode("view"))}
          onBlank={() => {
            setDraft({ ...emptyDeliverables(), sections: [blankSection()] });
            setMode("edit");
          }}
        />
      )}

      {mode === "edit" && (
        <Editor
          draft={draft}
          setDraft={setDraft}
          pending={pending}
          onCancel={() => {
            setError(null);
            setMode("view");
          }}
          onSave={() => run(() => saveServiceAction(p.clientId, draft), () => setMode("view"))}
        />
      )}

      {error && (
        <p className="ss-err" role="alert" data-testid="service-error">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * "Show the price to the client": off by default. Greyed out, with the
 * reason, until there's a price to show or while 0084 isn't run.
 */
function PriceSwitch(p: Props & { pending: boolean; onChange: (on: boolean) => void }) {
  const where = p.price?.from === "proposal" ? "the proposal they paid" : "the Payment agreement on their Info tab";
  const amount = p.price ? `${p.price.amount}${p.price.per ? ` ${p.price.per}` : ""}` : "";
  const reason = !p.priceSwitch
    ? "Needs database update 0084 first (see WHICH_MIGRATIONS.sql)."
    : p.priceWithheld
      ? `Their price comes from the Payment agreement, which only the CEO can see, so only the CEO can change this. It's ${p.showPrice ? "on: the client sees it" : "off: the client doesn't see it"}.`
      : !p.price
      ? "There's no price to show yet: they didn't pay through a proposal and there's no Payment agreement on their Info tab. Add the agreement there first."
      : !p.canEdit
        ? "Only the CEO, or an operations manager on this client, can change this."
        : null;
  const blocked = !p.priceSwitch || !p.price || !p.canEdit || !!p.priceWithheld;
  return (
    <div className={`card card-pad ss-price${blocked ? " is-blocked" : ""}`} data-testid="service-price-switch">
      <label className="ss-switch">
        <input
          type="checkbox"
          role="switch"
          checked={p.showPrice && (!!p.price || !!p.priceWithheld)}
          disabled={blocked || p.pending}
          onChange={(e) => p.onChange(e.target.checked)}
          data-testid="service-price-toggle"
        />
        <span className="ss-switch-track" aria-hidden="true" />
        <span className="ss-switch-text">
          <strong>Show the price to the client</strong>
          <small data-testid="service-price-reason">
            {reason ??
              (p.showPrice
                ? `On: the end of their page shows ${amount}, from ${where}.`
                : `Off: they don't see what they pay. Turn on to show ${amount} (from ${where}) at the end.`)}
          </small>
        </span>
      </label>
    </div>
  );
}

function blankSection(): ServiceSection {
  return { id: newId(), group: GROUP_LABELS[0], title: "", icon: "check", items: [{ id: newId(), label: "", detail: "", tag: null }], note: "" };
}

function Choose(
  p: Props & {
    pending: boolean;
    onCancel: () => void;
    onProposal: (id: string, pkg: string) => void;
    onTemplate: (id: string, pkg: string) => void;
    onBlank: () => void;
  }
) {
  const [tab, setTab] = useState<"proposal" | "template">(p.proposals.length || !p.templates.length ? "proposal" : "template");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<SetupOption | null>(null);
  const [pkg, setPkg] = useState<string>("");
  const list = tab === "proposal" ? p.proposals : p.templates;
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = list.filter((o) => words.every((w) => `${o.title} ${o.sub}`.toLowerCase().includes(w)));
    return [...hits.filter((o) => o.suggested), ...hits.filter((o) => !o.suggested)].slice(0, 60);
  }, [list, q]);

  const pick = (o: SetupOption) => {
    setPicked(o);
    setPkg(o.chosen && o.packages.some((x) => x.id === o.chosen) ? o.chosen : o.packages.length === 1 ? o.packages[0].id : "");
  };

  return (
    <div className="card card-pad ss-choose" data-testid="service-chooser">
      <div className="ss-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "proposal"} className={`btn${tab === "proposal" ? " btn-primary" : ""}`} onClick={() => { setTab("proposal"); setPicked(null); }}>
          From a proposal
        </button>
        <button type="button" role="tab" aria-selected={tab === "template"} className={`btn${tab === "template" ? " btn-primary" : ""}`} onClick={() => { setTab("template"); setPicked(null); }}>
          From a template
        </button>
        <button type="button" className="btn" onClick={p.onBlank} data-testid="service-blank">
          Type it in
        </button>
      </div>

      <p className="vm-hint" style={{ margin: 0 }}>
        {tab === "proposal"
          ? "Any proposal, whatever business name it was made under. Pick it, then the package they're on. Prices are never shown to the client."
          : "Start from a saved proposal template, then pick the package. You can edit every line after."}
      </p>

      <div className="ss-field">
        <label htmlFor="ss-search">Search</label>
        <input id="ss-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "proposal" ? "Business name…" : "Template name…"} data-testid="service-search" />
      </div>

      {shown.length ? (
        <ul className="ss-list" data-testid="service-options">
          {shown.map((o) => (
            <li key={o.id}>
              <button type="button" aria-pressed={picked?.id === o.id} onClick={() => pick(o)}>
                <span>
                  {o.title} {o.suggested && <span className="pill pill-accent ss-suggest">Looks like theirs</span>}
                </span>
                <small>{o.sub}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="vm-hint" style={{ margin: 0 }}>
          {list.length ? "Nothing matches that search." : tab === "proposal" ? "No proposals yet." : "No templates yet. Save one from any proposal (Save as template)."}
        </p>
      )}

      {picked && (
        <div className="ss-field">
          <span className="ss-label">Which package are they on?</span>
          <div className="ss-pkgs">
            {picked.packages.map((x) => (
              <button key={x.id} type="button" className={`btn${pkg === x.id ? " btn-primary" : ""}`} aria-pressed={pkg === x.id} onClick={() => setPkg(x.id)} data-testid={`service-pkg-${x.id}`}>
                {x.name}
                {picked.chosen === x.id ? " (chosen)" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ss-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!picked || !pkg || p.pending}
          onClick={() => picked && (tab === "proposal" ? p.onProposal(picked.id, pkg) : p.onTemplate(picked.id, pkg))}
          data-testid="service-use"
        >
          {p.pending ? "Saving…" : "Use this"}
        </button>
        <button type="button" className="btn" onClick={p.onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Editor({
  draft,
  setDraft,
  pending,
  onCancel,
  onSave,
}: {
  draft: Deliverables;
  setDraft: (d: Deliverables) => void;
  pending: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const set = (patch: Partial<Deliverables>) => setDraft({ ...draft, ...patch });
  const setSec = (i: number, patch: Partial<ServiceSection>) => set({ sections: draft.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const out = arr.slice();
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  };

  return (
    <div className="card card-pad ss-edit" data-testid="service-editor">
      <p className="vm-hint" style={{ margin: 0 }}>
        Write it for the client: what they get and how much of it (&ldquo;16 hours a month&rdquo;, &ldquo;2 shoots a month&rdquo;). Don&rsquo;t put prices here; the page refuses them.
      </p>
      <div className="ss-row">
        <div className="ss-field">
          <label htmlFor="ss-name">Package name</label>
          <input id="ss-name" value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Growth" data-testid="service-name" />
        </div>
        <div className="ss-field">
          <label htmlFor="ss-since">Started on (optional)</label>
          <input id="ss-since" type="date" value={draft.startedOn} onChange={(e) => set({ startedOn: e.target.value })} />
        </div>
      </div>
      <div className="ss-field">
        <label htmlFor="ss-tagline">One line under the name (optional)</label>
        <input id="ss-tagline" value={draft.tagline} maxLength={200} onChange={(e) => set({ tagline: e.target.value })} placeholder="More content, more reach, ads that bring people in." />
      </div>

      {draft.sections.map((s, i) => (
        <div key={s.id} className="ss-sec" data-testid="service-section">
          <div className="ss-sec-head">
            <div className="ss-field">
              <label>Heading</label>
              <input value={s.title} maxLength={100} onChange={(e) => setSec(i, { title: e.target.value })} placeholder="e.g. Filming and editing" data-testid="service-sec-title" />
            </div>
            <div className="ss-field">
              <label>Under</label>
              <select
              aria-label="Which group it's in" value={GROUP_LABELS.includes(s.group) ? s.group : "Other"} onChange={(e) => setSec(i, { group: e.target.value })}>
                {GROUP_LABELS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="ss-mini">
              <select aria-label="Icon" value={s.icon} onChange={(e) => setSec(i, { icon: e.target.value as IconName })}>
                {ICONS.map((ic) => (
                  <option key={ic} value={ic}>
                    {ic}
                  </option>
                ))}
              </select>
              <button type="button" className="btn" aria-label="Move section up" onClick={() => set({ sections: move(draft.sections, i, -1) })}>↑</button>
              <button type="button" className="btn" aria-label="Move section down" onClick={() => set({ sections: move(draft.sections, i, 1) })}>↓</button>
              <button type="button" className="btn" aria-label="Remove section" onClick={() => set({ sections: draft.sections.filter((_, j) => j !== i) })}>✕</button>
            </div>
          </div>

          {s.items.map((it, k) => (
            <div key={it.id} className="ss-item">
              <input aria-label="What it is" value={it.label} maxLength={120} onChange={(e) => setSec(i, { items: s.items.map((x, m) => (m === k ? { ...x, label: e.target.value } : x)) })} placeholder="What it is, e.g. Video editing" data-testid="service-item-label" />
              <input aria-label="How much" value={it.detail} maxLength={200} onChange={(e) => setSec(i, { items: s.items.map((x, m) => (m === k ? { ...x, detail: e.target.value } : x)) })} placeholder="How much, e.g. 16 hours a month" data-testid="service-item-detail" />
              <select aria-label="Label" value={it.tag ?? ""} onChange={(e) => setSec(i, { items: s.items.map((x, m) => (m === k ? { ...x, tag: (e.target.value || null) as ItemTag } : x)) })}>
                <option value="">Included</option>
                <option value="extra">Added extra</option>
                <option value="one-off">One-off</option>
              </select>
              <div className="ss-mini">
                <button type="button" className="btn" aria-label="Move line up" onClick={() => setSec(i, { items: move(s.items, k, -1) })}>↑</button>
                <button type="button" className="btn" aria-label="Remove line" onClick={() => setSec(i, { items: s.items.filter((_, m) => m !== k) })}>✕</button>
              </div>
            </div>
          ))}
          <div className="ss-actions">
            <button type="button" className="btn" onClick={() => setSec(i, { items: [...s.items, { id: newId(), label: "", detail: "", tag: null }] })} data-testid="service-add-item">
              + Add a line
            </button>
          </div>
          <div className="ss-field">
            <label>Pictures or videos (optional): one link per line, starting with https://</label>
            <textarea
              rows={2}
              value={(s.media ?? []).map((m) => m.url).join("\n")}
              onChange={(e) => setSec(i, { media: e.target.value.split("\n").map((url) => ({ url, caption: "" })) })}
              placeholder="Leave empty to use the pictures from the proposal (or a drawn icon)."
              data-testid="service-sec-media"
            />
          </div>
          <div className="ss-field">
            <label>Small note under this section (optional)</label>
            <input value={s.note} maxLength={600} onChange={(e) => setSec(i, { note: e.target.value })} placeholder="e.g. Shoot dates are agreed together." />
          </div>
        </div>
      ))}

      <div className="ss-actions">
        <button type="button" className="btn" onClick={() => set({ sections: [...draft.sections, blankSection()] })} data-testid="service-add-section">
          + Add a section
        </button>
      </div>
      <div className="ss-field">
        <label htmlFor="ss-note">Note at the bottom (optional)</label>
        <textarea id="ss-note" rows={2} maxLength={600} value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Ad spend is paid by you directly to the platforms." />
      </div>
      <div className="ss-actions">
        <button type="button" className="btn btn-primary" disabled={pending} onClick={onSave} data-testid="service-save">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
