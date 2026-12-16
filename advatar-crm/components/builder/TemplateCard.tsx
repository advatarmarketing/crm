import type { ReactNode } from "react";
import { KIND_LABEL } from "@/lib/builder/brief";
import type { BuildTemplate } from "@/lib/builder/instruction";

/**
 * One template in the builder's gallery. No hooks, so the Templates tab
 * (a server page) and the New build picker (a client component) both
 * use it. `action` is the button underneath: "Use this" or "Pick".
 */
export function TemplateCard({ t, action, selected }: { t: BuildTemplate; action?: ReactNode; selected?: boolean }) {
  return (
    <article className="bd-tpl" data-kind={t.kind} data-selected={selected ? "" : undefined}>
      <div className="bd-tpl-shot" aria-hidden="true">
        <div className="bd-tpl-bar">
          <i />
          <i />
          <i />
        </div>
        {/* A sketch of the kind of thing it is, not a screenshot. */}
        {t.kind === "crm" ? (
          <div className="bd-tpl-mock bd-tpl-mock-crm">
            <span className="bd-sk-side" />
            <span className="bd-sk-rows">
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : (
          <div className="bd-tpl-mock">
            <i className="bd-sk bd-sk-title" />
            <i className="bd-sk" />
            <i className="bd-sk bd-sk-short" />
            <i className="bd-sk-btn" />
          </div>
        )}
      </div>
      <div className="bd-tpl-body">
        <div className="bd-tpl-head">
          <h3>{t.name}</h3>
          <span className="pill">{KIND_LABEL[t.kind]}</span>
        </div>
        <p className="bd-tpl-sum">{t.summary}</p>
        {t.best_for && (
          <p className="bd-tpl-for">
            <b>Best for</b> {t.best_for}
          </p>
        )}
        {t.features.length > 0 && (
          <ul className="bd-tpl-feats">
            {t.features.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        <p className="bd-tpl-licence" title={t.licence_note ?? undefined}>
          {t.framework ? `${t.framework} · ` : ""}
          {t.licence} licence, free for client work
        </p>
        <div className="bd-tpl-actions">
          {t.preview_url ? (
            <a href={t.preview_url} target="_blank" rel="noreferrer" className="btn">
              See the demo ↗
            </a>
          ) : (
            <a href={`https://github.com/${t.source_repo}`} target="_blank" rel="noreferrer" className="btn">
              See it on GitHub ↗
            </a>
          )}
          {action}
        </div>
      </div>
    </article>
  );
}
