"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { checkAction, pastAction, saveAction, talkAction, undoAction, type Past } from "@/app/app/talk/actions";
import { MessageBox } from "@/components/system/MessageBox";
import { whatsappLink, whatsappNumber } from "@/lib/message-format";
import type { Choice, Done, Line, Preview, Tell, Wish } from "@/lib/voice/types";
import { Mic } from "./TalkButton";
import { useSpeech } from "./useSpeech";

const NO_SIGNAL = "No connection. Nothing has changed. Try again when you're back.";
const newId = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "");

export function TalkPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [said, setSaid] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  /** Lines switched on or off by hand. Everything else follows whether it was asked for or only offered. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<"read" | "check" | "save" | "undo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [past, setPast] = useState<Past[] | null>(null);
  const [run, setRun] = useState(newId);
  const box = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const speech = useSpeech((w) => setText((t) => `${t}${t && !/\s$/.test(t) ? " " : ""}${w}`));

  useEffect(() => {
    if (!open) return speech.stop();
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const lines = preview?.lines ?? [];
  const on = (l: Line) => Boolean(l.ready) && (ticks[l.key] ?? !l.offered);
  const chosen = lines.filter(on);
  const waiting = lines.filter((l) => l.ask).length;

  async function go<T>(what: NonNullable<typeof busy>, f: () => Promise<T>): Promise<T | null> {
    setError(null);
    if (navigator.onLine === false) {
      setError(NO_SIGNAL);
      return null;
    }
    setBusy(what);
    try {
      return await f();
    } catch {
      setError(what === "save" ? "The connection dropped. Press Confirm again when you're back: it can't be saved twice." : NO_SIGNAL);
      return null;
    } finally {
      setBusy(null);
    }
  }
  function got(r: { error: string | null; preview?: Preview } | null) {
    if (!r) return false;
    if (r.error) setError(r.error);
    if (r.preview) {
      setPreview(r.preview);
      setRun(newId());
      setTimeout(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
    }
    return Boolean(r.preview);
  }

  async function read() {
    speech.stop();
    const words = `${text}${speech.hearing ? ` ${speech.hearing}` : ""}`.trim();
    if (!words) {
      setError("Say or type what's changed first.");
      box.current?.focus();
      return;
    }
    const all = done ? [words] : [...said, words];
    const wishes = done ? [] : preview?.wishes.filter((w) => w.do !== "question" && w.do !== "refuse" && w.do !== "unclear") ?? [];
    if (got(await go("read", () => talkAction(all, wishes)))) {
      setSaid(all);
      setText("");
      if (done) {
        setDone(null);
        setTicks({});
      }
    }
  }
  const set = async (l: Line, picked: Choice["set"]) => {
    const wishes = preview!.wishes.map((w): Wish => (w.id === l.wish ? { ...w, picked: { ...w.picked, ...picked } } : w));
    got(await go("check", () => checkAction(wishes)));
  };
  function drop(l: Line) {
    const rest = lines.filter((x) => x.key !== l.key);
    const gone = !rest.some((x) => x.wish === l.wish);
    setPreview({ ...preview!, lines: rest, wishes: gone ? preview!.wishes.filter((w) => w.id !== l.wish) : preview!.wishes });
  }
  async function confirm() {
    const r = await go("save", () => saveAction({ id: run, said, wishes: preview!.wishes, keys: chosen.map((l) => ({ key: l.key, mark: l.mark! })) }));
    if (!r) return;
    if (r.changed) {
      setPreview(r.changed);
      setRun(newId());
    }
    if (r.error) return setError(r.error);
    setDone(r.done!);
    setPreview(null);
    setPast(null);
    setText("");
    setTicks({});
    setTimeout(() => top.current?.scrollIntoView({ block: "start" }), 50);
    router.refresh();
  }
  async function undo(id: string) {
    const r = await go("undo", () => undoAction(id).then((e) => ({ e })));
    if (!r) return;
    if (r.e) return setError(r.e);
    if (done?.id === id) setDone({ ...done, undone: true });
    if (past) setPast(past.map((p) => (p.id === id ? { ...p, undone: true, canUndo: false } : p)));
    router.refresh();
  }
  function clear() {
    setPreview(null);
    setSaid([]);
    setDone(null);
    setTicks({});
    setError(null);
    setText("");
  }

  const groups = [...new Set(lines.map((l) => l.group))];
  const nothing = preview && !lines.length && !preview.answers.length && !preview.said.length;

  return (
    <div className="vc-wrap" hidden={!open}>
      <div className="vc-back" onClick={onClose} />
      <div className="vc" role="dialog" aria-modal="true" aria-label="Talk to the CRM" ref={panel} tabIndex={-1}>
        <header className="vc-head">
          <h2>Talk to the CRM</h2>
          {(preview || done || said.length > 0) && !busy && (
            <button type="button" className="sy-linkbtn" onClick={clear}>
              Start again
            </button>
          )}
          <button type="button" className="vc-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="vc-body">
          <div ref={top} />
          {done && (
            <section className="vc-done" aria-label="What was done">
              <p className="vc-big">{done.undone ? "Undone. Everything is back as it was." : done.lines.length === 1 ? "Done." : `Done. ${done.lines.length} changes made.`}</p>
              <ul className="vc-plain" data-off={done.undone || undefined}>
                {done.lines.map((l, i) => (
                  <li key={i}>
                    <strong>{l.what}</strong> {l.now}
                    <small>{l.group}</small>
                  </li>
                ))}
              </ul>
              {!done.undone && (
                <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => undo(done.id)}>
                  {busy === "undo" ? "Undoing…" : "Undo"}
                </button>
              )}
              {!done.undone && done.tell.length > 0 && (
                <div className="vc-tells">
                  <strong>Tell them?</strong>
                  {done.tell.map((t) => (
                    <TellCard key={`${t.to}${t.clientId ?? t.name}`} t={t} />
                  ))}
                </div>
              )}
            </section>
          )}

          {preview && (
            <section aria-label="What I understood" aria-busy={Boolean(busy)}>
              {preview.said.map((s, i) => (
                <p key={i} className="vc-no">
                  {s}
                </p>
              ))}
              {preview.answers.map((a, i) => (
                <div key={i} className="vc-answer">
                  <p className="vc-big">{a.title}</p>
                  {a.lines.length > 0 && (
                    <ul className="vc-plain">
                      {a.lines.map((l, k) => (
                        <li key={k}>
                          {l.href ? <Link href={l.href} onClick={onClose}>{l.text}</Link> : l.text}
                          {l.sub && <small>{l.sub}</small>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {a.note && <p className="sl-hint">{a.note}</p>}
                </div>
              ))}
              {nothing && <p className="vc-no">There&rsquo;s nothing on the list now.</p>}
              {groups.map((g) => (
                <div key={g} className="vc-group">
                  <h3>{g}</h3>
                  <ul>
                    {lines.filter((l) => l.group === g).map((l) => (
                      <LineItem key={l.key} l={l} on={on(l)} busy={Boolean(busy)} toggle={(v) => setTicks({ ...ticks, [l.key]: v })} set={(p) => set(l, p)} drop={() => drop(l)} />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {!preview && !done && (
            <p className="vc-intro">Say what&rsquo;s changed, like &ldquo;Move Bright Smiles&rsquo; shoot to Monday at 10, and remind Sam to tell them.&rdquo; You&rsquo;ll see a list first. Nothing changes until you confirm it.</p>
          )}

          {lines.length > 0 && <p className="vc-ask">Do you confirm these changes, or is there something else?</p>}
          <div className="vc-say">
            <textarea
              ref={box}
              rows={3}
              maxLength={3000}
              value={text}
              aria-label={lines.length ? "Something else" : "What's changed?"}
              placeholder={lines.length ? "e.g. Actually make it Friday" : speech.can ? "Press the microphone, or type here" : "Type here, or use the microphone on your keyboard"}
              onChange={(e) => setText(e.target.value)}
            />
            {speech.on && (
              <p className="vc-hear" aria-live="polite">
                {speech.hearing || "Listening…"}
              </p>
            )}
            <div className="vc-row">
              {speech.can && (
                <button type="button" className="vc-mic" data-on={speech.on || undefined} aria-pressed={speech.on} disabled={Boolean(busy)} onClick={() => (speech.on ? speech.stop() : speech.start())}>
                  <Mic />
                  {speech.on ? "Stop" : "Speak"}
                </button>
              )}
              <button type="button" className={lines.length ? "btn" : "btn btn-primary"} disabled={Boolean(busy) || !(text.trim() || speech.hearing)} onClick={read}>
                {busy === "read" ? "Working it out…" : lines.length ? "Update the list" : "See the changes"}
              </button>
            </div>
            {speech.problem && <p className="vc-warn">{speech.problem}</p>}
          </div>
          {error && (
            <p className="cw-alert" role="alert">
              {error}
            </p>
          )}

          {!preview && (
            <details className="vc-past" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !past && pastAction().then(setPast).catch(() => setPast([]))}>
              <summary>What I&rsquo;ve changed before</summary>
              {!past ? (
                <p className="sl-hint">Loading…</p>
              ) : !past.length ? (
                <p className="sl-hint">Nothing yet.</p>
              ) : (
                <ul>
                  {past.map((p) => (
                    <li key={p.id}>
                      <small>
                        {when(p.at)}
                        {p.undone && ", undone"}
                      </small>
                      <q>{p.said}</q>
                      <ul className="vc-plain" data-off={p.undone || undefined}>
                        {p.lines.map((l, i) => (
                          <li key={i}>
                            {l.group}: <strong>{l.what}</strong> {l.was ? `${l.was} → ` : ""}
                            {l.now}
                          </li>
                        ))}
                      </ul>
                      {p.canUndo && (
                        <button type="button" className="sy-linkbtn" disabled={Boolean(busy)} onClick={() => undo(p.id)}>
                          Undo
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </details>
          )}
        </div>

        {lines.length > 0 && (
          <footer className="vc-foot">
            <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !chosen.length} onClick={confirm}>
              {busy === "save" ? "Saving…" : busy === "check" ? "Checking…" : chosen.length ? `Confirm ${chosen.length === 1 ? "1 change" : `${chosen.length} changes`}` : "Nothing to confirm yet"}
            </button>
            {waiting > 0 && <span className="sl-hint">{waiting === 1 ? "1 still needs an answer." : `${waiting} still need an answer.`} {chosen.length > 0 && (waiting === 1 ? "It won't be saved." : "They won't be saved.")}</span>}
          </footer>
        )}
      </div>
    </div>
  );
}

function LineItem({ l, on, busy, toggle, set, drop }: { l: Line; on: boolean; busy: boolean; toggle: (v: boolean) => void; set: (p: Choice["set"]) => void; drop: () => void }) {
  const [day, setDay] = useState(false);
  const change = (
    <>
      <span className="vc-what">{l.what}</span>
      <span className="vc-now">
        {l.was && <s>{l.was}</s>}
        {l.was && <span aria-label="changes to"> → </span>}
        <b>{l.now}</b>
      </span>
    </>
  );
  return (
    <li className="vc-line" data-off={(l.ready && !on) || undefined} data-ask={Boolean(l.ask) || undefined}>
      {l.ready ? (
        <label>
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
          <span>
            {l.offered && <span className="vc-also">Move this too?</span>}
            {change}
          </span>
        </label>
      ) : (
        <div className="vc-q">
          <span className="vc-what">{l.what}</span>
          {l.problem && <span className="vc-prob">{l.problem}</span>}
          {l.ask && <strong>{l.ask.q}</strong>}
          {l.ask && l.ask.choices.length > 8 && (
            <select aria-label={l.ask.q} disabled={busy} value="" onChange={(e) => set(l.ask!.choices[Number(e.target.value)].set)}>
              <option value="" disabled>
                Choose one
              </option>
              {l.ask.choices.map((c, i) => (
                <option key={i} value={i}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          {l.ask && l.ask.choices.length > 0 && l.ask.choices.length <= 8 && (
            <div className="vc-choices">
              {l.ask.choices.map((c, i) => (
                <button key={i} type="button" className="btn" disabled={busy} onClick={() => set(c.set)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
          {l.ask && l.day !== null && <input type="date" aria-label={l.ask.q} disabled={busy} onChange={(e) => /^20\d\d-/.test(e.target.value) && set({ date: e.target.value })} />}
        </div>
      )}
      {l.warn.map((w) => (
        <p key={w} className="vc-warn">
          {w}
        </p>
      ))}
      <div className="vc-tools">
        {l.ready && l.day && (day ? <input type="date" defaultValue={l.day} aria-label="Another day" disabled={busy} onChange={(e) => /^20\d\d-/.test(e.target.value) && e.target.value !== l.day && (setDay(false), set({ date: e.target.value }))} /> : <button type="button" className="sy-linkbtn" onClick={() => setDay(true)}>Change the day</button>)}
        {!l.ready && (
          <button type="button" className="sy-linkbtn" onClick={drop}>
            Leave it out
          </button>
        )}
      </div>
    </li>
  );
}

/** A message ready to send. Nobody gets it until a person sends it. */
function TellCard({ t }: { t: Tell }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(t.text ?? "");
  const [copied, setCopied] = useState(false);
  const wa = whatsappNumber(t.phone);
  if (!open)
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Get a message ready for {t.name}
      </button>
    );
  if (t.to === "client") return <MessageBox clientId={t.clientId!} messageId={t.messageId!} stepId={null} given={{ changes: t.changes }} onClose={() => setOpen(false)} />;
  return (
    <div className="msg">
      <strong>For {t.name}</strong>
      <textarea className="vc-msg" rows={7} aria-label={`Message for ${t.name}`} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="vc-row">
        <button
          type="button"
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false)
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
        {wa && (
          <a className="btn btn-primary" href={whatsappLink(wa, text)} target="_blank" rel="noreferrer">
            Open in WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}
