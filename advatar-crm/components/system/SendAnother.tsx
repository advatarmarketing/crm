"use client";

import { useState } from "react";
import type { MessageGroup } from "@/lib/message-format";
import { MessageBox } from "./MessageBox";

/** Any message, for the moments that aren't a step: a change of plan, a complaint, a request for more. */
export function SendAnother({ clientId, groups }: { clientId: string; groups: MessageGroup[] }) {
  const [id, setId] = useState("");
  if (!groups.length) return null;
  return (
    <details className="card card-pad-sm sy-who sy-another">
      <summary>
        <span>
          <strong>Send another message</strong>
        </span>
        <span className="sy-change">Choose</span>
      </summary>
      <label className="msg-field" style={{ marginTop: 12 }}>
        <span>Which message?</span>
        <select value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Pick one…</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {id && <MessageBox key={id} clientId={clientId} messageId={id} stepId={null} onClose={() => setId("")} />}
    </details>
  );
}
