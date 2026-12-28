"use client";

import { plain } from "@/lib/plain-error";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { detailLabel, DETAILS, detailsIn, MSG_CHANNELS, pieces, SENDERS, type MsgChannel, type Sender, type SystemMessage } from "@/lib/message-format";
import { plainError, shortDate, type SystemStage, type SystemStep } from "@/lib/system-format";

type Editable = Pick<SystemMessage, "title" | "when_to_use" | "channel" | "subject" | "body" | "who" | "stage_id" | "steps" | "ticks" | "many">;
type Version = { id: string; subject: string | null; body: string; replaced_at: string };

/** Every message we send, by stage. The team reads and searches; the CEO edits, and old versions are kept. */
export function MessageLibrary({ messages, stages, steps, rules, reviewLink, canEdit }: { messages: SystemMessage[]; stages: SystemStage[]; steps: SystemStep[]; rules: string | null; reviewLink: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // The generated types don't know 0089 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createClient() as any;

  async function run(query: PromiseLike<{ error: { message: string } | null; data?: unknown[] | null }>, msg: string) {
    setError(null);
    const { error: e, data } = await query;
    if (e) return setError(plainError(e.message));
    if (data && !data.length) return setError("That couldn't be saved. Refresh the page and try again.");
    setEditing(null);
    setSaved(msg);
    setTimeout(() => setSaved(null), 2500);
    router.refresh();
  }
  const save = (id: string, patch: Partial<SystemMessage>, msg = "Message saved.") => run(db.from("system_messages").update(patch).eq("id", id).select("id"), msg);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const active = messages.filter((m) => m.active);
  const hits = active.filter((m) => {
    const all = `${m.title} ${m.when_to_use ?? ""} ${m.subject ?? ""} ${m.body} ${stages.find((s) => s.id === m.stage_id)?.name ?? "any time"}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const groups = [...stages.map((s) => ({ id: s.id as number | null, name: `${s.id}. ${s.name}` })), { id: null, name: "Any time" }];
  const out = messages.filter((m) => !m.active);
  const stepText = new Map(steps.map((s) => [s.id, s.text]));

  return (
    <div>
      {saved && (
        <p className="rn-ok" role="status">
          ✓ {saved}
        </p>
      )}
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      <input className="msg-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages, e.g. reminder" aria-label="Search messages" />
      {!words.length && (rules || canEdit) && <Rules rules={rules} reviewLink={reviewLink} canEdit={canEdit} onSave={(p) => run(db.from("system_settings").update(p).eq("id", true).select("id"), "Saved.")} />}
      {words.length > 0 && !hits.length && <p className="cw-empty">No message matches that.</p>}
      {groups.map((g) => {
        const list = hits.filter((m) => m.stage_id === g.id);
        if (!list.length && (words.length || !canEdit)) return null;
        const adding = `new-${g.id ?? "any"}`;
        return (
          <details key={`${g.id}-${words.length > 0}`} className="card card-pad-sm sy-book" open={words.length > 0 || undefined}>
            <summary>
              <strong>{g.name}</strong>
              <span>
                {list.length} message{list.length === 1 ? "" : "s"}
              </span>
            </summary>
            <ul className="sy-booksteps">
              {list.map((m) => (
                <li key={m.id}>
                  {editing === m.id ? (
                    <MessageForm m={m} stages={stages} steps={steps} onCancel={() => setEditing(null)} onSave={(p) => save(m.id, p)} />
                  ) : (
                    <>
                      <p>
                        <strong>{m.title}</strong>
                      </p>
                      <p className="sy-meta">
                        <span>{MSG_CHANNELS[m.channel]}</span>
                        {m.who !== "lead" && <span>{SENDERS[m.who]}</span>}
                        {m.steps.some((s) => stepText.has(s)) && <span>Shows on: {m.steps.map((s) => stepText.get(s)).filter(Boolean).join(" · ")}</span>}
                      </p>
                      {m.when_to_use && <p className="sy-howtext">{m.when_to_use}</p>}
                      <div className="msg-text">
                        {m.subject && (
                          <p className="msg-subject">
                            <Shown text={m.subject} />
                          </p>
                        )}
                        <Shown text={m.body} />
                      </div>
                      {canEdit && (
                        <p className="sy-bookbtns">
                          <button type="button" className="sy-linkbtn" onClick={() => setEditing(m.id)}>
                            Edit
                          </button>
                          <Versions id={m.id} db={db} onRestore={(v) => save(m.id, { subject: v.subject, body: v.body }, "Old version brought back.")} />
                          <button
                            type="button"
                            className="sy-linkbtn"
                            onClick={() => {
                              if (confirm("Take this message out? What's already been sent stays on record, and you can bring it back.")) void save(m.id, { active: false }, "Message taken out.");
                            }}
                          >
                            Take out
                          </button>
                        </p>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {canEdit &&
              !words.length &&
              (editing === adding ? (
                <MessageForm
                  m={{ title: "", when_to_use: null, channel: "whatsapp", subject: null, body: "", who: "lead", stage_id: g.id, steps: [], ticks: true, many: false }}
                  stages={stages}
                  steps={steps}
                  onCancel={() => setEditing(null)}
                  onSave={(p) => run(db.from("system_messages").insert({ ...p, position: (list[list.length - 1]?.position ?? 0) + 10 }).select("id"), "Message added.")}
                />
              ) : (
                <button type="button" className="btn" onClick={() => setEditing(adding)}>
                  + Add a message
                </button>
              ))}
          </details>
        );
      })}
      {canEdit && !words.length && out.length > 0 && (
        <details className="sy-past">
          <summary>Taken out ({out.length})</summary>
          {out.map((m) => (
            <p key={m.id} className="sy-meta">
              <span>{m.title}</span>
              <button type="button" className="sy-linkbtn" onClick={() => save(m.id, { active: true }, "Message brought back.")}>
                Bring it back
              </button>
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

function Shown({ text }: { text: string }) {
  return (
    <>
      {pieces(text).map((p, i) =>
        p.gap ? (
          <span key={i} className="msg-detail">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Versions({ id, db, onRestore }: { id: string; db: any; onRestore: (v: Version) => void }) {
  const [list, setList] = useState<Version[] | null>(null);
  const [open, setOpen] = useState(false);
  async function show() {
    setOpen(!open);
    if (open) return;
    const { data } = await db.from("system_message_versions").select("id, subject, body, replaced_at").eq("message_id", id).order("replaced_at", { ascending: false }).limit(30);
    setList((data ?? []) as Version[]);
  }
  return (
    <>
      <button type="button" className="sy-linkbtn" aria-expanded={open} onClick={show}>
        Old versions
      </button>
      {open && (
        <span className="msg-versions">
          {!list ? (
            "Loading…"
          ) : !list.length ? (
            "It hasn't been changed yet."
          ) : (
            list.map((v) => (
              <span key={v.id} className="msg-version">
                <strong>Until {shortDate(v.replaced_at)}</strong>
                <span className="msg-text">
                  {v.subject && <Shown text={`${v.subject}\n\n`} />}
                  <Shown text={v.body} />
                </span>
                <button type="button" className="sy-linkbtn" onClick={() => (setOpen(false), onRestore(v))}>
                  Use this version again
                </button>
              </span>
            ))
          )}
        </span>
      )}
    </>
  );
}

function MessageForm({ m, stages, steps, onSave, onCancel }: { m: Editable; stages: SystemStage[]; steps: SystemStep[]; onSave: (p: Editable) => void; onCancel: () => void }) {
  const [v, setV] = useState<Editable>({ title: m.title, when_to_use: m.when_to_use, channel: m.channel, subject: m.subject, body: m.body, who: m.who, stage_id: m.stage_id, steps: m.steps, ticks: m.ticks, many: m.many });
  const area = useRef<HTMLTextAreaElement>(null);
  const asks = useMemo(() => detailsIn(`${v.channel === "email" ? v.subject ?? "" : ""}\n${v.body}`).filter((k) => !DETAILS[k]), [v]);
  const broken = /\{\{|\}\}/.test(`${v.subject ?? ""}${v.body}`.replace(/\{\{\s*[^{}]+?\s*\}\}/g, ""));

  function insert(key: string) {
    if (!key) return;
    const el = area.current;
    const at = el?.selectionStart ?? v.body.length;
    const end = el?.selectionEnd ?? at;
    setV({ ...v, body: `${v.body.slice(0, at)}{{${key}}}${v.body.slice(end)}` });
    el?.focus();
  }

  return (
    <form
      className="sy-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...v, title: v.title.trim(), body: v.body.trim(), when_to_use: v.when_to_use?.trim() || null, subject: v.channel === "email" ? v.subject?.trim() || null : null });
      }}
    >
      <label>
        <span>Name</span>
        <input required value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </label>
      <label>
        <span>When to use it</span>
        <textarea value={v.when_to_use ?? ""} maxLength={600} rows={2} onChange={(e) => setV({ ...v, when_to_use: e.target.value })} />
      </label>
      <div className="sy-fields">
        <label>
          <span>How it&rsquo;s sent</span>
          <select value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value as MsgChannel })}>
            {(Object.keys(MSG_CHANNELS) as MsgChannel[]).map((c) => (
              <option key={c} value={c}>
                {MSG_CHANNELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Who can send it</span>
          <select value={v.who} onChange={(e) => setV({ ...v, who: e.target.value as Sender })}>
            {(Object.keys(SENDERS) as Sender[]).map((c) => (
              <option key={c} value={c}>
                {SENDERS[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Stage</span>
          <select value={v.stage_id ?? ""} onChange={(e) => setV({ ...v, stage_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Any time</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}. {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {v.channel === "email" && (
        <label>
          <span>Subject</span>
          <input required value={v.subject ?? ""} maxLength={200} onChange={(e) => setV({ ...v, subject: e.target.value })} />
        </label>
      )}
      <label>
        <span>The message</span>
        <textarea ref={area} required value={v.body} maxLength={5000} rows={Math.min(18, v.body.split("\n").length + 5)} onChange={(e) => setV({ ...v, body: e.target.value })} />
      </label>
      <label>
        <span>Add a detail the CRM fills in</span>
        <select value="" onChange={(e) => insert(e.target.value)}>
          <option value="">Choose one…</option>
          {Object.keys(DETAILS).map((k) => (
            <option key={k} value={k}>
              {detailLabel(k)}
            </option>
          ))}
        </select>
      </label>
      {asks.length > 0 && <p className="cw-sub">The sender will be asked for: {asks.map((k) => detailLabel(k).toLowerCase()).join("; ")}.</p>}
      {broken && <p className="sy-error">A detail needs two curly brackets on each side, like {"{{first_name}}"}.</p>}
      <div className="msg-steps">
        <span>Shows inside these steps</span>
        {v.steps.map((id) => {
          const s = steps.find((x) => x.id === id);
          return s ? (
            <span key={id} className="sy-chip" data-on>
              {s.stage_id}. {s.text}
              <button type="button" aria-label={`Remove from: ${s.text}`} onClick={() => setV({ ...v, steps: v.steps.filter((x) => x !== id) })}>
                ×
              </button>
            </span>
          ) : null;
        })}
        <select value="" aria-label="Add it to a step" onChange={(e) => e.target.value && setV({ ...v, steps: [...v.steps, e.target.value] })}>
          <option value="">Add it to a step…</option>
          {stages.map((st) => (
            <optgroup key={st.id} label={`${st.id}. ${st.name}`}>
              {steps
                .filter((s) => s.stage_id === st.id && !v.steps.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.text.slice(0, 90)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <label className="sy-check">
        <input type="checkbox" checked={v.ticks} onChange={(e) => setV({ ...v, ticks: e.target.checked })} />
        <span>Sending it finishes the step</span>
      </label>
      <label className="sy-check">
        <input type="checkbox" checked={v.many} onChange={(e) => setV({ ...v, many: e.target.checked })} />
        <span>Normal to send more than once (e.g. for each video)</span>
      </label>
      <div className="sy-formbtns">
        <button type="submit" className="btn btn-primary" disabled={broken}>
          Save
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Rules({ rules, reviewLink, canEdit, onSave }: { rules: string | null; reviewLink: string | null; canEdit: boolean; onSave: (p: { message_rules: string | null; review_link: string | null }) => void }) {
  const [edit, setEdit] = useState(false);
  const [r, setR] = useState(rules ?? "");
  const [l, setL] = useState(reviewLink ?? "");
  return (
    <details className="card card-pad-sm sy-book">
      <summary>
        <strong>When to message, email or call</strong>
        <span>{canEdit && !reviewLink ? "Add our Google review link" : ""}</span>
      </summary>
      {!edit ? (
        <>
          {rules && <p className="sy-howtext">{rules}</p>}
          {canEdit && (
            <p className="sy-bookbtns">
              <span className="cw-sub">Google review link: {reviewLink ?? "not added yet"}</span>
              <button type="button" className="sy-linkbtn" onClick={() => setEdit(true)}>
                Edit
              </button>
            </p>
          )}
        </>
      ) : (
        <form
          className="sy-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ message_rules: r.trim() || null, review_link: l.trim() || null });
            setEdit(false);
          }}
        >
          <label>
            <span>The rules</span>
            <textarea value={r} maxLength={4000} rows={9} onChange={(e) => setR(e.target.value)} />
          </label>
          <label>
            <span>Our Google review link (fills itself into the review messages)</span>
            <input type="url" pattern="https://.*" value={l} maxLength={500} placeholder="https://g.page/r/…" onChange={(e) => setL(e.target.value)} />
          </label>
          <div className="sy-formbtns">
            <button type="submit" className="btn btn-primary">
              Save
            </button>
            <button type="button" className="btn" onClick={() => setEdit(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
