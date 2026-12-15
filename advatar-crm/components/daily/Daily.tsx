"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addDays,
  amountText,
  guessAmount,
  localDay,
  monthRange,
  taskStats,
  type DailyCheck,
  type DailyGroup,
  type DailyState,
  type DailyTask,
} from "@/lib/daily";
import {
  addDailyTask,
  createDailyGroup,
  deleteDailyGroup,
  pinDailyGroup,
  removeDailyTask,
  renameDailyGroup,
  reorderDailyTasks,
  tickDailyTask,
  updateDailyTask,
  activateDailyGroup,
} from "@/app/app/todo/daily-actions";

/* ------------------------------------------------------------------ */
/* Shared state: the Daily tasks and Daily data tabs read the same     */
/* ticks, so ticking something shows in the totals straight away.      */
/* ------------------------------------------------------------------ */

interface Ctx {
  state: DailyState;
  today: string;
  setTasks: (fn: (t: DailyTask[]) => DailyTask[]) => void;
  setChecks: (fn: (c: DailyCheck[]) => DailyCheck[]) => void;
  refresh: () => void;
}

const DailyCtx = createContext<Ctx | null>(null);

function useDaily(): Ctx {
  const c = useContext(DailyCtx);
  if (!c) throw new Error("Daily components need a DailyProvider");
  return c;
}

