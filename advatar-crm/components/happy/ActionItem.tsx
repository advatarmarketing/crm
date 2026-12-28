"use client";

import Link from "next/link";
import { useState } from "react";
import { dueNow, shortDate } from "@/lib/system-format";
import type { Action } from "@/lib/happy/types";
import { MessageBox } from "@/components/system/MessageBox";
import { useSystem } from "@/components/system/useSystem";

const WHO = { lead: "Client lead", videographer: "Videographer", ceo: "CEO" } as const;

/** One agreed thing to do: who does it, by when, and the message for it if there is one. */
export function ActionItem({
  action,
  role,
  now,
  messageId,
  context,
  canRemove,
  onTick,
}: {
  action: Action;
  role: string;
  now: number;
  messageId?: string;
  /** On "My steps today": whose it is. */
  context?: { href: string; label: string; sub: string };
  canRemove?: boolean;
  onTick?: (id: string, done: boolean) => void;
}) {
  const { call, busy, error } = useSystem();
  const [done, setDone] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const ticked = done ?? Boolean(action.done_at);
  const rescue = action.kind === "rescue";
  const due = !ticked ? dueNow(action.due_at, now) : null;
  const mayTick = !rescue && !(action.owner === "ceo" && role !== "ceo") && !(role === "videographer" && action.owner !== "videographer");

  async function tick(next: boolean) {
    setDone(next);
    onTick?.(action.id, next);
    if (!(await call("action_tick", { p_action: action.id, p_done: next }))) {
      setDone(null);
      onTick?.(action.id, !next);
    }
  }

  return (
    <li className="sy-step" data-done={ticked || undefined} data-tone={due?.tone}>
      {rescue ? (
        <p className="sy-tick hp-plain">
          <span className="sy-text">{action.text}</span>
        </p>
      ) : (
        <label className="sy-tick">
          <input type="checkbox" checked={ticked} disabled={!mayTick || busy} onChange={(e) => tick(e.target.checked)} />
          <span className="sy-text">{action.text}</span>
        </label>
      )}
      <div className="sy-meta">
        {context && (
          <Link href={context.href} className="sy-context">
            {context.label}
            <span> · {context.sub}</span>
          </Link>
        )}
        {!context && <span>{WHO[action.owner]}</span>}
        {ticked && action.done_at ? <span>Done, {shortDate(action.done_at)}</span> : null}
        {due?.label && (
          <span className="sy-due" data-tone={due.tone}>
            {due.label}
          </span>
        )}
        {rescue && context && (
          <Link href={context.href} className="sy-open">
            Open →
          </Link>
        )}
        {canRemove && !ticked && !rescue && action.kind !== "ceo" && (
          <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("action_remove", { p_action: action.id })}>
            Take off
          </button>
        )}
      </div>
      {messageId && !ticked && role !== "videographer" && (
        <div className="sy-msgs">
          <button type="button" className="sy-msgbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
            Get the message ready
          </button>
        </div>
      )}
      {open && messageId && <MessageBox clientId={action.client_id} messageId={messageId} stepId={null} onClose={() => setOpen(false)} />}
      {action.how && !ticked && (
        <details className="sy-how">
          <summary>How</summary>
          <p>{action.how}</p>
        </details>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
