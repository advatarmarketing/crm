"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveBuild, checkBuild, deleteBuild, fillFromClient, saveBuild } from "@/app/app/builder/actions";
import { blueprintBrief, blueprintOf, fillBlanks } from "@/lib/builder/blueprints";
import { ROLE_LIMITS, parseRoles, rolesValue, type RoleRow } from "@/lib/builder/brief";
import {
  KIND_LABEL,
  STATUS_LABEL,
  fieldsFor,
  isFilled,
  missingRequired,
  sectionsFor,
  slugify,
  unanswered,
  type Brief,
  type BriefField,
  type BuildQuestion,
  type BuildStatus,
} from "@/lib/builder/brief";
import { buildInstruction, type BuildTemplate } from "@/lib/builder/instruction";
import type { BuildProject } from "@/lib/builder/server";
import type { SiteView } from "@/lib/builder/jobs";
import { BuildPanel } from "@/components/builder/BuildPanel";
import type { ManualCtx } from "@/components/builder/ManualSite";

type SaveState = "idle" | "waiting" | "saving" | "saved" | "error";

const STATUS_TONE: Record<BuildStatus, string> = {
  draft: "pill",
  needs_info: "pill pill-warn",
  ready: "pill pill-ok",
  building: "pill pill-info",
  preview: "pill pill-info",
  live: "pill pill-ok",
  failed: "pill pill-danger",
  archived: "pill",
};

/**
 * The brief page: preset boxes, the builder's own questions, and the
 * build instruction. Saves itself a moment after you stop typing.
 */
