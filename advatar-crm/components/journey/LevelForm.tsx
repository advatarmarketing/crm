"use client";

import Link from "next/link";
import { useState } from "react";
import { choose } from "@/lib/guide/choices";
import { watchUrl } from "@/lib/guide/types";
import type { JourneyLevel, JourneyStep } from "@/lib/journey";
import { youtubeId } from "@/lib/performance/youtube";
import { plain } from "@/lib/plain-error";
import { createClient } from "@/lib/supabase/client";

const newId = () => crypto.randomUUID().slice(0, 8);
const num = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Math.max(0, Math.round(Number(s))) : null);
type Watch = NonNullable<JourneyLevel["watch"]>;
type Row = { id: string; title: string; link: string; channel: string | null };

/** Saves a level for everyone on the path. Returns what went wrong, in plain words, or null. */
export async function saveLevel(l: JourneyLevel, patch: Partial<JourneyLevel>): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createClient() as any;
  // 0102: a video you've typed in yourself is one you've chosen.
  const fresh = (patch.watch ?? []).map((w) => w.youtube_id).filter((id) => !(l.watch ?? []).some((w) => w.youtube_id === id));
  const kept = await choose(db, fresh, "keep");
  if (kept.error) return plain(kept.error);
  const { data, error } = await db.from("journey_levels").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", l.id).select("id");
  return error ? plain(error) : data?.length ? null : "Only the CEO can change this.";
}

/**
 * Lines you can reword, move, add and take out. Each line keeps its own id,
 * so rewording one keeps everybody's tick on it.
 */
function Lines({ label, hint, items, onChange, max = 30 }: { label: string; hint?: string; items: JourneyStep[]; onChange: (next: JourneyStep[]) => void; max?: number }) {
  const [focus, setFocus] = useState<string | null>(null);
  const swap = (i: number, by: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const add = (at: number) => {
    if (items.length >= max) return;
    const line = { id: newId(), text: "" };
    setFocus(line.id);
    onChange([...items.slice(0, at), line, ...items.slice(at)]);
  };
  function type(i: number, value: string) {
    // Several lines pasted at once become several lines here.
    const [first, ...rest] = value.split(/\r?\n/);
    const extra = rest.map((t) => t.trim()).filter(Boolean).map((t) => ({ id: newId(), text: t.slice(0, 300) }));
    onChange([...items.slice(0, i), { ...items[i], text: first.slice(0, 300) }, ...extra, ...items.slice(i + 1)].slice(0, max));
  }
  return (
    <fieldset className="jl">
      <legend>{label}</legend>
      {hint && <p className="cw-sub">{hint}</p>}
      <ul>
        {items.map((it, i) => (
          <li key={it.id}>
            <textarea
              rows={Math.max(1, Math.ceil(it.text.length / 60))}
              value={it.text}
              aria-label={`${label}, line ${i + 1}`}
              autoFocus={focus === it.id}
              onChange={(e) => type(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                add(i + 1);
              }}
            />
            <span className="jl-act">
              <button type="button" className="btn" disabled={i === 0} onClick={() => swap(i, -1)} aria-label={`Move line ${i + 1} of ${label} up`}>
                ↑
              </button>
              <button type="button" className="btn" disabled={i === items.length - 1} onClick={() => swap(i, 1)} aria-label={`Move line ${i + 1} of ${label} down`}>
                ↓
              </button>
              <button type="button" className="btn" onClick={() => onChange(items.filter((_, n) => n !== i))} aria-label={`Take out line ${i + 1} of ${label}`}>
                ✕
              </button>
            </span>
          </li>
        ))}
      </ul>
      {items.length < max && (
        <button type="button" className="btn jl-add" onClick={() => add(items.length)} aria-label={`Add a line to ${label}`}>
          + Add a line
        </button>
      )}
    </fieldset>
  );
}

const tidy = (list: JourneyStep[]) => list.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text);

