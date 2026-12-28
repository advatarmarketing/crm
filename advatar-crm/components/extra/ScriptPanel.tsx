"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { fillScript, type Offer, type ScriptPart } from "@/lib/extra/types";

/** The words for a client's leads (0096): four parts for the call, and the messages in between. */
export function ScriptPanel({ clientId, script, canStart, offer, client, canEdit = true }: { clientId: string | null; script: ScriptPart[]; canStart: boolean; offer: Offer | null; client: string; canEdit?: boolean }) {
  const [edit, setEdit] = useState<string | null>(null);
  const { call, busy, error } = useSystem();
  if (!script.length)
    return (
      <div className="xs-form">
        <p className="cw-sub">Start from ours, then make it sound like them.</p>
        <div className="sl-row">
          <button type="button" className="btn btn-primary" disabled={busy || !canStart} onClick={() => call("script_copy", { p_client: clientId })}>
            Start from our script
          </button>
        </div>
        {!canStart && <p className="sl-hint">The starting script isn&rsquo;t loaded yet. Run the extra services words in Supabase.</p>}
        {error && <p className="sy-error" role="alert">{error}</p>}
      </div>
    );
  const list = (kind: ScriptPart["kind"]) =>
    script
      .filter((s) => s.kind === kind)
      .map((s, i) => (
        <li key={s.id}>
          {edit === s.id ? (
            <Edit s={s} close={() => setEdit(null)} />
          ) : (
            <>
              <div className="xs-part-top">
                <strong>
                  {kind === "part" ? `${i + 1}. ` : ""}
                  {s.title}
                </strong>
                {s.minutes && <span className="sl-hint">{s.minutes} min</span>}
                {canEdit && (
                  <button type="button" className="sy-linkbtn" onClick={() => setEdit(s.id)}>
                    Edit
                  </button>
                )}
              </div>
              <p className="xs-say">{clientId ? fillScript(s.say, { client, offer }) : s.say}</p>
              {s.tip && <p className="sl-hint">{clientId ? fillScript(s.tip, { client, offer }) : s.tip}</p>}
            </>
          )}
        </li>
      ));
  return (
    <div className="xs-form">
      <ol className="xs-parts">{list("part")}</ol>
      <details className="xs-more">
        <summary>The messages in between</summary>
        <ul className="xs-parts">{list("message")}</ul>
      </details>
    </div>
  );
}

function Edit({ s, close }: { s: ScriptPart; close: () => void }) {
  const [v, setV] = useState({ title: s.title, say: s.say, tip: s.tip ?? "" });
  const { call, busy, error } = useSystem();
  return (
    <form
      className="xs-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await call("script_save", { p_id: s.id, p_title: v.title, p_say: v.say, p_tip: v.tip })) close();
      }}
    >
      <label>
        <span>Title</span>
        <input required maxLength={200} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </label>
      <label>
        <span>What to say</span>
        <textarea required rows={5} maxLength={3000} value={v.say} onChange={(e) => setV({ ...v, say: e.target.value })} />
      </label>
      <label>
        <span>Tip</span>
        <textarea rows={2} maxLength={1000} value={v.tip} onChange={(e) => setV({ ...v, tip: e.target.value })} />
      </label>
      <p className="sl-hint">
        These fill themselves in: {"{{name}}"}, {"{{our_name}}"}, {"{{client_business}}"}, {"{{offer}}"}, {"{{offer_price}}"}, {"{{offer_starts}}"}.
      </p>
      <div className="sl-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="sy-linkbtn" onClick={close}>
          Cancel
        </button>
      </div>
      {error && <p className="sy-error" role="alert">{error}</p>}
    </form>
  );
}
