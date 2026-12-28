"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import { CHECKS, dayMonth, type CheckKey, type Checks, type SalesRow, type Terms } from "@/lib/extra/types";

/** Six questions before we may offer to close a client's leads (0096). The CEO decides. */
export function RightForIt({ clientId, row, recent, isCeo, terms }: { clientId: string; row: SalesRow | null; recent: number | null; isCeo: boolean; terms: Terms | null }) {
  const [v, setV] = useState<Checks>(row?.checks ?? {});
  const [why, setWhy] = useState("");
  const [saying, setSaying] = useState(false);
  const [saved, setSaved] = useState(false);
  const { call, busy, error } = useSystem();
  const locked = Boolean(row?.approved_at) && !isCeo;
  const set = (k: CheckKey, p: Partial<NonNullable<Checks[CheckKey]>>) => (setSaved(false), setV({ ...v, [k]: { ...v[k], ...p } }));
  const all = CHECKS.every((c) => v[c.key]?.yes) && (v.leads?.n ?? 0) >= 20;
  const save = async (ask: boolean) => {
    const ok = await call("sales_check_save", { p_client: clientId, p_checks: v, p_ask: ask });
    setSaved(ok);
    return ok;
  };
  return (
    <div className="xs-form">
      <ol className="xs-checks">
        {CHECKS.map((c) => (
          <li key={c.key}>
            <p>{c.ask}</p>
            <div className="xs-yesno" role="group" aria-label={c.ask}>
              {[true, false].map((yes) => (
                <button key={String(yes)} type="button" className="btn" aria-pressed={v[c.key]?.yes === yes} disabled={locked} onClick={() => set(c.key, { yes })}>
                  {yes ? "Yes" : "No"}
                </button>
              ))}
            </div>
            {c.key === "leads" && (
              <div className="sl-row">
                <label className="xs-inline">
                  <input type="number" min={0} max={100000} inputMode="numeric" value={v.leads?.n ?? ""} disabled={locked} aria-label="Leads a month" onChange={(e) => set("leads", { n: e.target.value === "" ? undefined : Number(e.target.value) })} /> a month
                </label>
                <select value={v.leads?.how ?? ""} disabled={locked} aria-label="Now or expected" onChange={(e) => set("leads", { how: (e.target.value || undefined) as "now" | "expected" | undefined })}>
                  <option value="">Now, or expected?</option>
                  <option value="now">Now</option>
                  <option value="expected">Expected from our ads</option>
                </select>
                {recent !== null && <span className="sl-hint">{recent} reached us in the last 30 days.</span>}
              </div>
            )}
            <input className="xs-note" value={v[c.key]?.note ?? ""} disabled={locked} maxLength={500} aria-label="Note" placeholder={c.key === "offer" ? "The one sentence" : c.key === "worth" ? "e.g. £300 a sale" : "Note (optional)"} onChange={(e) => set(c.key, { note: e.target.value })} />
          </li>
        ))}
      </ol>
      {row?.said_no && !row.approved_at && <p className="cw-alert">The CEO said not for now: {row.said_no}</p>}
      {!row?.approved_at && (
        <div className="sl-row">
          {!isCeo && (
            <button type="button" className="btn btn-primary" disabled={busy || !all} onClick={() => save(true)}>
              {row?.asked_at ? "Ask the CEO again" : "Ask the CEO"}
            </button>
          )}
          {isCeo && (
            <button type="button" className="btn btn-primary" disabled={busy || !all || !terms} onClick={async () => (await save(false)) && call("sales_check_decide", { p_client: clientId, p_yes: true, p_why: null })}>
              Yes, offer it to them
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={() => save(false)}>
            {saved ? "Saved ✓" : "Save for later"}
          </button>
          {isCeo && row && (
            <button type="button" className="sy-linkbtn" onClick={() => setSaying(!saying)}>
              Not for now
            </button>
          )}
        </div>
      )}
      {!row?.approved_at && !all && <p className="sl-hint">All six have to be a yes, with at least 20 leads a month.</p>}
      {!row?.approved_at && all && isCeo && !terms && <p className="sl-hint">Fill in &ldquo;What they&rsquo;ve agreed&rdquo; below, then you can say yes.</p>}
      {!row?.approved_at && row?.asked_at && !isCeo && <p className="sl-hint">Asked {dayMonth(row.asked_at)}. Waiting for the CEO.</p>}
      {saying && (
        <form
          className="sl-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("sales_check_decide", { p_client: clientId, p_yes: false, p_why: why })) setSaying(false);
          }}
        >
          <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} aria-label="Why not for now" placeholder="Why, in a few words" />
          <button type="submit" className="btn" disabled={busy || !why.trim()}>
            Save
          </button>
        </form>
      )}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </div>
  );
}
