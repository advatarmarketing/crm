"use client";

import { plain } from "@/lib/plain-error";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DUE_FROM, dueWords, HOW_CAME, joinDue, OWNERS, parseDue, plainError, SERVICES, WEEKDAYS, type DueParts, type Owner, type SystemStage, type SystemStep } from "@/lib/system-format";

type Hours = { day_start: string; day_end: string; days: number[] };

/** Every stage and step. The CEO edits; everyone else reads it as the handbook. */
export function Handbook({ stages, steps, hours, canEdit }: { stages: SystemStage[]; steps: SystemStep[]; hours: Hours | null; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // The generated types don't know 0088 yet.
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
  const saveStep = (id: string, patch: Partial<SystemStep>, msg = "Step saved.") => run(db.from("system_steps").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("id"), msg);

  async function move(list: SystemStep[], i: number, dir: -1 | 1) {
    const order = [...list];
    [order[i], order[i + dir]] = [order[i + dir], order[i]];
    setError(null);
    for (const [n, s] of order.entries()) {
      if (s.position === (n + 1) * 10) continue;
      const { error: e } = await db.from("system_steps").update({ position: (n + 1) * 10 }).eq("id", s.id);
      if (e) return setError(plainError(e.message));
    }
    router.refresh();
  }

  return (
    <div>
      {error && (
        <p className="cw-alert" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="je-saved" role="status">
          {saved}
        </p>
      )}
      {canEdit && hours && <HoursForm hours={hours} onSave={(h) => run(db.from("system_settings").update(h).eq("id", true).select("id"), "Working hours saved.")} />}
      {stages.map((st) => {
        const list = steps.filter((s) => s.stage_id === st.id);
        return (
          <details key={st.id} className="card card-pad-sm sy-book">
            <summary>
              <strong>
                {st.id}. {st.name}
              </strong>
              <span>
                {st.service?.length ? `Only for ${st.service.map((x) => SERVICES.find((s) => s.id === x)?.label ?? x).join(" or ")} · ` : st.repeats === "month" ? "Every month · " : st.repeats === "week" ? "Every week · " : ""}
                {list.length} steps
              </span>
            </summary>
            {editing === `stage-${st.id}` ? (
              <StageForm st={st} onCancel={() => setEditing(null)} onSave={(p) => run(db.from("system_stages").update(p).eq("id", st.id).select("id"), "Stage saved.")} />
            ) : (
              <>
                {st.goal && <p className="sy-goal">{st.goal}</p>}
                {st.always && (
                  <p className="sy-always">
                    <strong>Always:</strong> {st.always}
                  </p>
                )}
                {st.done_when && (
                  <p className="sy-goal">
                    <strong>Done when:</strong> {st.done_when}
                  </p>
                )}
                {canEdit && (
                  <button type="button" className="sy-linkbtn" onClick={() => setEditing(`stage-${st.id}`)}>
                    Edit this stage&rsquo;s words
                  </button>
                )}
              </>
            )}
            <ol className="sy-booksteps">
              {list.map((s, i) => (
                <li key={s.id}>
                  {editing === s.id ? (
                    <StepForm s={s} onCancel={() => setEditing(null)} onSave={(p) => saveStep(s.id, p)} />
                  ) : (
                    <>
                      <p>
                        {s.text} {s.must && <span className="sy-must">Must</span>}
                      </p>
                      <p className="sy-meta">
                        <span>{OWNERS[s.owner]}</span>
                        <span>{dueWords(s.due)}</span>
                        {s.auto_key && <span>Ticks itself</span>}
                        {onlyFor(s) && <span>Only for: {onlyFor(s)}</span>}
                      </p>
                      {s.how && <p className="sy-howtext">{s.how}</p>}
                      {canEdit && (
                        <p className="sy-bookbtns">
                          <button type="button" className="sy-linkbtn" onClick={() => setEditing(s.id)}>
                            Edit
                          </button>
                          <button type="button" className="sy-linkbtn" disabled={i === 0} onClick={() => move(list, i, -1)} aria-label={`Move up: ${s.text}`}>
                            ↑ Up
                          </button>
                          <button type="button" className="sy-linkbtn" disabled={i === list.length - 1} onClick={() => move(list, i, 1)} aria-label={`Move down: ${s.text}`}>
                            ↓ Down
                          </button>
                          <button
                            type="button"
                            className="sy-linkbtn"
                            onClick={() => {
                              if (confirm("Take this step out? Clients who've already ticked it keep the record.")) void saveStep(s.id, { active: false }, "Step taken out.");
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
            </ol>
            {canEdit &&
              (editing === `new-${st.id}` ? (
                <StepForm
                  s={{ text: "", how: null, owner: "lead", must: false, due: null, needs: [], came: [] }}
                  onCancel={() => setEditing(null)}
                  onSave={(p) => run(db.from("system_steps").insert({ ...p, stage_id: st.id, position: (list[list.length - 1]?.position ?? 0) + 10 }).select("id"), "Step added.")}
                />
              ) : (
                <button type="button" className="btn" onClick={() => setEditing(`new-${st.id}`)}>
                  + Add a step
                </button>
              ))}
          </details>
        );
      })}
    </div>
  );
}

function onlyFor(s: SystemStep): string {
  const special: Record<string, string> = { day14: "the week of day 14", day30: "the week of day 30", calling: "clients we call for" };
  return [...s.needs.map((n) => SERVICES.find((x) => x.id === n)?.label ?? special[n] ?? n), ...s.came.map((c) => HOW_CAME.find((h) => h.id === c)?.label ?? c)].join(", ").toLowerCase();
}

function StageForm({ st, onSave, onCancel }: { st: SystemStage; onSave: (p: Partial<SystemStage>) => void; onCancel: () => void }) {
  const [v, setV] = useState({ name: st.name, goal: st.goal ?? "", done_when: st.done_when ?? "", always: st.always ?? "" });
  return (
    <form
      className="sy-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ name: v.name.trim(), goal: v.goal.trim() || null, done_when: v.done_when.trim() || null, always: v.always.trim() || null });
      }}
    >
      <label>
        <span>Name</span>
        <input required value={v.name} maxLength={120} onChange={(e) => setV({ ...v, name: e.target.value })} />
      </label>
      <label>
        <span>Goal</span>
        <textarea value={v.goal} maxLength={600} rows={2} onChange={(e) => setV({ ...v, goal: e.target.value })} />
      </label>
      <label>
        <span>Done when</span>
        <textarea value={v.done_when} maxLength={600} rows={2} onChange={(e) => setV({ ...v, done_when: e.target.value })} />
      </label>
      <label>
        <span>Always (rules that aren&rsquo;t a tick)</span>
        <textarea value={v.always} maxLength={1500} rows={3} onChange={(e) => setV({ ...v, always: e.target.value })} />
      </label>
      <FormButtons onCancel={onCancel} />
    </form>
  );
}

type Editable = Pick<SystemStep, "text" | "how" | "owner" | "must" | "due" | "needs" | "came">;

function StepForm({ s, onSave, onCancel }: { s: Editable; onSave: (p: Editable) => void; onCancel: () => void }) {
  const [v, setV] = useState<Editable>({ text: s.text, how: s.how, owner: s.owner, must: s.must, due: s.due, needs: s.needs, came: s.came });
  const d: DueParts | null = parseDue(v.due);
  const weekly = d?.from === "week";
  const setD = (p: Partial<DueParts>) => setV({ ...v, due: joinDue({ from: "start", n: 1, unit: "d", ...d, ...p }) });
  const toggle = (k: "needs" | "came", id: string) => setV({ ...v, [k]: v[k].includes(id) ? v[k].filter((x) => x !== id) : [...v[k], id] });
  return (
    <form
      className="sy-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...v, text: v.text.trim(), how: v.how?.trim() || null });
      }}
    >
      <label>
        <span>The step</span>
        <textarea required value={v.text} maxLength={600} rows={2} onChange={(e) => setV({ ...v, text: e.target.value })} />
      </label>
      <label>
        <span>How to do it</span>
        <textarea value={v.how ?? ""} maxLength={4000} rows={3} onChange={(e) => setV({ ...v, how: e.target.value })} />
      </label>
      <div className="sy-fields">
        <label>
          <span>Who does it</span>
          <select value={v.owner} onChange={(e) => setV({ ...v, owner: e.target.value as Owner })}>
            {(Object.keys(OWNERS) as Owner[]).map((o) => (
              <option key={o} value={o}>
                {OWNERS[o]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Due, counted from</span>
          <select value={d?.from ?? ""} onChange={(e) => setV({ ...v, due: e.target.value ? joinDue({ from: e.target.value, n: d && e.target.value !== "week" ? d.n : 1, unit: d?.unit ?? "d" }) : null })}>
            <option value="">No set time</option>
            {DUE_FROM.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
            <option value="week">a day of the week</option>
          </select>
        </label>
        {d && weekly && (
          <label>
            <span>Which day</span>
            <select value={d.n} onChange={(e) => setD({ n: Number(e.target.value), unit: "d" })}>
              {WEEKDAYS.map((w, i) => (
                <option key={w} value={i + 1}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        )}
        {d && !weekly && (
          <>
            <label>
              <span>How many</span>
              <input type="number" min={0} max={365} value={Math.abs(d.n)} onChange={(e) => setD({ n: Number(e.target.value) * (d.n < 0 ? -1 : 1) })} />
            </label>
            <label>
              <span>Of what</span>
              <select value={d.unit} onChange={(e) => setD({ unit: e.target.value as DueParts["unit"] })}>
                <option value="h">working hours</option>
                <option value="d">days</option>
                <option value="w">working days</option>
              </select>
            </label>
            <label>
              <span>Before or after</span>
              <select value={d.n < 0 ? "before" : "after"} onChange={(e) => setD({ n: Math.max(1, Math.abs(d.n)) * (e.target.value === "before" ? -1 : 1) })}>
                <option value="after">after</option>
                <option value="before">before</option>
              </select>
            </label>
          </>
        )}
      </div>
      <label className="sy-check">
        <input type="checkbox" checked={v.must} onChange={(e) => setV({ ...v, must: e.target.checked })} />
        <span>Must be done before the stage can finish</span>
      </label>
      <fieldset>
        <legend>Only for clients with (none ticked means everyone)</legend>
        {SERVICES.map((x) => (
          <label key={x.id} className="sy-chip" data-on={v.needs.includes(x.id) || undefined}>
            <input type="checkbox" checked={v.needs.includes(x.id)} onChange={() => toggle("needs", x.id)} />
            {x.label}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Only for people who came by (none ticked means everyone)</legend>
        {HOW_CAME.map((x) => (
          <label key={x.id} className="sy-chip" data-on={v.came.includes(x.id) || undefined}>
            <input type="checkbox" checked={v.came.includes(x.id)} onChange={() => toggle("came", x.id)} />
            {x.label}
          </label>
        ))}
      </fieldset>
      <FormButtons onCancel={onCancel} />
    </form>
  );
}

function FormButtons({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="sy-formbtns">
      <button type="submit" className="btn btn-primary">
        Save
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function HoursForm({ hours, onSave }: { hours: Hours; onSave: (h: Hours) => void }) {
  const [v, setV] = useState({ ...hours, day_start: hours.day_start.slice(0, 5), day_end: hours.day_end.slice(0, 5) });
  const bad = v.day_end <= v.day_start || !v.days.length;
  return (
    <details className="card card-pad-sm sy-book">
      <summary>
        <strong>Working hours</strong>
        <span>
          {v.day_start} to {v.day_end}
        </span>
      </summary>
      <form
        className="sy-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(v);
        }}
      >
        <p className="cw-sub">Due times only count these hours. &ldquo;Within 1 hour&rdquo; at 5.30pm means the next morning.</p>
        <div className="sy-fields">
          <label>
            <span>Start</span>
            <input type="time" required value={v.day_start} onChange={(e) => setV({ ...v, day_start: e.target.value })} />
          </label>
          <label>
            <span>Finish</span>
            <input type="time" required value={v.day_end} onChange={(e) => setV({ ...v, day_end: e.target.value })} />
          </label>
        </div>
        <fieldset>
          <legend>Days</legend>
          {WEEKDAYS.map((w, i) => (
            <label key={w} className="sy-chip" data-on={v.days.includes(i + 1) || undefined}>
              <input type="checkbox" checked={v.days.includes(i + 1)} onChange={() => setV({ ...v, days: v.days.includes(i + 1) ? v.days.filter((x) => x !== i + 1) : [...v.days, i + 1].sort() })} />
              {w}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn btn-primary" disabled={bad}>
          Save hours
        </button>
      </form>
    </details>
  );
}
