"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createBuild } from "@/app/app/builder/actions";
import { TemplateCard } from "@/components/builder/TemplateCard";
import { KIND_LABEL, type BuildKind } from "@/lib/builder/brief";
import type { BuildTemplate } from "@/lib/builder/instruction";
import { BLUEPRINTS, type BlueprintId } from "@/lib/builder/blueprints";

const KIND_CHOICES: { kind: BuildKind; blurb: string }[] = [
  { kind: "website", blurb: "A site that brings in enquiries, bookings or sales." },
  { kind: "crm", blurb: "Somewhere for the client's team to track leads and customers." },
  { kind: "both", blurb: "A website whose leads land straight in the client's own CRM." },
  { kind: "app", blurb: "One app with logins: a public website plus areas for the team, staff and customers (e.g. an online school). Built with Claude Code." },
];

/**
 * New build: what you're making → which template(s) → name and client.
 * For "Website + CRM", a both-in-one template is enough on its own;
 * otherwise you pick a website template and a CRM template.
 */
export function NewBuild({
  templates,
  clients,
  startTemplate,
  startClient,
}: {
  templates: BuildTemplate[];
  clients: { id: string; name: string; stage: string | null }[];
  startTemplate: string | null;
  startClient: string | null;
}) {
  const router = useRouter();
  const first = templates.find((t) => t.id === startTemplate) ?? null;
  const [kind, setKind] = useState<BuildKind | null>(first ? first.kind : null);
  const [mainId, setMainId] = useState<string | null>(first?.id ?? null);
  const [crmId, setCrmId] = useState<string | null>(null);
  const [blueprint, setBlueprint] = useState<BlueprintId | "blank" | null>(null);
  const [clientId, setClientId] = useState<string>(clients.some((c) => c.id === startClient) ? (startClient as string) : "");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const main = mainId ? byId.get(mainId) ?? null : null;
  const needsCrm = kind === "both" && main?.kind === "website";
  const isApp = kind === "app";
  const done = isApp ? !!blueprint : !!main && (!needsCrm || !!crmId);

  const clientName = clients.find((c) => c.id === clientId)?.name ?? "";
  const suggested = kind ? `${clientName ? `${clientName} ` : ""}${kind === "website" ? "website" : kind === "crm" ? "CRM" : kind === "app" ? "app" : "website + CRM"}` : "";
  const shownName = nameTouched ? name : suggested;

  function pickKind(k: BuildKind) {
    setKind(k);
    setError(null);
    // Keep a pick that still fits; drop one that doesn't.
    if (main && !fits(main, k)) setMainId(null);
    if (k !== "both") setCrmId(null);
  }

  function fits(t: BuildTemplate, k: BuildKind) {
    if (k === "website") return t.kind === "website" || t.kind === "both";
    if (k === "crm") return t.kind === "crm" || t.kind === "both";
    return t.kind === "website" || t.kind === "both";
  }

  const mainChoices = kind ? templates.filter((t) => fits(t, kind)) : [];
  const crmChoices = templates.filter((t) => t.kind === "crm");

  function create() {
    if (!kind || (!main && !isApp)) return;
    setError(null);
    start(async () => {
      const res = isApp
        ? await createBuild({ kind, blueprint: blueprint === "blank" ? null : blueprint, clientId: clientId || null, name: shownName })
        : await createBuild({ kind, templateId: main!.id, crmTemplateId: needsCrm ? crmId : null, clientId: clientId || null, name: shownName });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/app/builder/${res.id}`);
    });
  }

  const pickButton = (t: BuildTemplate, selected: boolean, onPick: () => void) => (
    <button type="button" className={selected ? "btn btn-ok" : "btn btn-primary"} onClick={onPick} aria-pressed={selected}>
      {selected ? "Picked ✓" : "Pick this"}
    </button>
  );

  return (
    <div className="bd-new">
      <section className="bd-step">
        <h2>
          <span className="bd-step-n">1</span> What are you building?
        </h2>
        <div className="bd-kinds">
          {KIND_CHOICES.map((c) => (
            <button key={c.kind} type="button" className="bd-kind" aria-pressed={kind === c.kind} onClick={() => pickKind(c.kind)}>
              <b>{KIND_LABEL[c.kind]}</b>
              <span>{c.blurb}</span>
            </button>
          ))}
        </div>
      </section>

      {isApp && (
        <section className="bd-step" data-testid="bd-blueprints">
          <h2>
            <span className="bd-step-n">2</span> Start from a blueprint
          </h2>
          <div className="bd-kinds">
            {[...BLUEPRINTS, { id: "blank" as const, label: "Start blank", blurb: "An empty brief. Fill in every box yourself." }].map((b) => (
              <button key={b.id} type="button" className="bd-kind" aria-pressed={blueprint === b.id} onClick={() => setBlueprint(b.id)}>
                <b>{b.label}</b>
                <span>{b.blurb}</span>
              </button>
            ))}
          </div>
          <p className="bd-hint">A blueprint only fills empty boxes. The client&apos;s own details come first, and you can change anything.</p>
        </section>
      )}

      {kind && !isApp && (
        <section className="bd-step">
          <h2>
            <span className="bd-step-n">2</span> {kind === "both" ? "Pick the website template (or one that has both)" : "Pick a template"}
          </h2>
          <div className="bd-gallery">
            {mainChoices.map((t) => (
              <TemplateCard
                key={t.id}
                t={t}
                selected={mainId === t.id}
                action={pickButton(t, mainId === t.id, () => {
                  setMainId(t.id);
                  if (t.kind === "both") setCrmId(null);
                })}
              />
            ))}
          </div>

          {needsCrm && (
            <>
              <h2 className="bd-step-sub">…and the CRM template</h2>
              <div className="bd-gallery">
                {crmChoices.map((t) => (
                  <TemplateCard key={t.id} t={t} selected={crmId === t.id} action={pickButton(t, crmId === t.id, () => setCrmId(t.id))} />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {kind && done && (
        <section className="bd-step bd-step-last">
          <h2>
            <span className="bd-step-n">3</span> Who is it for?
          </h2>
          <div className="bd-row">
            <label className="pe-field">
              <span className="bd-label">Client</span>
              <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">{isApp ? "Choose the client…" : "No client yet"}</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.stage === "lead" ? " (lead)" : ""}
                  </option>
                ))}
              </select>
              <span className="bd-hint">
                {isApp
                  ? "Needed for an app: its numbers and leads go to this client. Their details, brand kit and content plan fill the brief for you."
                  : "Their name, contact details and brand kit fill the brief for you."}
              </span>
            </label>
            <label className="pe-field">
              <span className="bd-label">Name of the build</span>
              <input
                value={shownName}
                maxLength={120}
                onChange={(e) => {
                  setNameTouched(true);
                  setName(e.target.value);
                }}
              />
            </label>
          </div>
          {error && <p className="dl-error">{error}</p>}
          <div className="bd-row-actions">
            <p className="bd-hint">
              {isApp ? (BLUEPRINTS.find((b) => b.id === blueprint)?.label ?? "Blank brief") : main?.name}
              {needsCrm && crmId ? ` + ${byId.get(crmId)?.name}` : ""}
            </p>
            <button type="button" className="btn btn-primary" onClick={create} disabled={pending || !shownName.trim() || (isApp && !clientId)}>
              {pending ? "Creating…" : "Start the brief →"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
