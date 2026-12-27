"use client";

import { useState } from "react";
import type { SystemStage } from "@/lib/system-format";
import { useSystem } from "./useSystem";

/** Puts a client at a stage by hand. Earlier stages read "before the System", never late. */
export function SetStage({
  clientId,
  isClient,
  stages,
  current = null,
  onDone,
}: {
  clientId: string;
  /** Already signed: stages 1 to 4 don't apply. */
  isClient: boolean;
  stages: SystemStage[];
  current?: number | null;
  onDone?: () => void;
}) {
  const [stage, setStage] = useState(String(current ?? (isClient ? 7 : 1)));
  const [signed, setSigned] = useState("");
  const { call, busy, error } = useSystem();
  const options = stages.filter((s) => s.id <= 6 && (!isClient || s.id >= 5));
  return (
    <form
      className="sy-set"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await call("system_set_stage", { p_client: clientId, p_stage: Number(stage), p_signed: signed || null })) onDone?.();
      }}
    >
      <label>
        <span>Stage they&rsquo;re in now</span>
        <select value={stage} onChange={(e) => setStage(e.target.value)}>
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id}. {s.name}
            </option>
          ))}
          <option value="7">Up and running (stages 7 to 12)</option>
        </select>
      </label>
      {Number(stage) >= 5 && (
        <label>
          <span>Day they signed (if you know it)</span>
          <input type="date" value={signed} onChange={(e) => setSigned(e.target.value)} />
        </label>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : current ? "Move them here" : "Start here"}
      </button>
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
