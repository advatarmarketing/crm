"use client";

import { useState } from "react";
import { useSystem } from "@/components/system/useSystem";
import type { Terms } from "@/lib/extra/types";

/** What a client has agreed to pay us for the sales we close (0096). CEO only. */
export function TermsForm({ clientId, terms, fromProposal, today }: { clientId: string; terms: Terms | null; fromProposal: { share: number; note: string | null } | null; today: string }) {
  const [kind, setKind] = useState<"share" | "each">(terms?.per_sale ? "each" : "share");
  const [v, setV] = useState({
    share: String(terms?.share ?? fromProposal?.share ?? ""),
    per_sale: String(terms?.per_sale ?? ""),
    counts: terms?.counts ?? fromProposal?.note ?? "",
    paid_when: terms?.paid_when ?? "",
    refunds: terms?.refunds ?? "",
    complaints: terms?.complaints ?? "",
    where_agreed: terms?.where_agreed ?? (fromProposal ? "The proposal they accepted" : ""),
    agreed_on: terms?.agreed_on ?? today,
    refund_off: terms?.refund_off ?? true,
  });
  const [saved, setSaved] = useState(false);
  const { call, busy, error } = useSystem();
  const box = (k: "counts" | "paid_when" | "refunds" | "complaints" | "where_agreed", label: string, hint: string) => (
    <label>
      <span>{label}</span>
      <input required minLength={2} maxLength={k === "counts" ? 1000 : 300} value={v[k]} placeholder={hint} onChange={(e) => (setSaved(false), setV({ ...v, [k]: e.target.value }))} />
    </label>
  );
  return (
    <form
      className="xs-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(await call("sales_terms_save", { p_client: clientId, p: { ...v, share: kind === "share" ? v.share : "", per_sale: kind === "each" ? v.per_sale : "" } }));
      }}
    >
      {fromProposal && !terms && <p className="sl-hint">Started from the proposal they paid. Check it&rsquo;s right.</p>}
      <div className="sl-row">
        <select value={kind} aria-label="How we're paid" onChange={(e) => (setSaved(false), setKind(e.target.value as "share" | "each"))}>
          <option value="share">A share of each sale</option>
          <option value="each">An amount for each sale</option>
        </select>
        <label className="xs-inline">
          {kind === "each" && "£"}
          <input required type="number" step="0.01" min="0.01" max={kind === "share" ? 100 : 1000000} inputMode="decimal" aria-label={kind === "share" ? "Our share" : "Amount for each sale"} value={kind === "share" ? v.share : v.per_sale} onChange={(e) => (setSaved(false), setV({ ...v, [kind === "share" ? "share" : "per_sale"]: e.target.value }))} />
          {kind === "share" && "%"}
        </label>
      </div>
      {box("counts", "What counts as our lead", "e.g. Anyone who came from our ads or our content")}
      {box("paid_when", "When we're paid", "e.g. Monthly, by the 5th")}
      {box("refunds", "What happens with refunds", "e.g. Our share comes off the next invoice")}
      <label className="tr-check">
        <input type="checkbox" checked={v.refund_off} onChange={(e) => (setSaved(false), setV({ ...v, refund_off: e.target.checked }))} /> <span>Take our share off when a customer is refunded</span>
      </label>
      {box("complaints", "Who handles complaints", "e.g. The client, within a day")}
      {box("where_agreed", "Where it's written down", "e.g. Their signed agreement")}
      <label>
        <span>The day they agreed</span>
        <input required type="date" max={today} value={v.agreed_on} onChange={(e) => (setSaved(false), setV({ ...v, agreed_on: e.target.value }))} />
      </label>
      <div className="sl-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : saved ? "Saved ✓" : "Save"}
        </button>
      </div>
      {error && <p className="sy-error" role="alert">{error}</p>}
    </form>
  );
}
