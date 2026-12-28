"use client";

import { useState } from "react";
import { dueNow } from "@/lib/system-format";
import type { MyAction, OpenStep } from "@/lib/system";
import { ActionItem } from "@/components/happy/ActionItem";
import { StepItem } from "./StepItem";

/** The steps this person owns that are late, due today or due next. One list, shown on the dashboard and To-do. */
export function MySteps({ steps, actions = [], role, now }: { steps: OpenStep[]; actions?: MyAction[]; role: string; now: number }) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const left = [...actions.map((a) => ({ id: a.action.id, dueAt: a.action.due_at })), ...steps].filter((s) => !ticked.has(s.id));
  const onTick = (id: string, done: boolean) =>
    setTicked((t) => {
      const n = new Set(t);
      if (done) n.add(id);
      else n.delete(id);
      return n;
    });
  const late = left.filter((s) => dueNow(s.dueAt, now).tone === "late").length;
  const today = left.filter((s) => dueNow(s.dueAt, now).tone === "today").length;
  const shown = all ? steps : steps.slice(0, 8);
  return (
    <section className="section" aria-label="My steps today" data-testid="my-steps">
      <div className="section-head">
        <h2 className="section-title">My steps today</h2>
        <p className="section-sub">
          {left.length === 0 ? "All clear" : [late && `${late} late`, today && `${today} due today`, left.length - late - today && `${left.length - late - today} coming up`].filter(Boolean).join(" · ")}
        </p>
      </div>
      {steps.length + actions.length === 0 ? (
        <p className="cw-empty">No steps due from you in the next two days.</p>
      ) : (
        <ul className="sy-steps sy-mine">
          {/* Agreed with a client, or putting something right: before the everyday steps. */}
          {actions.map((a) => (
            <ActionItem
              key={a.action.id}
              action={a.action}
              role={role}
              now={now}
              messageId={a.messageId}
              onTick={onTick}
              context={{ href: role === "videographer" ? `/app/my-clients/${a.action.client_id}#happy` : `/app/clients/${a.action.client_id}?tab=steps`, label: a.clientName, sub: a.sub }}
            />
          ))}
          {shown.map((s) => (
            <StepItem
              key={s.id}
              step={s}
              who={null}
              role={role}
              now={now}
              open
              names={{}}
              context={{
                href: role === "videographer" ? `/app/my-clients/${s.clientId}#steps` : `/app/clients/${s.clientId}?tab=steps`,
                label: s.clientName,
                sub: s.runLabel ? `${s.stageName}, ${s.runLabel}` : s.stageName,
              }}
              onTick={onTick}
            />
          ))}
        </ul>
      )}
      {steps.length > 8 && (
        <button type="button" className="btn" onClick={() => setAll(!all)} style={{ marginTop: 10 }}>
          {all ? "Show fewer" : `Show all ${steps.length}`}
        </button>
      )}
    </section>
  );
}