/** The person's own calendar day, kept current past midnight. */
function useToday(serverDay: string): string {
  const [today, setToday] = useState(serverDay);
  useEffect(() => {
    const tick = () => setToday(localDay());
    tick();
    const t = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return today;
}

export function DailyProvider({ initial, serverDay, children }: { initial: DailyState; serverDay: string; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  // A refresh (after making a group, say) brings new data from the server.
  useEffect(() => setState(initial), [initial]);
  const today = useToday(serverDay);
  const value = useMemo<Ctx>(
    () => ({
      state,
      today,
      setTasks: (fn) => setState((s) => ({ ...s, tasks: fn(s.tasks) })),
      setChecks: (fn) => setState((s) => ({ ...s, checks: fn(s.checks) })),
      refresh: () => router.refresh(),
    }),
    [state, today, router]
  );
  return <DailyCtx.Provider value={value}>{children}</DailyCtx.Provider>;
}

/* ------------------------------------------------------------------ */
/* Daily tasks tab                                                     */
/* ------------------------------------------------------------------ */

export function DailyTasks() {
  const { state, refresh } = useDaily();
  const active = state.groups.find((g) => g.active) ?? null;
  const past = state.groups.filter((g) => !g.active);
  const [error, setError] = useState<string | null>(null);

  if (!state.ready) return <p className="dl-note">Daily tasks start once database update 0073 has been run in Supabase.</p>;

  return (
    <div className="dl">
      {error && <p className="dl-error">{error}</p>}
      {active ? (
        <ActiveGroup group={active} onError={setError} />
      ) : (
        <div className="dl-empty">
          <h3>Make your first group of daily tasks</h3>
          <p>The things you want to do every day: &ldquo;Read 2 pages of Qur&rsquo;an&rdquo;, &ldquo;10 sales calls&rdquo;, &ldquo;Gym&rdquo;. Tick them off each day and Daily data adds it all up.</p>
          <NewGroup current={null} onError={setError} onDone={refresh} first />
        </div>
      )}

      {active && (
        <details className="dl-new">
          <summary>+ Start a new group</summary>
          <p className="dl-help">
            For a new period, or to improve on this one. &ldquo;{active.name}&rdquo; is kept with everything ticked in it, under Past groups, but isn&rsquo;t used any more.
          </p>
          <NewGroup current={active} onError={setError} onDone={refresh} />
        </details>
      )}

      {past.length > 0 && (
        <section className="dl-past">
          <h3>Past groups</h3>
          <ul>
            {past.map((g) => (
              <PastGroup key={g.id} group={g} onError={setError} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ActiveGroup({ group, onError }: { group: DailyGroup; onError: (e: string | null) => void }) {
  const { state, today, setTasks, setChecks, refresh } = useDaily();
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const date = day === "today" ? today : addDays(today, -1);
  const tasks = state.tasks.filter((t) => t.group_id === group.id && !t.removed_at).sort((a, b) => a.position - b.position);
  const doneSet = new Set(state.checks.filter((c) => c.day === date).map((c) => c.task_id));
  const doneCount = tasks.filter((t) => doneSet.has(t.id)).length;
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(group.name);
  const [pinned, setPinned] = useState(group.pinned);
  useEffect(() => setPinned(group.pinned), [group.pinned]);

  const tick = async (t: DailyTask) => {
    const done = !doneSet.has(t.id);
    setChecks((cs) => (done ? [...cs, { task_id: t.id, day: date, amount: t.unit ? t.amount : null }] : cs.filter((c) => !(c.task_id === t.id && c.day === date))));
    const r = await tickDailyTask(t.id, date, done);
    if (!r.ok) {
      onError(r.error);
      setChecks((cs) => (done ? cs.filter((c) => !(c.task_id === t.id && c.day === date)) : [...cs, { task_id: t.id, day: date, amount: t.amount }]));
    } else onError(null);
  };

  const reorder = async (ids: string[]) => {
    setTasks((all) => all.map((t) => (ids.includes(t.id) ? { ...t, position: ids.indexOf(t.id) } : t)));
    const r = await reorderDailyTasks(group.id, ids);
    if (!r.ok) onError(r.error);
  };

  return (
    <section className="dl-card">
      <header className="dl-head">
        {renaming ? (
          <form
            className="dl-rename"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await renameDailyGroup(group.id, name);
              if (!r.ok) return onError(r.error);
              setRenaming(false);
              refresh();
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus aria-label="Group name" />
            <button className="btn btn-primary" type="submit">
              Save
            </button>
            <button className="btn" type="button" onClick={() => (setName(group.name), setRenaming(false))}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="dl-title">
            <span className="dl-kicker">In use since {niceDate(group.created_at.slice(0, 10))}</span>
            <h3>
              {group.name}{" "}
              <button type="button" className="dl-link" onClick={() => setRenaming(true)}>
                Rename
              </button>
            </h3>
          </div>
        )}
        <button
          type="button"
          className="dl-pin"
          aria-pressed={pinned}
          onClick={async () => {
            setPinned(!pinned);
            const r = await pinDailyGroup(group.id, !pinned);
            if (!r.ok) {
              setPinned(pinned);
              onError(r.error);
            }
          }}
        >
          <PinIcon /> {pinned ? "Pinned to dashboard" : "Pin to dashboard"}
        </button>
      </header>

      <div className="dl-daybar">
        <div className="dl-seg" role="radiogroup" aria-label="Which day">
          <button type="button" role="radio" aria-checked={day === "today"} onClick={() => setDay("today")}>
            Today
          </button>
          <button type="button" role="radio" aria-checked={day === "yesterday"} onClick={() => setDay("yesterday")}>
            Yesterday
          </button>
        </div>
        <span className="dl-count">
          {tasks.length === 0 ? "No tasks yet" : doneCount === tasks.length ? `All ${tasks.length} done` : `${doneCount} of ${tasks.length} done`}
        </span>
      </div>
      {tasks.length > 0 && (
        <div className="dl-bar" aria-hidden="true">
          <span style={{ width: `${(doneCount / tasks.length) * 100}%` }} />
        </div>
      )}

      <Checklist tasks={tasks} doneSet={doneSet} onTick={tick} onReorder={reorder} editable onError={onError} />
      <AddTask groupId={group.id} onError={onError} />
    </section>
  );
}

/** The ticking list. With `editable`, tasks can be dragged into order, edited and removed. */
function Checklist({
  tasks,
  doneSet,
  onTick,
  onReorder,
  editable = false,
  onError,
}: {
  tasks: DailyTask[];
  doneSet: Set<string>;
  onTick: (t: DailyTask) => void;
  onReorder?: (ids: string[]) => void;
  editable?: boolean;
  onError?: (e: string | null) => void;
}) {
  const [order, setOrder] = useState(tasks.map((t) => t.id));
  const [dragId, setDragId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const startOrder = useRef<string[]>([]);
  // Keep the order in step with the tasks, unless mid-drag.
  const key = tasks.map((t) => t.id).join(",");
  useEffect(() => {
    if (!dragId) setOrder(tasks.map((t) => t.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const shown = order.map((id) => byId.get(id)).filter(Boolean) as DailyTask[];

  const moveTo = (clientY: number) => {
    if (!dragId || !listRef.current) return;
    const items = Array.from(listRef.current.querySelectorAll<HTMLLIElement>("li[data-id]"));
    let index = items.length - 1;
    for (let i = 0; i < items.length; i++) {
      const r = items[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        index = i;
        break;
      }
    }
    setOrder((o) => {
      const from = o.indexOf(dragId);
      if (from === index || from < 0) return o;
      const next = o.slice();
      next.splice(from, 1);
      next.splice(index, 0, dragId);
      return next;
    });
  };
  const finish = () => {
    if (!dragId) return;
    setDragId(null);
    if (order.join() !== startOrder.current.join()) onReorder?.(order);
  };
  const nudge = (id: string, by: number) => {
    const i = order.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = order.slice();
    next.splice(i, 1);
    next.splice(j, 0, id);
    setOrder(next);
    onReorder?.(next);
  };

  if (!shown.length) return null;
  return (
    <ul className="dl-list" ref={listRef} data-dragging={dragId ? "true" : undefined}>
      {shown.map((t) => {
        const done = doneSet.has(t.id);
        if (editing === t.id) return <EditTask key={t.id} task={t} onClose={() => setEditing(null)} onError={onError} />;
        return (
          <li key={t.id} data-id={t.id} data-done={done ? "true" : undefined} data-drag={dragId === t.id ? "true" : undefined}>
            {editable && (
              <button
                type="button"
                className="dl-handle"
                aria-label={`Move "${t.text}" (drag, or use the arrow keys)`}
                title="Drag to change the order"
                onPointerDown={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  startOrder.current = order;
                  setDragId(t.id);
                }}
                onPointerMove={(e) => dragId === t.id && moveTo(e.clientY)}
                onPointerUp={finish}
                onPointerCancel={finish}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp") (e.preventDefault(), nudge(t.id, -1));
                  if (e.key === "ArrowDown") (e.preventDefault(), nudge(t.id, 1));
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="9" cy="6" r="1.8" />
                  <circle cx="15" cy="6" r="1.8" />
                  <circle cx="9" cy="12" r="1.8" />
                  <circle cx="15" cy="12" r="1.8" />
                  <circle cx="9" cy="18" r="1.8" />
                  <circle cx="15" cy="18" r="1.8" />
                </svg>
              </button>
            )}
            <button type="button" className="dl-tick" role="checkbox" aria-checked={done} onClick={() => onTick(t)}>
              <span className="dl-box" aria-hidden="true">
                {done && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className="dl-text">{t.text}</span>
              {showAmount(t) ? <span className="dl-amt">{amountText(t.amount!, t.unit)}</span> : null}
            </button>
            {editable && (
              <button type="button" className="dl-link dl-edit" onClick={() => setEditing(t.id)}>
                Edit
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EditTask({ task, onClose, onError }: { task: DailyTask; onClose: () => void; onError?: (e: string | null) => void }) {
  const { setTasks, refresh } = useDaily();
  const [text, setText] = useState(task.text);
  const [amount, setAmount] = useState(task.amount == null ? "" : String(task.amount));
  const [unit, setUnit] = useState(task.unit ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <li className="dl-editing">
      <TaskFields text={text} setText={setText} amount={amount} setAmount={setAmount} unit={unit} setUnit={setUnit} />
      <div className="dl-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !text.trim()}
          onClick={async () => {
            setBusy(true);
            const r = await updateDailyTask(task.id, text, amount, unit);
            setBusy(false);
            if (!r.ok) return onError?.(r.error);
            const a = Number(amount) > 0 && unit.trim() ? Number(amount) : null;
            setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, text: text.trim(), amount: a, unit: a ? unit.trim() : null } : t)));
            onClose();
          }}
        >
          Save
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="dl-link dl-danger"
          disabled={busy}
          onClick={async () => {
            if (!window.confirm(`Remove "${task.text}"? What you've already done still counts on Daily data.`)) return;
            setBusy(true);
            const r = await removeDailyTask(task.id);
            setBusy(false);
            if (!r.ok) return onError?.(r.error);
            setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, removed_at: new Date().toISOString() } : t)));
            refresh();
          }}
        >
          Remove
        </button>
      </div>
    </li>
  );
}

function TaskFields({
  text,
  setText,
  amount,
  setAmount,
  unit,
  setUnit,
  onEnter,
  auto = false,
}: {
  text: string;
  setText: (s: string) => void;
  amount: string;
  setAmount: (s: string) => void;
  unit: string;
  setUnit: (s: string) => void;
  onEnter?: () => void;
  auto?: boolean;
}) {
  // While adding, "Read 2 pages of Qur'an" fills in 2 and pages, until you change them.
  const touched = useRef(false);
  return (
    <div className="dl-fields">
      <input
        value={text}
        maxLength={200}
        placeholder="e.g. Read 2 pages of Qur'an"
        aria-label="Daily task"
        onChange={(e) => {
          setText(e.target.value);
          if (auto && !touched.current) {
            const g = guessAmount(e.target.value);
            setAmount(g ? String(g.amount) : "");
            setUnit(g ? g.unit : "");
          }
        }}
        onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
      />
      <label className="dl-counts">
        <span>Each day counts as</span>
        <input
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          value={amount}
          placeholder="2"
          aria-label="Amount each day"
          onChange={(e) => {
            touched.current = true;
            setAmount(e.target.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
        />
        <input
          value={unit}
          maxLength={40}
          placeholder="pages"
          aria-label="Counted in"
          onChange={(e) => {
            touched.current = true;
            setUnit(e.target.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
        />
      </label>
    </div>
  );
}

function AddTask({ groupId, onError }: { groupId: string; onError: (e: string | null) => void }) {
  const { setTasks } = useDaily();
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState("");
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    const r = await addDailyTask(groupId, text, amount, unit);
    setBusy(false);
    if (!r.ok) return onError(r.error);
    onError(null);
    const a = Number(amount) > 0 && unit.trim() ? Number(amount) : null;
    setTasks((all) => [
      ...all,
      { id: r.task.id, group_id: groupId, text: text.trim(), amount: a, unit: a ? unit.trim() : null, position: r.task.position, created_at: r.task.created_at, removed_at: null },
    ]);
    setText("");
    setAmount("");
    setUnit("");
    setN((x) => x + 1);
  };
  return (
    <div className="dl-add">
      <TaskFields key={n} text={text} setText={setText} amount={amount} setAmount={setAmount} unit={unit} setUnit={setUnit} onEnter={add} auto />
      <button type="button" className="btn btn-primary" onClick={add} disabled={busy || !text.trim()}>
        {busy ? "Adding…" : "Add"}
      </button>
      <p className="dl-help">
        &ldquo;Each day counts as&rdquo; is what Daily data adds up: 2 pages a day for 46 days is 92 pages. Leave it empty for a simple yes or no, counted in days.
      </p>
    </div>
  );
}

function NewGroup({ current, onError, onDone, first = false }: { current: DailyGroup | null; onError: (e: string | null) => void; onDone: () => void; first?: boolean }) {
  const [name, setName] = useState("");
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="dl-newform"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await createDailyGroup(name, current && copy ? current.id : null);
        setBusy(false);
        if (!r.ok) return onError(r.error);
        onError(null);
        setName("");
        onDone();
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={first ? "Name it, e.g. My daily routine" : "e.g. January 2027 routine"} aria-label="Group name" />
      {current && (
        <label className="dl-check">
          <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
          Start with the tasks from &ldquo;{current.name}&rdquo; (change them after)
        </label>
      )}
      <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
        {busy ? "Starting…" : first ? "Create group" : "Start new group"}
      </button>
    </form>
  );
}

function PastGroup({ group, onError }: { group: DailyGroup; onError: (e: string | null) => void }) {
  const { state, refresh } = useDaily();
  const [busy, setBusy] = useState(false);
  const tasks = state.tasks.filter((t) => t.group_id === group.id);
  const ids = new Set(tasks.map((t) => t.id));
  const ticks = state.checks.filter((c) => ids.has(c.task_id)).length;
  return (
    <li>
      <div>
        <b>{group.name}</b>
        <small>
          {niceDate(group.created_at.slice(0, 10))} – {group.retired_at ? niceDate(group.retired_at.slice(0, 10)) : "?"} · {tasks.filter((t) => !t.removed_at).length} tasks · {ticks} ticked
        </small>
      </div>
      <div className="dl-row">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await activateDailyGroup(group.id);
            setBusy(false);
            if (!r.ok) return onError(r.error);
            refresh();
          }}
        >
          Use again
        </button>
        <button
          type="button"
          className="dl-link dl-danger"
          disabled={busy}
          onClick={async () => {
            if (!window.confirm(`Delete "${group.name}" and everything ticked in it? Its totals disappear from Daily data. This can't be undone.`)) return;
            setBusy(true);
            const r = await deleteDailyGroup(group.id);
            setBusy(false);
            if (!r.ok) return onError(r.error);
            refresh();
          }}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Daily data tab                                                      */
/* ------------------------------------------------------------------ */

export function DailyData() {
  const { state, today } = useDaily();
  const active = state.groups.find((g) => g.active) ?? null;
  const [groupId, setGroupId] = useState<string>(active?.id ?? "all");
  const [range, setRange] = useState<"month" | "all">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  useEffect(() => setMonth(today.slice(0, 7)), [today]);

  if (!state.ready) return <p className="dl-note">Daily data starts once database update 0073 has been run in Supabase.</p>;
  if (!state.groups.length) return <p className="dl-note">Nothing yet. Make a group on Daily tasks and start ticking: the totals build up here.</p>;

  const groups = groupId === "all" ? state.groups : state.groups.filter((g) => g.id === groupId);
  const tasks = state.tasks.filter((t) => groups.some((g) => g.id === t.group_id));
  const ids = new Set(tasks.map((t) => t.id));
  const checks = state.checks.filter((c) => ids.has(c.task_id));
  const first = [...tasks.map((t) => t.created_at.slice(0, 10)), ...checks.map((c) => c.day)].sort()[0] ?? today;
  const { from, to } = range === "month" ? monthRange(`${month}-01`) : { from: first, to: today };
  const stats = taskStats(tasks, checks, from, to, today);
  // Only tasks that were around in this range.
  const shown = stats.filter((s) => s.days > 0 || (s.possible > 0 && !(s.task.removed_at && s.task.removed_at.slice(0, 10) < from)));
  const ticks = shown.reduce((a, s) => a + s.days, 0);
  const perfect = perfectDays(tasks, checks, from, to < today ? to : today);
  const monthDays = range === "month" ? daysOf(from, to) : [];

  return (
    <div className="dl dl-data">
      <div className="dl-controls">
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Which group">
          <option value="all">All groups</option>
          {state.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
              {g.active ? " (in use)" : ""}
            </option>
          ))}
        </select>
        <div className="dl-seg" role="radiogroup" aria-label="Time">
          <button type="button" role="radio" aria-checked={range === "month"} onClick={() => setRange("month")}>
            Month
          </button>
          <button type="button" role="radio" aria-checked={range === "all"} onClick={() => setRange("all")}>
            All time
          </button>
        </div>
        {range === "month" && (
          <div className="dl-month">
            <button type="button" className="dl-arrow" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              ‹
            </button>
            <b>{monthName(month)}</b>
            <button type="button" className="dl-arrow" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>
              ›
            </button>
          </div>
        )}
      </div>

      <div className="dl-tiles">
        <div className="dl-tile">
          <span>Ticked</span>
          <b>{ticks}</b>
          <small>{range === "month" ? `in ${monthName(month)}` : `since ${niceDate(from)}`}</small>
        </div>
        <div className="dl-tile">
          <span>Everything done</span>
          <b>{perfect}</b>
          <small>{perfect === 1 ? "day" : "days"} with every task ticked</small>
        </div>
        <div className="dl-tile">
          <span>Best streak</span>
          <b>{Math.max(0, ...shown.map((s) => s.best))}</b>
          <small>days in a row, one task</small>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="dl-note">Nothing in this {range === "month" ? "month" : "group"} yet.</p>
      ) : (
        <ul className="dl-stats">
          {shown.map((s) => (
            <li key={s.task.id}>
              <div className="dl-stat-head">
                <div>
                  <b>{s.task.text}</b>
                  {s.task.removed_at && <span className="dl-tag">Removed</span>}
                  {groupId === "all" && <span className="dl-tag">{state.groups.find((g) => g.id === s.task.group_id)?.name}</span>}
                </div>
                <strong>{amountText(s.total, s.task.unit, s.days)}</strong>
              </div>
              <small className="dl-stat-sub">
                Done {s.days} of {s.possible} {s.possible === 1 ? "day" : "days"}
                {s.possible > 0 ? ` (${Math.round((s.days / s.possible) * 100)}%)` : ""}
                {s.task.unit ? ` · ${amountText(s.days, null)}` : ""}
                {s.streak > 0 ? ` · on a ${s.streak}-day streak` : ""}
              </small>
              {range === "month" && (
                <div className="dl-strip" aria-label={`${s.days} days ticked in ${monthName(month)}`}>
                  {monthDays.map((d) => (
                    <span key={d} data-on={s.ticked.has(d) ? "true" : undefined} data-future={d > today ? "true" : undefined} data-today={d === today ? "true" : undefined} title={`${niceDate(d)}${s.ticked.has(d) ? ": done" : ""}`} />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function perfectDays(tasks: DailyTask[], checks: DailyCheck[], from: string, to: string): number {
  if (to < from || !tasks.length) return 0;
  const done = new Set(checks.map((c) => `${c.task_id}|${c.day}`));
  let n = 0;
  for (const d of daysOf(from, to)) {
    const live = tasks.filter((t) => t.created_at.slice(0, 10) <= d && (!t.removed_at || t.removed_at.slice(0, 10) > d));
    if (live.length && live.every((t) => done.has(`${t.id}|${d}`))) n++;
  }
  return n;
}

function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 4000; d = addDays(d, 1)) out.push(d);
  return out;
}

function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + by, 1));
  return t.toISOString().slice(0, 7);
}

function monthName(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function niceDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** The "2 pages" chip, unless the task already says it ("10 sales calls"). */
function showAmount(t: DailyTask): boolean {
  if (!t.unit || !t.amount) return false;
  return !t.text.toLowerCase().includes(`${t.amount} ${t.unit}`.toLowerCase());
}

function PinIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* The dashboard card (the pinned group)                               */
/* ------------------------------------------------------------------ */

export function DailyPinnedCard({ group, tasks, checks: initial, serverDay }: { group: DailyGroup; tasks: DailyTask[]; checks: DailyCheck[]; serverDay: string }) {
  const today = useToday(serverDay);
  const [checks, setChecks] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const doneSet = new Set(checks.filter((c) => c.day === today).map((c) => c.task_id));
  const done = tasks.filter((t) => doneSet.has(t.id)).length;
  const tick = useCallback(
    async (t: DailyTask) => {
      const on = !doneSet.has(t.id);
      setChecks((cs) => (on ? [...cs, { task_id: t.id, day: today, amount: t.amount }] : cs.filter((c) => !(c.task_id === t.id && c.day === today))));
      const r = await tickDailyTask(t.id, today, on);
      if (!r.ok) {
        setError(r.error);
        setChecks((cs) => (on ? cs.filter((c) => !(c.task_id === t.id && c.day === today)) : [...cs, { task_id: t.id, day: today, amount: t.amount }]));
      } else setError(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [today, checks]
  );
  return (
    <section className="section dl-pinned">
      <div className="section-head">
        <h2 className="section-title">{group.name}</h2>
        <p className="section-sub">
          {tasks.length === 0 ? "No tasks yet" : done === tasks.length ? `All ${tasks.length} done today` : `${done} of ${tasks.length} done today`} ·{" "}
          <Link href="/app/todo?tab=daily" style={{ color: "var(--accent)" }}>
            Daily tasks
          </Link>
        </p>
      </div>
      {tasks.length > 0 && (
        <div className="dl-bar" aria-hidden="true">
          <span style={{ width: `${(done / tasks.length) * 100}%` }} />
        </div>
      )}
      {error && <p className="dl-error">{error}</p>}
      <PinnedList tasks={tasks} doneSet={doneSet} onTick={tick} />
    </section>
  );
}

/** The checklist without drag or edit (no DailyProvider on the dashboard). */
function PinnedList({ tasks, doneSet, onTick }: { tasks: DailyTask[]; doneSet: Set<string>; onTick: (t: DailyTask) => void }) {
  return (
    <ul className="dl-list">
      {tasks.map((t) => {
        const done = doneSet.has(t.id);
        return (
          <li key={t.id} data-done={done ? "true" : undefined}>
            <button type="button" className="dl-tick" role="checkbox" aria-checked={done} onClick={() => onTick(t)}>
              <span className="dl-box" aria-hidden="true">
                {done && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className="dl-text">{t.text}</span>
              {showAmount(t) ? <span className="dl-amt">{amountText(t.amount!, t.unit)}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
