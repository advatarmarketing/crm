"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { draftCaseAction, publishCaseAction } from "@/app/app/clients/[id]/story/actions";
import { useSystem } from "@/components/system/useSystem";
import { shortDate } from "@/lib/system-format";
import type { StoryContent, StoryFact, StoryRow } from "@/lib/happy/types";
import { StoryView } from "./StoryView";

const FIELDS: { key: "start" | "did" | "changed" | "next"; label: string; hint: string; only?: "renewal" }[] = [
  { key: "start", label: "Where they started", hint: "The problem they came with and what they wanted." },
  { key: "did", label: "What we did", hint: "Only what's really been done." },
  { key: "changed", label: "What changed", hint: "Real numbers only. If something went down, say so." },
  { key: "next", label: "What's next", hint: "The plan for the next 3 months. Never promise a result.", only: "renewal" },
];

/** The renewal page and the case study. Every number comes from the CRM; the words are yours. */
export function StoryEditor({
  clientId,
  kind,
  row,
  fresh,
  facts,
  numbers,
  said,
  name,
  canPublish,
  canDraft,
}: {
  clientId: string;
  kind: "renewal" | "case";
  row: StoryRow | null;
  /** What we'd write from today's numbers. */
  fresh: StoryContent;
  facts: StoryFact[];
  numbers: number[];
  said: string[];
  name: string;
  canPublish: boolean;
  canDraft: boolean;
}) {
  const router = useRouter();
  const { call, busy, error, setError } = useSystem();
  const [c, setC] = useState<StoryContent>(row?.content ?? fresh);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [who, setWho] = useState("");
  const [words, setWords] = useState("");
  const live = Boolean(row?.published_at);
  const dirty = JSON.stringify(c) !== JSON.stringify(row?.content ?? null);
  const moved = Boolean(row) && JSON.stringify(row!.content.facts ?? []) !== JSON.stringify(facts) && JSON.stringify(c.facts ?? []) !== JSON.stringify(facts);
  const strange = useMemo(() => oddNumbers([c.title, c.start, c.did, c.changed, kind === "renewal" ? "" : c.quote].join("\n"), new Set([...numbers, ...(c.facts ?? []).flatMap((f) => plainNumbers(f.value))])), [c, numbers, kind]);
  const set = (k: keyof StoryContent) => (e: { target: { value: string } }) => {
    setNote(null);
    setC({ ...c, [k]: e.target.value });
  };
  const clean = (x: StoryContent): StoryContent => ({
    ...Object.fromEntries((kind === "case" ? (["title", "start", "did", "changed", "quote", "person", "link"] as const) : (["start", "did", "changed", "next"] as const)).map((k) => [k, (x[k] ?? "").trim()])),
    facts: x.facts ?? [],
  });
  const whole = Boolean(c.did?.trim() && c.changed?.trim() && (kind === "case" ? c.title?.trim() : true));

  async function save(): Promise<boolean> {
    const next = clean(c);
    const ok = await call("story_save", { p_client: clientId, p_kind: kind, p_content: next });
    if (ok) {
      setC(next);
      setNote("Saved.");
    }
    return ok;
  }
  async function draft() {
    setWorking(true);
    setError(null);
    const r = await draftCaseAction(clientId).catch(() => ({ error: "It took too long. Try again.", content: undefined }));
    setWorking(false);
    if (!r.content) return setError(r.error);
    setC({ ...c, ...r.content, facts });
    setNote("Drafted from their real numbers. Read it, change anything, then save.");
  }
  async function publish(on: boolean) {
    setWorking(true);
    setError(null);
    const r = await publishCaseAction(clientId, on).catch(() => ({ error: "That didn't work. Try again." }));
    setWorking(false);
    if (r.error) return setError(r.error);
    setNote(on ? "It's on the enquiry page." : "It's off the enquiry page.");
    router.refresh();
  }

  return (
    <div className="hp-write">
      <section className="card card-pad-sm hp-form">
        {moved && !live && (
          <p className="access-note">
            Their numbers have moved on since this was saved.{" "}
            <button type="button" className="sy-linkbtn" onClick={() => setC({ ...c, facts })}>
              Use today&rsquo;s numbers
            </button>
          </p>
        )}
        {kind === "case" && !live && canDraft && (
          <button type="button" className="btn" disabled={working || busy} onClick={draft}>
            {working ? "Writing…" : "Draft it from their numbers"}
          </button>
        )}
        {kind === "case" && (
          <label className="sl-q">
            <span>Title</span>
            <input value={c.title ?? ""} onChange={set("title")} maxLength={160} disabled={live} />
          </label>
        )}
        {FIELDS.filter((f) => !f.only || f.only === kind).map((f) => (
          <label key={f.key} className="sl-q">
            <span>{f.label}</span>
            <small>{f.hint}</small>
            <textarea rows={3} value={c[f.key] ?? ""} onChange={set(f.key)} maxLength={2000} disabled={live} />
          </label>
        ))}
        {kind === "case" && (
          <>
            <label className="sl-q">
              <span>What they said (if they&rsquo;ve said something)</span>
              <small>Their exact words. Never write it for them.</small>
              <textarea rows={2} value={c.quote ?? ""} onChange={set("quote")} maxLength={600} disabled={live} />
            </label>
            {said.length > 0 && !c.quote?.trim() && (
              <div className="sl-row">
                {said.slice(0, 3).map((s) => (
                  <button key={s} type="button" className="sy-msgbtn" onClick={() => setC({ ...c, quote: s })}>
                    “{s.length > 80 ? `${s.slice(0, 80)}…` : s}”
                  </button>
                ))}
              </div>
            )}
            <label className="sl-q">
              <span>Who they are</span>
              <input value={c.person ?? ""} onChange={set("person")} maxLength={160} placeholder="Name, and what they do" disabled={live} />
            </label>
            <label className="sl-q">
              <span>A video to show (if there is one)</span>
              <input value={c.link ?? ""} onChange={set("link")} maxLength={1000} placeholder="https://" disabled={live} />
            </label>
          </>
        )}
        {strange.length > 0 && !live && (
          <p className="cw-alert">
            {strange.length === 1 ? `${strange[0]} isn't` : `${strange.join(", ")} aren't`} in their numbers. Check {strange.length === 1 ? "it's" : "they're"} real before you share this.
          </p>
        )}
        <div className="sl-row">
          {!live && (
            <button type="button" className={dirty ? "btn btn-primary" : "btn"} disabled={busy || !dirty || !whole} onClick={save}>
              {busy ? "Saving…" : dirty ? "Save" : "Saved"}
            </button>
          )}
          {kind === "renewal" && row && (
            <>
              <button type="button" className={dirty ? "btn" : "btn btn-primary"} disabled={busy || dirty} onClick={async () => (await call("story_share", { p_client: clientId, p_kind: kind, p_on: !row.shared_at })) && setNote(row.shared_at ? "They can't see it any more." : "They can read it in their app now.")}>
                {row.shared_at ? "Stop sharing it" : "Share it with them"}
              </button>
              {row.shared_at && <span className="sl-hint">They can read it in their app.</span>}
            </>
          )}
        </div>
        {row && row.shared_at && dirty && kind === "case" && <p className="sl-hint">Changing the words means asking them again.</p>}
      </section>

      {kind === "case" && row && !dirty && (
        <section className="card card-pad-sm hp-form">
          <h2 className="cw-h">Their permission</h2>
          <p className="cw-sub">
            {row.status === "yes"
              ? `${row.permit_name} said yes${row.permit_at ? ` on ${shortDate(row.permit_at)}` : ""}${row.permit_words ? ", in a message." : ", in their app."}`
              : row.status === "no"
                ? "They'd rather not. Leave it there. Nobody else has seen it."
                : row.status === "asked"
                  ? "It's in their app, waiting for their answer. Nobody else can see it."
                  : "Nobody has seen this. They have to say yes in writing before anyone else does."}
          </p>
          {row.permit_words && <blockquote className="hp-words">{row.permit_words}</blockquote>}
          {(row.status === "draft" || row.status === "asked") && (
            <div className="sl-row">
              <button type="button" className={row.status === "draft" ? "btn btn-primary" : "btn"} disabled={busy} onClick={() => call("story_share", { p_client: clientId, p_kind: "case", p_on: row.status === "draft" })}>
                {row.status === "draft" ? "Ask them in their app" : "Take the ask back"}
              </button>
              <button type="button" className="sy-linkbtn" onClick={() => setWriting(!writing)}>
                They said yes in a message
              </button>
            </div>
          )}
          {writing && row.status !== "yes" && (
            <form
              className="hp-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await call("case_written", { p_client: clientId, p_name: who, p_words: words })) setWriting(false);
              }}
            >
              <p className="sl-hint">Send them this page&rsquo;s words first, so they know what they&rsquo;re saying yes to.</p>
              <label className="sl-q">
                <span>Who said yes</span>
                <input value={who} onChange={(e) => setWho(e.target.value)} maxLength={120} />
              </label>
              <label className="sl-q">
                <span>Paste their message</span>
                <textarea rows={3} value={words} onChange={(e) => setWords(e.target.value)} maxLength={2000} />
              </label>
              <button type="submit" className="btn btn-primary" disabled={busy || who.trim().length < 2 || words.trim().length < 10}>
                Save their permission
              </button>
            </form>
          )}
          {row.status === "yes" &&
            (canPublish ? (
              <div className="sl-row">
                <button type="button" className={live ? "btn" : "btn btn-primary"} disabled={working} onClick={() => publish(!live)}>
                  {working ? "Working…" : live ? "Take it off the enquiry page" : "Put it on the enquiry page"}
                </button>
                {live && (
                  <Link className="btn" href="/enquire" target="_blank">
                    See the page
                  </Link>
                )}
              </div>
            ) : (
              <p className="sl-hint">{live ? "It's on the enquiry page." : "The CEO can put it on the enquiry page now."}</p>
            ))}
        </section>
      )}

      {note && (
        <p className="rn-ok" role="status">
          ✓ {note}
        </p>
      )}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      <section aria-label="How it looks">
        <h2 className="section-title">How it looks to them</h2>
        <div className="card card-pad-sm">
          <StoryView content={clean(c)} name={name} kind={kind} />
        </div>
      </section>
    </div>
  );
}

/** "12,400", "12.4K" and "1.2M" as numbers. */
function plainNumbers(text: string): number[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(k|m)?\b/gi)].map((m) => parseFloat(m[0].replace(/,/g, "")) * (/k/i.test(m[1] ?? "") ? 1000 : /m/i.test(m[1] ?? "") ? 1000000 : 1));
}
/** Numbers in the words that aren't in what we know. Small ones ("3 months") are fine. */
function oddNumbers(text: string, known: Set<number>): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(?:k|m)?\b%?/gi)) {
    const n = plainNumbers(m[0])[0];
    if (n > 12 && !known.has(n) && !(n >= 2015 && n <= 2100)) out.add(m[0].trim());
  }
  return [...out].slice(0, 5);
}
