"use client";

import { useState, useTransition } from "react";
import { saveBudgetAction, setupBuilderAction, testConnectionsAction } from "@/app/app/builder/build-actions";
import { GoogleSetup, type GoogleSetupProps } from "@/components/builder/GoogleSetup";

interface Conn {
  key: string;
  label: string;
  ready: boolean;
  needs: string[];
  why: string;
  optional?: boolean;
}

/**
 * Builder → Setup: which accounts are connected (only whether, never the
 * keys), a one-press setup of the AI builder, a connection test, and the
 * spending cap per build.
 */
export function SetupPanel({ conns, agentReady, budget, tablesReady, google }: { conns: Conn[]; agentReady: boolean; budget: number; tablesReady: boolean; google: GoogleSetupProps }) {
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [agentOn, setAgentOn] = useState(agentReady);
  const [cap, setCap] = useState(String(budget));
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const anthropicReady = conns.find((c) => c.key === "anthropic")?.ready;

  function test() {
    setError(null);
    start(async () => {
      const res = await testConnectionsAction();
      if (!res.ok) return setError(res.error);
      setResults(Object.fromEntries(res.results.map((r) => [r.key, { ok: r.ok, text: r.text }])));
    });
  }
  function setup() {
    setError(null);
    start(async () => {
      const res = await setupBuilderAction();
      if (!res.ok) return setError(res.error);
      setAgentOn(true);
      setMsg("The AI builder is set up.");
    });
  }
  function saveCap() {
    setError(null);
    start(async () => {
      const res = await saveBudgetAction(Number(cap));
      if (!res.ok) return setError(res.error);
      setMsg("Spending cap saved.");
    });
  }

  if (!tablesReady) {
    return (
      <div className="card card-pad bd-empty">
        <h2>One step first</h2>
        <p>
          Run migration <b>0076</b> in Supabase, then refresh this page.
        </p>
      </div>
    );
  }

  return (
    <div className="bs">
      <section className="bd-card">
        <h2>Accounts</h2>
        <p className="bd-help">
          Each key goes in Vercel → the Advatar CRM project → Settings → Environment Variables, then redeploy. Never paste keys into a chat or email. This page
          only shows whether each one is there.
        </p>
        <ul className="bs-conns">
          {conns.map((c) => {
            const r = results[c.key];
            return (
              <li key={c.key} data-ready={c.ready ? "" : undefined}>
                <div className="bs-conn-head">
                  <b>{c.label}</b>
                  <span className={c.ready ? "pill pill-ok" : c.optional ? "pill" : "pill pill-warn"}>{c.ready ? "Connected" : c.optional ? "Only for CRMs" : "Not connected"}</span>
                </div>
                <p className="bd-hint">{c.why}</p>
                {!c.ready && (
                  <p className="bs-needs">
                    Needs: {c.needs.map((n) => <code key={n}>{n}</code>)}
                  </p>
                )}
                {r && <p className={r.ok ? "bs-ok" : "bs-bad"}>{r.text}</p>}
              </li>
            );
          })}
        </ul>
        <div className="bd-build-row">
          <button type="button" className="btn" onClick={test} disabled={pending}>
            {pending ? "Checking…" : "Test the connections"}
          </button>
        </div>
      </section>

      <section className="bd-card">
        <h2>The AI builder</h2>
        <p className="bd-help">
          Builds run on Claude Managed Agents: Anthropic runs the AI and a private computer for each build. It's a beta service, billed for the AI's work plus
          the computer's running time (cents an hour). Each build's history is kept in your Anthropic account until deleted.
        </p>
        <p>
          {agentOn ? <span className="pill pill-ok">Set up</span> : <span className="pill pill-warn">Not set up yet</span>}{" "}
          <span className="bd-hint">{agentOn ? "Press again after an update to the builder to bring it up to date." : "It also sets itself up on the first build."}</span>
        </p>
        <div className="bd-build-row">
          <button type="button" className="btn btn-primary" onClick={setup} disabled={pending || !anthropicReady}>
            {agentOn ? "Update the AI builder" : "Set up the AI builder"}
          </button>
        </div>
      </section>

      <GoogleSetup {...google} />

      <section className="bd-card">
        <h2>Spending cap per build</h2>
        <p className="bd-help">The most the AI may spend on one build or one change, in US dollars (Anthropic bills in dollars). If it reaches it, it pauses and tells you; you can raise the cap and carry on.</p>
        <div className="bp-domain-row">
          <input type="number" min={1} max={500} step={1} value={cap} onChange={(e) => setCap(e.target.value)} aria-label="Spending cap in dollars" />
          <button type="button" className="btn" onClick={saveCap} disabled={pending}>
            Save
          </button>
        </div>
      </section>

      {msg && <p className="bs-ok">{msg}</p>}
      {error && <p className="dl-error">{error}</p>}
    </div>
  );
}
