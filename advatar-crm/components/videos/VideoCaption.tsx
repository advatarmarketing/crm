"use client";

import { useEffect, useState } from "react";
import { loadCaptionAction, saveCaptionAction, writeCaptionsAction } from "@/app/app/videos/caption-actions";
import {
  CAPTION_CTAS,
  CAPTION_EMOJIS,
  CAPTION_HASHTAGS,
  CAPTION_LENGTHS,
  CAPTION_MAX,
  CAPTION_PLATFORMS,
  DEFAULT_CAPTION_OPTIONS,
  cleanCaptionOptions,
  type CaptionOption,
  type CaptionOptions,
} from "@/lib/captions";

/**
 * The caption that goes out with a video (0068). The team writes it here,
 * or asks the AI: a brief ("what should it say?") plus preset choices
 * (platform, length, hashtags, a hooky first line, emojis, call to
 * action) gives three different captions. "Use this" puts one in the
 * caption box to edit and save; nothing is saved until Save is pressed.
 *
 * The preset choices are remembered per client in this browser, so a
 * client's usual style is already picked next time.
 */

type Chip<T extends string> = { id: T; label: string; hint?: string };

function Chips<T extends string>({ label, items, value, onChange }: { label: string; items: readonly Chip<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="cap-group" role="group" aria-label={label}>
      <span className="vm-label">{label}</span>
      <div className="cap-chips">
        {items.map((x) => (
          <button key={x.id} type="button" className="cap-chip" aria-pressed={value === x.id} onClick={() => onChange(x.id)}>
            {x.label}
            {x.hint && <small>{x.hint}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

const storeKey = (clientId: string) => `advatar:caption-options:${clientId}`;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function VideoCaption({ videoId, clientId, canEdit }: { videoId: string; clientId: string; canEdit: boolean }) {
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [saved, setSaved] = useState("");
  const [text, setText] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "write" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [brief, setBrief] = useState("");
  const [opts, setOpts] = useState<CaptionOptions>(DEFAULT_CAPTION_OPTIONS);
  const [results, setResults] = useState<CaptionOption[] | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [used, setUsed] = useState<number | null>(null);

  useEffect(() => {
    let off = false;
    setLoading(true);
    setMsg(null);
    setResults(null);
    setUsed(null);
    setBrief("");
    loadCaptionAction(videoId).then((r) => {
      if (off) return;
      setSaved(r.caption);
      setText(r.caption);
      setSavedAt(r.updatedAt);
      setAvailable(r.available);
      if (r.error) setMsg({ ok: false, text: r.error });
      setLoading(false);
    });
    return () => {
      off = true;
    };
  }, [videoId]);

  // This client's usual choices, remembered in this browser.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storeKey(clientId));
      setOpts(raw ? cleanCaptionOptions(JSON.parse(raw)) : DEFAULT_CAPTION_OPTIONS);
    } catch {
      setOpts(DEFAULT_CAPTION_OPTIONS);
    }
  }, [clientId]);

  function setOpt<K extends keyof CaptionOptions>(k: K, v: CaptionOptions[K]) {
    setOpts((o) => {
      const next = { ...o, [k]: v };
      try {
        window.localStorage.setItem(storeKey(clientId), JSON.stringify(next));
      } catch {
        // Private window or storage blocked: the choice still applies now.
      }
      return next;
    });
  }

  async function save() {
    setBusy("save");
    setMsg(null);
    const r = await saveCaptionAction(videoId, text).catch(() => ({ error: "It didn’t save. Try again.", updatedAt: undefined }));
    setBusy(null);
    if (r.error) return setMsg({ ok: false, text: r.error });
    setSaved(text.trim());
    setText(text.trim());
    setSavedAt(r.updatedAt ?? new Date().toISOString());
    setMsg({ ok: true, text: "✓ Caption saved." });
  }

  async function write() {
    setBusy("write");
    setAiError(null);
    setUsed(null);
    const r = await writeCaptionsAction(videoId, brief, opts).catch(() => ({ error: "That didn’t work. Try again.", options: undefined }));
    setBusy(null);
    if (r.error || !r.options) return setAiError(r.error ?? "No captions came back. Try again.");
    setResults(r.options);
  }

  function use(i: number) {
    if (!results) return;
    setText(results[i].caption);
    setUsed(i);
    setMsg({ ok: true, text: "In the caption box. Edit it if you like, then press Save caption." });
  }

  async function doCopy(key: string, value: string) {
    if (await copy(value)) {
      setCopied(key);
      window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    }
  }

  if (!available) {
    return (
      <section className="card card-pad vd-card cap">
        <h3 className="vm-sub">Caption</h3>
        <p className="vm-hint">Captions need database update 0068. Once it&rsquo;s run in Supabase, you can write captions here, or have the AI write three for you.</p>
      </section>
    );
  }

  const dirty = text.trim() !== saved.trim();
  const over = text.length > CAPTION_MAX;

  return (
    <section className="card card-pad vd-card cap" aria-label="Caption">
      <div className="cap-head">
        <h3 className="vm-sub">Caption</h3>
        {saved && (
          <button type="button" className="vm-link" onClick={() => doCopy("saved", saved)}>
            {copied === "saved" ? "Copied ✓" : "Copy caption"}
          </button>
        )}
      </div>

      {loading ? (
        <p className="vm-hint">Loading…</p>
      ) : canEdit ? (
        <>
          <textarea
            className="cap-text"
            rows={6}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMsg(null);
            }}
            placeholder="The caption that goes out with this video. Write it here, or let the AI write three below."
          />
          <div className="cap-row">
            <span className={over ? "cap-count is-over" : "cap-count"}>
              {text.length.toLocaleString("en-GB")} / {CAPTION_MAX.toLocaleString("en-GB")}
            </span>
            {savedAt && !dirty && <span className="vm-hint">Saved {new Date(savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy !== null || !dirty || over}>
              {busy === "save" ? "Saving…" : "Save caption"}
            </button>
          </div>
          {msg && (
            <p className={msg.ok ? "cap-ok" : "vm-error"} role="status">
              {msg.text}
            </p>
          )}

          <div className={aiOpen ? "cap-ai is-open" : "cap-ai"}>
            <button type="button" className="cap-ai-toggle" onClick={() => setAiOpen((o) => !o)} aria-expanded={aiOpen}>
              ✦ Write with AI <span aria-hidden="true">{aiOpen ? "▴" : "▾"}</span>
            </button>
            {aiOpen && (
              <div className="cap-ai-body">
                <label className="vd-field">
                  <span className="vm-label">What should it say?</span>
                  <textarea
                    rows={3}
                    value={brief}
                    maxLength={2000}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="e.g. Our Ramadan food pack appeal. We’ve packed 2,000 boxes this week and need volunteers on Saturday."
                  />
                </label>
                <p className="vm-hint cap-note">It also reads this video&rsquo;s script and the client&rsquo;s brand voice. It won&rsquo;t make up facts, prices or dates that aren&rsquo;t here.</p>

                <Chips label="Platform" items={CAPTION_PLATFORMS} value={opts.platform} onChange={(v) => setOpt("platform", v)} />
                <Chips label="Length" items={CAPTION_LENGTHS} value={opts.length} onChange={(v) => setOpt("length", v)} />
                <Chips label="Hashtags" items={CAPTION_HASHTAGS} value={opts.hashtags} onChange={(v) => setOpt("hashtags", v)} />
                <Chips label="Emojis" items={CAPTION_EMOJIS} value={opts.emojis} onChange={(v) => setOpt("emojis", v)} />
                <div className="cap-group">
                  <span className="vm-label">Call to action</span>
                  <select
              aria-label="What to ask people to do" value={opts.cta} onChange={(e) => setOpt("cta", e.target.value as CaptionOptions["cta"])}>
                    {CAPTION_CTAS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="cap-hooky">
                  <input type="checkbox" checked={opts.hooky} onChange={(e) => setOpt("hooky", e.target.checked)} />
                  <span>
                    <strong>Hooky first line</strong>
                    <small>Opens with something that stops the scroll</small>
                  </span>
                </label>

                <button type="button" className="btn btn-primary cap-go" onClick={write} disabled={busy !== null}>
                  {busy === "write" ? "Writing… (about 15 seconds)" : results ? "Write 3 new captions" : "Write 3 captions"}
                </button>
                {aiError && (
                  <p className="vm-error" role="alert">
                    {aiError}
                  </p>
                )}

                {results && (
                  <ol className="cap-results">
                    {results.map((r, i) => (
                      <li key={i} className={used === i ? "cap-result is-used" : "cap-result"}>
                        <div className="cap-result-head">
                          <span className="pr-badge">Option {i + 1}</span>
                          <span className="cap-angle">{r.angle}</span>
                        </div>
                        <p className="cap-result-text">{r.caption}</p>
                        <div className="cap-result-row">
                          <span className="cap-count">{r.caption.length.toLocaleString("en-GB")} characters</span>
                          <button type="button" className="btn" onClick={() => doCopy(`r${i}`, r.caption)}>
                            {copied === `r${i}` ? "Copied ✓" : "Copy"}
                          </button>
                          <button type="button" className={i === 0 ? "btn btn-primary" : "btn"} onClick={() => use(i)}>
                            {used === i ? "In the caption box ✓" : "Use this"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>
        </>
      ) : saved ? (
        <p className="cap-read">{saved}</p>
      ) : (
        <p className="vm-hint">No caption written yet.</p>
      )}
    </section>
  );
}
