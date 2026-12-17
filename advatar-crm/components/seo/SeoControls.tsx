"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { connectSearchAction, fixWithClaudeAction, recheckAction, runAuditAction, setSeoAiAction, summaryNowAction } from "@/app/app/clients/[id]/seo-actions";
import { EFFORT_LABEL, type Action } from "@/lib/seo/score";

/** A copy button. Falls back to selecting the text when the clipboard is blocked. */
export function CopyText({ text, label = "Copy", className = "btn", testId }: { text: string; label?: string; className?: string; testId?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      window.prompt("Copy this:", text);
    }
  }
  return (
    <button type="button" className={className} onClick={copy} data-testid={testId}>
      {done ? "Copied" : label}
    </button>
  );
}

export function RunAuditButton({ clientId, siteId, first }: { clientId: string; siteId: string; first: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  function run() {
    setErr(null);
    setMsg(null);
    start(async () => {
      const res = await runAuditAction(clientId, siteId);
      if (!res.ok) return setErr(res.error);
      setMsg(res.score === null ? "Done, but the site couldn't be scored." : `Done: ${res.score} / 100.`);
      router.refresh();
    });
  }
  return (
    <div className="seo-run">
      <button type="button" className={first ? "btn btn-primary" : "btn"} onClick={run} disabled={pending} data-testid="seo-run">
        {pending ? "Checking the site… (up to a minute)" : first ? "Run the first audit" : "Run audit now"}
      </button>
      {msg && <span className="bs-ok" role="status">{msg}</span>}
      {err && <span className="bs-bad" role="alert">{err}</span>}
    </div>
  );
}

export function CheckAccessButton({ clientId, siteId, label = "Check access" }: { clientId: string; siteId: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  function check() {
    setMsg(null);
    start(async () => {
      const res = await connectSearchAction(clientId, siteId);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setMsg({ ok: res.status === "ok", text: res.message });
      router.refresh();
    });
  }
  return (
    <div className="seo-run">
      <button type="button" className="btn btn-primary" onClick={check} disabled={pending} data-testid="seo-gsc-check">
        {pending ? "Checking with Google…" : label}
      </button>
      {msg && (
        <span className={msg.ok ? "bs-ok" : "bs-bad"} role="status" data-testid="seo-gsc-msg">
          {msg.text}
        </span>
      )}
    </div>
  );
}

export function AiSwitch({ clientId, siteId, on, ready, hasSummary }: { clientId: string; siteId: string; on: boolean; ready: boolean; hasSummary: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  function flip(next: boolean) {
    setErr(null);
    setValue(next);
    start(async () => {
      const res = await setSeoAiAction(clientId, siteId, next);
      if (!res.ok) {
        setValue(!next);
        return setErr(res.error);
      }
      router.refresh();
    });
  }
  function now() {
    setErr(null);
    start(async () => {
      const res = await summaryNowAction(clientId, siteId);
      if (!res.ok) return setErr(res.error);
      router.refresh();
    });
  }
  return (
    <div className="seo-ai-switch">
      <label className="seo-toggle">
        <input type="checkbox" checked={value} onChange={(e) => flip(e.target.checked)} disabled={pending || !ready} data-testid="seo-ai-toggle" />
        <span>Monthly AI summary</span>
      </label>
      <span className="ws-note">
        {ready ? "Three plain-English priorities each month, a few pence each. Shown under AI spend as “SEO”." : "Needs ANTHROPIC_API_KEY in Vercel."}
      </span>
      {value && ready && (
        <button type="button" className="btn seo-mini" onClick={now} disabled={pending} data-testid="seo-ai-now">
          {pending ? "Writing…" : hasSummary ? "Write a new one now" : "Write one now"}
        </button>
      )}
      {err && <span className="bs-bad" role="alert">{err}</span>}
    </div>
  );
}

const EFFORT_CLS: Record<string, string> = { quick: "pill pill-ok", medium: "pill pill-info", big: "pill pill-warn" };

function ActionItem({ a, clientId, siteId, canFix, rank }: { a: Action; clientId: string; siteId: string; canFix: boolean; rank: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [href, setHref] = useState<string | null>(null);
  const instructions = `SEO fix: ${a.title}.\n\nWhy: ${a.why}\n\n${a.fix}`;
  function fix() {
    setMsg(null);
    start(async () => {
      const res = await fixWithClaudeAction(clientId, siteId, a.id);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setHref(res.href);
      setMsg({ ok: true, text: "Added to the site's changes in the Builder, with its prompt for Claude Code ready to copy." });
    });
  }
  function fixed() {
    setMsg(null);
    start(async () => {
      const res = await recheckAction(clientId, siteId, a.id);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setMsg(res.fixed ? { ok: true, text: `Checked again: fixed. The score is now ${res.score ?? "—"}.` } : { ok: false, text: `Checked again: not fixed yet. The score is ${res.score ?? "—"}.` });
      router.refresh();
    });
  }
  return (
    <li className="seo-action" data-testid="seo-action" data-check={a.id}>
      <div className="seo-action-top">
        <span className="seo-rank" aria-hidden="true">{rank}</span>
        <b className="seo-action-title">{a.title}</b>
        <span className="seo-gain" data-testid="seo-gain">+{a.gain % 1 === 0 ? a.gain : a.gain.toFixed(1)} {a.gain === 1 ? "point" : "points"}</span>
        <span className={EFFORT_CLS[a.effort]}>{EFFORT_LABEL[a.effort]}</span>
      </div>
      <p className="seo-why">{a.why}</p>
      {a.detail && <p className="ws-note">{a.detail}</p>}
      <details className="seo-more">
        <summary>What to change{a.pages.length ? ` · ${a.pages.length} page${a.pages.length === 1 ? "" : "s"}` : ""}</summary>
        <pre className="seo-fix">{a.fix}</pre>
      </details>
      <div className="seo-action-btns">
        {canFix && (
          <button type="button" className="btn btn-primary seo-mini" onClick={fix} disabled={pending || !!href} data-testid="seo-fix-claude">
            Fix with Claude Code
          </button>
        )}
        <CopyText text={instructions} label="Copy instructions" className="btn seo-mini" testId="seo-copy-fix" />
        {a.recheck !== "none" && (
          <button type="button" className="btn seo-mini" onClick={fixed} disabled={pending} data-testid="seo-mark-fixed">
            {pending ? "Checking…" : "Mark fixed"}
          </button>
        )}
      </div>
      {msg && (
        <p className={msg.ok ? "bs-ok" : "bs-bad"} role="status" data-testid="seo-action-msg">
          {msg.text} {href && <Link href={href}>Open it →</Link>}
        </p>
      )}
    </li>
  );
}

export function ActionList({ actions, clientId, siteId, canFix }: { actions: Action[]; clientId: string; siteId: string; canFix: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? actions : actions.slice(0, 8);
  return (
    <>
      <ol className="seo-actions" data-testid="seo-actions">
        {shown.map((a, i) => (
          <ActionItem key={a.id} a={a} clientId={clientId} siteId={siteId} canFix={canFix} rank={i + 1} />
        ))}
      </ol>
      {actions.length > 8 && (
        <button type="button" className="btn seo-mini" onClick={() => setAll(!all)} data-testid="seo-actions-all">
          {all ? "Show the top 8" : `Show all ${actions.length}`}
        </button>
      )}
    </>
  );
}