export function BriefEditor({
  project,
  template,
  crmTemplate,
  client,
  aiOn,
  sites,
  connectMissing,
  mode: startMode,
  origin,
}: {
  mode: "auto" | "manual" | "linked";
  /** The CRM's own address, for the Advatar connection in Claude Code prompts. */
  origin: string | null;
  sites: SiteView[];
  connectMissing: string[];
  project: BuildProject;
  template: BuildTemplate | null;
  crmTemplate: BuildTemplate | null;
  client: { id: string; name: string } | null;
  aiOn: boolean;
}) {
  const router = useRouter();
  const kind = project.kind;
  const [name, setName] = useState(project.name);
  const [brief, setBrief] = useState<Brief>(project.brief);
  const [notes, setNotes] = useState(project.notes ?? "");
  const [questions, setQuestions] = useState<BuildQuestion[]>(project.questions);
  const [status, setStatus] = useState<BuildStatus>(project.status);
  const [summary, setSummary] = useState(project.plan_summary);
  const [readiness, setReadiness] = useState(project.readiness);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  const [busy, startBusy] = useTransition();
  const [copied, setCopied] = useState(false);
  const [checks, setChecks] = useState(0);
  const [siteState, setSiteState] = useState<SiteView[]>(sites);
  const [mode, setMode] = useState(startMode);
  // Where filled-in values came from (until the page is reloaded).
  const [sources, setSources] = useState<Record<string, string>>({});
  const [fillMsg, setFillMsg] = useState<string | null>(null);
  const [filling, startFill] = useTransition();
  const wasBuilt = useRef(sites.some((x) => x.job) || ["building", "preview", "live"].includes(project.status));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRender = useRef(true);

  const missing = missingRequired(kind, brief);
  const open = unanswered(questions);
  const requiredCount = fieldsFor(kind).filter((f) => f.required).length;
  const answers = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, q.answer])), [questions]);
  const payload = useCallback(() => ({ name, brief, notes, answers }), [name, brief, notes, answers]);

  const instruction = useMemo(
    () =>
      buildInstruction({
        name,
        kind,
        clientName: client?.name ?? null,
        template,
        crmTemplate,
        brief,
        notes,
        questions,
        planSummary: summary,
      }),
    [name, kind, client, template, crmTemplate, brief, notes, questions, summary]
  );

  const manualCtx: ManualCtx = useMemo(
    () => ({
      name,
      clientName: client?.name ?? null,
      clientId: client?.id ?? null,
      instruction,
      summary,
      origin,
      templates: {
        site: template && project.kind !== "crm" ? { name: template.name, repo: template.source_repo } : null,
        crm: project.kind === "crm" && template ? { name: template.name, repo: template.source_repo } : crmTemplate ? { name: crmTemplate.name, repo: crmTemplate.source_repo } : null,
      },
      slug: slugify(client?.name || name.replace(/\b(website|web site|site|crm)\b/gi, " ").replace(/\+/g, " ")),
      linked: false,
      app: project.kind === "app" ? { brief } : undefined,
    }),
    [name, client, instruction, summary, origin, template, crmTemplate, project.kind, brief]
  );

  // Save a moment after the last change.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveState("waiting");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState("saving");
      const res = await saveBuild(project.id, payload());
      if (res.ok) {
        setStatus(res.status);
        setSaveState("saved");
        setError(null);
      } else {
        setSaveState("error");
        setError(res.error);
      }
    }, 1200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, brief, notes, answers]);

  function useBlueprint() {
    const bp = blueprintOf(brief.blueprint);
    if (!bp) return;
    const res = fillBlanks(brief, blueprintBrief(bp));
    setBrief(res.brief);
    setSources((s) => ({ ...s, ...Object.fromEntries(res.filled.map((k) => [k, "Blueprint"])) }));
    setFillMsg(res.filled.length ? `Filled ${res.filled.length} empty ${res.filled.length === 1 ? "box" : "boxes"} from the blueprint.` : "Nothing to fill: those boxes already have something in them.");
  }

  function fillFromRecord() {
    setFillMsg(null);
    startFill(async () => {
      const res = await fillFromClient(project.id, brief);
      if (!res.ok) {
        setFillMsg(res.error);
        return;
      }
      const keys = Object.keys(res.sources);
      if (keys.length) {
        setBrief(res.brief);
        setSources((s) => ({ ...s, ...res.sources }));
      }
      setFillMsg(
        keys.length
          ? `Filled ${keys.length} empty ${keys.length === 1 ? "box" : "boxes"} from ${[...new Set(Object.values(res.sources))].join(", ")}. Each one is marked.`
          : "Nothing new to fill: the boxes it knows about already have something in them."
      );
    });
  }

  function setField(key: string, value: string | string[]) {
    setSources((s) => {
      if (!(key in s)) return s;
      const next = { ...s };
      delete next[key];
      return next;
    });
    setBrief((b) => {
      const next = { ...b };
      if ((Array.isArray(value) && value.length === 0) || value === "") delete next[key];
      else next[key] = value;
      return next;
    });
  }

  function setAnswer(id: string, answer: string) {
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, answer } : q)));
  }

  function check() {
    if (timer.current) clearTimeout(timer.current);
    setError(null);
    startCheck(async () => {
      setSaveState("saving");
      const res = await checkBuild(project.id, payload());
      if (!res.ok) {
        setSaveState("error");
        setError(res.error);
        return;
      }
      firstRender.current = true; // setting the new questions isn't an edit
      setQuestions(res.questions);
      setSummary(res.summary);
      setReadiness(res.readiness);
      setStatus(res.status);
      setSaveState("saved");
      setChecks((n) => n + 1);
    });
  }

  // After a check, bring the questions into view (once they've rendered).
  useEffect(() => {
    if (checks) document.getElementById("bd-questions")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [checks]);

  function archive(archived: boolean) {
    startBusy(async () => {
      const res = await archiveBuild(project.id, archived);
      if (res.ok) setStatus(res.status);
      else setError(res.error);
    });
  }

  function remove() {
    if (!window.confirm(`Delete “${name}” and its brief? This can't be undone.`)) return;
    startBusy(async () => {
      const res = await deleteBuild(project.id);
      if (res.ok) router.push("/app/builder");
      else setError(res.error);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(instruction);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn’t copy. Select the text and copy it instead.");
    }
  }

  const saveText =
    saveState === "saving" ? "Saving…" : saveState === "waiting" ? "Unsaved changes" : saveState === "saved" ? "Saved" : saveState === "error" ? "Not saved" : "All saved";

  const nextStep =
    status === "building" && mode === "manual"
      ? "Building with Claude Code: follow the steps at the top of the page."
      : status === "building"
      ? "Building now. Progress is at the top of the page."
      : status === "preview"
        ? "Preview ready: check it, then publish."
        : status === "live"
          ? "Live. Changes to the brief don't change the site."
          : status === "ready"
      ? "Everything the builder needs is in."
      : missing.length
        ? `${missing.length} needed ${missing.length === 1 ? "box" : "boxes"} still empty.`
        : open.length
          ? `${open.length} of the builder's ${open.length === 1 ? "question" : "questions"} to answer.`
          : aiOn
            ? "Ask the builder what else it needs to know."
            : "Ready once the needed boxes are filled.";

  const builtOnce = siteState.some((x) => x.job) || ["building", "preview", "live"].includes(status);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (builtOnce && !wasBuilt.current) document.getElementById("bd-build")?.scrollIntoView({ behavior: "smooth", block: "start" });
    wasBuilt.current = builtOnce;
  }, [builtOnce]);

  const buildSection = (
    <section className="bd-card" id="bd-build">
      <h2>{builtOnce ? "The site" : "Build"}</h2>
      {!builtOnce && status !== "ready" && status !== "failed" && (
        <>
          <p className="bd-help">
            {missing.length
              ? `Fill in the needed boxes${aiOn ? " and answer the builder's questions" : ""}, then you can build.`
              : `You can build it with Claude Code now.${aiOn ? " To build it automatically, answer the builder's questions first." : ""}`}
          </p>
          {missing.length > 0 && (
            <ul className="bd-missing">
              {missing.slice(0, 8).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <BuildPanel
        projectId={project.id}
        clientId={client?.id ?? null}
        status={status}
        sites={siteState}
        setSites={setSiteState}
        missing={connectMissing}
        onStatus={setStatus}
        mode={mode}
        onMode={setMode}
        manual={manualCtx}
        briefReady={missing.length === 0}
      />
      <details className="bd-instruction">
        <summary>See the build instruction</summary>
        <button type="button" className="btn bd-copy" onClick={copy}>
          {copied ? "Copied ✓" : "Copy it"}
        </button>
        <pre>{instruction}</pre>
      </details>
    </section>
  );

  return (
    <div className="bd-edit">
      <aside className="bd-side">
        <div className="bd-side-card">
          <div className="bd-side-top">
            <span className={STATUS_TONE[status]} data-testid="bd-status">
              {STATUS_LABEL[status]}
            </span>
            <span className="bd-proj-kind">{KIND_LABEL[kind]}</span>
          </div>
          <dl className="bd-facts">
            <dt>Client</dt>
            <dd>{client ? <Link href={`/app/clients/${client.id}`}>{client.name}</Link> : "No client yet"}</dd>
            {kind === "app" ? (
              <>
                <dt>Blueprint</dt>
                <dd>{typeof brief.blueprint === "string" && brief.blueprint ? brief.blueprint : "None"}</dd>
              </>
            ) : (
              <>
                <dt>{crmTemplate ? "Templates" : "Template"}</dt>
                <dd>
                  {template ? template.name : "—"}
                  {crmTemplate ? ` + ${crmTemplate.name}` : ""}
                </dd>
              </>
            )}
            <dt>Brief</dt>
            <dd>
              {requiredCount - missing.length} of {requiredCount} needed boxes
            </dd>
          </dl>
          {readiness !== null && (
            <div className="bd-ready">
              <div className="bd-meter" aria-hidden="true">
                <span style={{ width: `${readiness}%` }} />
              </div>
              <span>{readiness}% ready, the builder says</span>
            </div>
          )}
          <p className="bd-next" data-testid="bd-next">
            {nextStep}
          </p>
          {builtOnce ? null : aiOn ? (
            <button type="button" className="btn btn-primary bd-check" onClick={check} disabled={checking || status === "archived"}>
              {checking ? "Reading the brief…" : questions.length ? "Check again" : "What else do you need to know?"}
            </button>
          ) : (
            <p className="bd-hint">The builder's questions need the ANTHROPIC_API_KEY in Vercel. You can still fill in the brief and copy the build instruction.</p>
          )}
          <p className="bd-save" aria-live="polite" data-state={saveState}>
            {saveText}
          </p>
          {error && <p className="dl-error">{error}</p>}
        </div>
        <nav className="bd-jump" aria-label="Brief sections">
          {(questions.length > 0 || summary) && <a href="#bd-questions">Builder's questions{open.length ? ` · ${open.length}` : ""}</a>}
          {sectionsFor(kind).map((s) => {
            const gaps = s.fields.filter((f) => f.required && !isFilled(brief[f.key])).length;
            return (
              <a key={s.key} href={`#bd-${s.key}`}>
                {s.title}
                {gaps ? <span className="bd-gap">{gaps}</span> : null}
              </a>
            );
          })}
          <a href="#bd-notes">{kind === "app" ? "Other notes" : "Changes to the template"}</a>
          <a href="#bd-build">Build</a>
        </nav>
      </aside>

      <div className="bd-main">
        {builtOnce && buildSection}
        <section className="bd-card">
          <label className="pe-field">
            <span className="bd-label">Name of the build</span>
            <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </label>
          {!builtOnce && (client || (kind === "app" && blueprintOf(brief.blueprint))) && (
            <div className="bd-fill" data-testid="bd-fill">
              {client && (
                <button type="button" className="btn" onClick={fillFromRecord} disabled={filling}>
                  {filling ? "Reading their record…" : `Fill from ${client.name}'s record`}
                </button>
              )}
              {kind === "app" && blueprintOf(brief.blueprint) && (
                <button type="button" className="btn" onClick={useBlueprint}>
                  Fill blanks from the {String(brief.blueprint)} blueprint
                </button>
              )}
              <span className="bd-hint">Only empty boxes are filled. Client details, brand kit, content plan, the paid proposal and Files. Never passwords.</span>
              {fillMsg && (
                <p className="bd-fill-msg" role="status">
                  {fillMsg}
                </p>
              )}
            </div>
          )}
        </section>

        {(questions.length > 0 || summary) && (
          <section className="bd-card bd-questions" id="bd-questions">
            <h2>What the builder still needs</h2>
            {summary && (
              <div className="bd-summary">
                <b>What we're building</b>
                <p>{summary}</p>
              </div>
            )}
            {questions.length === 0 ? (
              <p className="bd-help">Nothing else needed. The brief is complete.</p>
            ) : (
              <ol className="bd-qs">
                {questions.map((q) => (
                  <li key={q.id} className="bd-q" data-answered={q.answer.trim() ? "" : undefined}>
                    <p className="bd-q-text">{q.question}</p>
                    {q.why && <p className="bd-q-why">{q.why}</p>}
                    {q.type === "choice" && (
                      <div className="bd-chips" role="group" aria-label={q.question}>
                        {q.choices.map((c) => (
                          <button key={c} type="button" className="bd-chip" aria-pressed={q.answer === c} onClick={() => setAnswer(q.id, q.answer === c ? "" : c)}>
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                    <textarea
                      rows={q.type === "choice" ? 1 : 2}
                      value={q.type === "choice" && q.choices.includes(q.answer) ? "" : q.answer}
                      placeholder={q.type === "choice" ? "Or type your own answer" : "Your answer"}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      aria-label={`Answer: ${q.question}`}
                    />
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {sectionsFor(kind).map((s) => (
          <section key={s.key} className="bd-card" id={`bd-${s.key}`}>
            <h2>{s.title}</h2>
            {s.blurb && <p className="bd-help">{s.blurb}</p>}
            <div className="bd-fields">
              {s.fields.map((f) => (
                <Field key={f.key} f={f} value={brief[f.key]} source={sources[f.key]} onChange={(v) => setField(f.key, v)} />
              ))}
            </div>
          </section>
        ))}

        <section className="bd-card" id="bd-notes">
          <h2>{kind === "app" ? "Other notes" : "Changes to the template"}</h2>
          <p className="bd-help">{kind === "app" ? "Anything else the builder should know, in your own words." : "Anything to change, add or remove from the template, in your own words."}</p>
          <textarea rows={5} value={notes} maxLength={8000} onChange={(e) => setNotes(e.target.value)} placeholder="Swap the pricing table for a ‘Get a quote’ form. Bigger photos on the home page. Remove the blog." />
        </section>

        {!builtOnce && buildSection}

        <div className="bd-danger">
          {status === "archived" ? (
            <button type="button" className="btn" onClick={() => archive(false)} disabled={busy}>
              Bring back from the archive
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => archive(true)} disabled={busy}>
              Archive
            </button>
          )}
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ f, value, source, onChange }: { f: BriefField; value: string | string[] | undefined; source?: string; onChange: (v: string | string[]) => void }) {
  const empty = f.required && !isFilled(value);
  const label = (
    <span className="bd-label">
      {f.label}
      {f.required && <span className={empty ? "bd-need" : "bd-need bd-need-done"}>{empty ? "Needed" : "✓"}</span>}
      {source && (
        <span className="bd-source" data-testid={`bd-source-${f.key}`}>
          From {source.toLowerCase() === "blueprint" ? "the blueprint" : source}
        </span>
      )}
    </span>
  );

  if (f.type === "roles") return <RolesField label={label} value={typeof value === "string" ? value : ""} onChange={onChange} />;

  if (f.type === "multi") {
    const picked = Array.isArray(value) ? value : [];
    return (
      <div className="pe-field bd-field-wide" role="group" aria-label={f.label}>
        {label}
        <div className="bd-chips">
          {(f.options ?? []).map((o) => {
            const on = picked.includes(o);
            return (
              <button key={o} type="button" className="bd-chip" aria-pressed={on} onClick={() => onChange(on ? picked.filter((p) => p !== o) : [...picked, o])}>
                {o}
              </button>
            );
          })}
        </div>
        {f.help && <span className="bd-hint">{f.help}</span>}
      </div>
    );
  }

  const text = typeof value === "string" ? value : "";
  return (
    <label className={f.type === "long" ? "pe-field bd-field-wide" : "pe-field"}>
      {label}
      {f.type === "long" ? (
        <textarea rows={3} value={text} maxLength={3000} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : f.type === "choice" ? (
        <select value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {(f.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input value={text} maxLength={300} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {f.help && <span className="bd-hint">{f.help}</span>}
    </label>
  );
}

const ROLE_COLS: { key: keyof RoleRow; label: string; placeholder: string }[] = [
  { key: "who", label: "Who", placeholder: "Teacher" },
  { key: "sees", label: "What they see", placeholder: "Only their own classes and students" },
  { key: "does", label: "What they can do", placeholder: "Take attendance, set homework" },
  { key: "account", label: "How they get an account", placeholder: "A manager invites them" },
];

/** The Logins and roles table: one row per kind of login. */
function RolesField({ label, value, onChange }: { label: React.ReactNode; value: string; onChange: (v: string) => void }) {
  const rows = parseRoles(value) ?? [];
  const shown = rows.length ? rows : [{ who: "", sees: "", does: "", account: "" }];
  const save = (next: RoleRow[]) => onChange(next.some((r) => r.who || r.sees || r.does || r.account) ? rolesValue(next) : "");
  const set = (i: number, key: keyof RoleRow, v: string) => save(shown.map((r, n) => (n === i ? { ...r, [key]: v } : r)));
  return (
    <div className="pe-field bd-field-wide" role="group" aria-label="Logins and roles" data-testid="bd-roles">
      {label}
      <div className="bd-roles">
        {shown.map((r, i) => (
          <div key={i} className="bd-role">
            {ROLE_COLS.map((c) => (
              <label key={c.key} className="bd-role-cell">
                <span className="bd-hint">{c.label}</span>
                {c.key === "who" ? (
                  <input value={r.who} maxLength={ROLE_LIMITS.who} placeholder={c.placeholder} onChange={(e) => set(i, "who", e.target.value)} aria-label={`Row ${i + 1}: ${c.label}`} />
                ) : (
                  <textarea rows={2} value={r[c.key]} maxLength={ROLE_LIMITS.cell} placeholder={c.placeholder} onChange={(e) => set(i, c.key, e.target.value)} aria-label={`Row ${i + 1}: ${c.label}`} />
                )}
              </label>
            ))}
            <button type="button" className="btn mp-mini bd-role-del" onClick={() => save(shown.filter((_, n) => n !== i))} aria-label={`Remove ${r.who || `row ${i + 1}`}`}>
              Remove
            </button>
          </div>
        ))}
      </div>
      {shown.length < ROLE_LIMITS.rows && (
        <button type="button" className="btn mp-mini" onClick={() => save([...shown, { who: "", sees: "", does: "", account: "" }])}>
          + Add a login
        </button>
      )}
      <span className="bd-hint">Nobody sees more than their row says. With anyone under 18, add a Parent row.</span>
    </div>
  );
}