/** Everything on one level. The same form on Edit the paths and on a person's own journey. */
export function LevelForm({ l, onSave, onCancel }: { l: JourneyLevel; onSave: (patch: Partial<JourneyLevel>) => void | Promise<void>; onCancel: () => void }) {
  // 0094: the guide's parts. Not shown until its database update has been run.
  const guide = l.learn !== undefined;
  const [f, setF] = useState({
    title: l.title,
    summary: l.summary ?? "",
    clients_min: l.clients_min?.toString() ?? "",
    clients_max: l.clients_max?.toString() ?? "",
    clients_note: l.clients_note ?? "",
    earn_min: l.earn_min?.toString() ?? "",
    earn_max: l.earn_max?.toString() ?? "",
    goal: l.goal ?? "",
    load_text: l.load_text ?? "",
    load_max: l.load_max?.toString() ?? "",
    backlog: l.backlog ?? "",
  });
  const [paid, setPaid] = useState(l.paid);
  const [vision, setVision] = useState(l.vision);
  const [canDo, setCanDo] = useState<JourneyStep[]>(() => l.can_do.map((text, i) => ({ id: `c${i}`, text })));
  const [steps, setSteps] = useState(l.steps);
  const [learn, setLearn] = useState(l.learn ?? []);
  const [practise, setPractise] = useState(l.practise ?? []);
  const [clients, setClients] = useState(l.with_clients ?? []);
  const [watch, setWatch] = useState<Row[]>(() => (l.watch ?? []).map((w, i) => ({ id: `w${i}`, title: w.title, link: watchUrl(w.youtube_id), channel: w.channel ?? null })));
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const put = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const row = (id: string, patch: Partial<Row>) => setWatch((x) => x.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  async function go() {
    const rows = watch.filter((w) => w.link.trim() || w.title.trim());
    const wrong = rows.find((w) => !youtubeId(w.link));
    if (wrong) return setBad(`“${wrong.title.trim() || "One of the videos"}” needs a YouTube link.`);
    const videos: Watch = rows.map((w) => ({ youtube_id: youtubeId(w.link)!, title: w.title.trim() || "Video", channel: w.channel })).filter((w, i, all) => all.findIndex((x) => x.youtube_id === w.youtube_id) === i);
    setBad(null);
    setBusy(true);
    try {
      await onSave({
        title: f.title.trim() || l.title,
        summary: f.summary.trim() || null,
        can_do: tidy(canDo).map((x) => x.text),
        clients_min: num(f.clients_min),
        clients_max: num(f.clients_max),
        clients_note: f.clients_note.trim() || null,
        earn_min: paid ? num(f.earn_min) : null,
        earn_max: paid ? num(f.earn_max) : null,
        paid,
        vision,
        steps: tidy(steps),
        ...(guide ? { goal: f.goal.trim() || null, learn: tidy(learn), practise: tidy(practise), with_clients: tidy(clients), watch: videos, load_text: f.load_text.trim() || null, load_max: num(f.load_max), backlog: f.backlog.trim() || null } : {}),
      });
    } finally {
      setBusy(false);
    }
  }
  const text = (k: keyof typeof f, label: string, max: number, numeric = false, off = false) => (
    <label>
      <span>{label}</span>
      <input type="text" value={f[k]} onChange={put(k)} maxLength={max} inputMode={numeric ? "numeric" : undefined} disabled={off} />
    </label>
  );

  return (
    <div className="pg-edit">
      {text("title", "Level name", 80)}
      <label>
        <span>What this level means</span>
        <textarea rows={2} value={f.summary} onChange={put("summary")} maxLength={2000} />
      </label>
      {guide && text("goal", "Goal", 300)}
      {guide && (
        <>
          <Lines label="Learn" items={learn} onChange={setLearn} />
          <Lines label="Practise" items={practise} onChange={setPractise} />
          <Lines label="With your clients" items={clients} onChange={setClients} />
          <fieldset className="jl">
            <legend>Watch</legend>
            <p className="cw-sub">
              A video you add here shows straight away. The rest show once you press Keep in <Link href="/app/tools/guide/videos#journey">Choose the videos</Link>.
            </p>
            <ul>
              {watch.map((w, i) => (
                <li key={w.id} className="jl-video">
                  <input value={w.title} onChange={(e) => row(w.id, { title: e.target.value })} placeholder="Title" aria-label={`Video ${i + 1}: title`} maxLength={200} />
                  <input value={w.link} onChange={(e) => row(w.id, { link: e.target.value, channel: null })} placeholder="YouTube link" aria-label={`Video ${i + 1}: YouTube link`} maxLength={500} inputMode="url" />
                  <span className="jl-act">
                    <button type="button" className="btn" onClick={() => setWatch((x) => x.filter((v) => v.id !== w.id))} aria-label={`Take out video ${i + 1}`}>
                      ✕
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {watch.length < 20 && (
              <button type="button" className="btn jl-add" onClick={() => setWatch((x) => [...x, { id: newId(), title: "", link: "", channel: null }])}>
                + Add a video
              </button>
            )}
          </fieldset>
        </>
      )}
      <Lines label={guide ? "Proof to move up" : "To move up"} items={steps} onChange={setSteps} />
      <Lines label="What you can do" items={canDo} onChange={setCanDo} max={20} />
      <div className="script-grid">
        {text("clients_min", "Clients from", 6, true)}
        {text("clients_max", "Clients to (blank = “+”)", 6, true)}
        {text("clients_note", "Client note (e.g. or 1 big client)", 120)}
      </div>
      <div className="script-grid">
        {text("earn_min", "Earnings from (£ a month)", 9, true, !paid)}
        {text("earn_max", "Earnings to (£, blank = “+”)", 9, true, !paid)}
      </div>
      <div className="je-checks">
        <label>
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Paid
        </label>
        <label>
          <input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} /> Part of the long-term vision
        </label>
      </div>
      {guide && (
        <div className="script-grid">
          {text("load_text", "Load, in words", 120)}
          {text("load_max", "Most load points (blank = no limit)", 4, true)}
          {text("backlog", "How far ahead to be", 200)}
        </div>
      )}
      {bad && (
        <p className="sy-error" role="alert">
          {bad}
        </p>
      )}
      <div className="script-actions">
        <button type="button" className="btn btn-primary" onClick={() => void go()} disabled={busy}>
          {busy ? "Saving…" : "Save level"}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}
