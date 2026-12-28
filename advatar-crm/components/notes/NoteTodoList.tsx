"use client";

import { plain } from "@/lib/plain-error";
import { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { NoteTodo } from "@/lib/notes";
import { TASK_PRIORITIES } from "@/lib/tasks";
import { DragDots, useDragOrder } from "@/components/useDragOrder";
import { TaskEditor, TaskLine, type EditPatch, type TodoEntry } from "@/components/TodoPanel";
import type { ClientChoice } from "@/components/SchedulePanel";

/**
 * The to-do lists from someone's notes, shown on their To-do tab.
 *
 * These are the SAME rows the Notes tab shows — note_checklist_items —
 * not copies, so ticking one here ticks it there and there is nothing
 * to keep in sync. They are listed separately from the tasks above
 * because they are a different thing: private, and nobody else can see
 * them. Mixing them into the shared list would make it look as if the
 * team could.
 *
 * Each one works like the to-dos above: drag the dots to put a note's
 * list in order, click it to change the wording, how urgent it is, when
 * it's due and which client (the last three since 0087), or the cross to
 * delete it.
 *
 * Grouped by the note they came from, with a link back to it, because
 * "Charge batteries" on its own does not say which shoot.
 *
 * Done items fold away under a count rather than sitting struck
 * through forever — a list that only grows stops being read.
 */
export function NoteTodoList({
  initial,
  notesHref,
  detailsAvailable = false,
  clients = [],
}: {
  initial: NoteTodo[];
  notesHref: string;
  /** 0087 has been run: urgency, due date and client can be set. */
  detailsAvailable?: boolean;
  clients?: ClientChoice[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState(initial);
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = () => supabase.from("note_checklist_items") as any;

  async function toggle(id: string, done: boolean) {
    const before = items;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, done } : i)));
    setError(null);

    const { error: e } = await table().update({ done }).eq("id", id);
    if (e) {
      setItems(before);
      setError(plain(e));
    }
  }

  async function saveEdit(id: string, patch: EditPatch): Promise<boolean> {
    const text = patch.text.trim().slice(0, 500);
    if (!text) return false;
    const change: Record<string, unknown> = { text };
    if (detailsAvailable) {
      change.due_date = patch.due_date;
      change.client_id = patch.client_id;
      if (patch.priority) change.priority = patch.priority;
    }
    setError(null);
    const { error: e } = await table().update(change).eq("id", id);
    if (e) {
      setError(plain(e));
      return false;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.id === id
          ? {
              ...i,
              text,
              ...(detailsAvailable
                ? {
                    due_date: patch.due_date,
                    client_id: patch.client_id,
                    clientName: patch.clientName,
                    priority: patch.priority ?? i.priority,
                  }
                : {}),
            }
          : i
      )
    );
    return true;
  }

  async function remove(id: string) {
    const before = items;
    setItems((prev) => prev.filter((i) => i.id !== id));
    setEditing((e) => (e === id ? null : e));
    setError(null);
    const { error: e } = await table().delete().eq("id", id);
    if (e) {
      setItems(before);
      setError(plain(e));
    }
  }

  /**
   * Saves a note's open items in a new order. Done items keep their
   * places in the note; the open ones fill the open slots in the new
   * order, so the note reads the same on the Notes tab.
   */
  async function reorder(noteId: string, openIds: string[]) {
    const before = items;
    const inNote = items.filter((i) => i.note_id === noteId);
    const queue = openIds.slice();
    const byId = new Map(inNote.map((i) => [i.id, i]));
    const arranged = inNote.map((i) => (i.done ? i : byId.get(queue.shift() ?? i.id) ?? i));
    const place = new Map(arranged.map((i, n) => [i.id, n]));
    const changed = arranged.filter((i) => i.position !== place.get(i.id));
    // Optimistic: the note's items in their new order, where they were in the list.
    const first = items.findIndex((i) => i.note_id === noteId);
    const rest = items.filter((i) => i.note_id !== noteId);
    setItems([
      ...rest.slice(0, first),
      ...arranged.map((i) => ({ ...i, position: place.get(i.id) })),
      ...rest.slice(first),
    ]);
    setError(null);
    const results: { error: { message: string } | null }[] = await Promise.all(
      changed.map((i) => table().update({ position: place.get(i.id)! }).eq("id", i.id))
    );
    const bad = results.find((x) => x.error);
    if (bad?.error) {
      setItems(before);
      setError(plain(bad.error));
    }
  }

  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const shown = showDone ? items : open;

  // Keep the order loadNoteTodos gave (most recently updated note
  // first) and group consecutive items under their note's title.
  const groups: { noteId: string; title: string; items: NoteTodo[] }[] = [];
  for (const item of shown) {
    const last = groups[groups.length - 1];
    if (last && last.noteId === item.note_id) last.items.push(item);
    else groups.push({ noteId: item.note_id, title: item.noteTitle, items: [item] });
  }

  return (
    <div>
      {error && <p style={{ color: "var(--danger-fg)", fontSize: 12.5, margin: "0 0 10px" }}>{error}</p>}

      {open.length === 0 && !showDone ? (
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-3)", margin: "0 0 10px" }}>
          Nothing outstanding from your notes.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {groups.map((g) => (
            <div key={g.noteId}>
              <Link
                href={`${notesHref}?note=${g.noteId}`}
                style={{
                  display: "inline-block",
                  fontFamily: "var(--font-mono)",
                  fontSize: 10.5,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "var(--text-3)",
                  marginBottom: 8,
                  textDecoration: "none",
                }}
              >
                {g.title} →
              </Link>

              <NoteGroup
                items={g.items}
                editing={editing}
                setEditing={setEditing}
                clients={clients}
                detailsAvailable={detailsAvailable}
                onToggle={toggle}
                onSave={saveEdit}
                onRemove={remove}
                onReorder={(ids) => reorder(g.noteId, ids)}
              />
            </div>
          ))}
        </div>
      )}

      {open.length > 0 && (
        <p style={{ fontFamily: "var(--font-body)", fontSize: 12, color: "var(--text-3)", margin: "10px 0 0" }}>
          Click one to change it. Drag the dots to put each list in order; the note changes too.
        </p>
      )}

      {done.length > 0 && (
        <button
          type="button"
          onClick={() => setShowDone((v) => !v)}
          style={{
            marginTop: 12,
            background: "none",
            border: "none",
            padding: 0,
            cursor: "pointer",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: "var(--text-3)",
          }}
        >
          {showDone ? "Hide done" : `Show ${done.length} done`}
        </button>
      )}
    </div>
  );
}

function asEntry(i: NoteTodo): TodoEntry {
  return {
    id: i.id,
    text: i.text,
    done: i.done,
    due_date: i.due_date ?? null,
    client_id: i.client_id ?? null,
    clientName: i.clientName ?? null,
    priority: i.priority ?? "normal",
    assigned_to: null,
  };
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** One note's items: open ones can be dragged into order within the note. */
function NoteGroup({
  items,
  editing,
  setEditing,
  clients,
  detailsAvailable,
  onToggle,
  onSave,
  onRemove,
  onReorder,
}: {
  items: NoteTodo[];
  editing: string | null;
  setEditing: (id: string | null) => void;
  clients: ClientChoice[];
  detailsAvailable: boolean;
  onToggle: (id: string, done: boolean) => void;
  onSave: (id: string, patch: EditPatch) => Promise<boolean>;
  onRemove: (id: string) => void;
  onReorder: (openIds: string[]) => void;
}) {
  const openIds = items.filter((i) => !i.done).map((i) => i.id);
  const { order, dragId, listRef, handleProps } = useDragOrder({ ids: openIds, onDrop: onReorder });
  const byId = new Map(items.map((i) => [i.id, i]));
  const shown = [...(order.map((id) => byId.get(id)).filter(Boolean) as NoteTodo[]), ...items.filter((i) => i.done)];
  const canDrag = openIds.length > 1;

  return (
    <ul
      ref={listRef}
      className="todo-list"
      data-dragging={dragId ? "true" : undefined}
      style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 }}
    >
      {shown.map((item) => {
        const t = asEntry(item);
        const overdue = !t.done && Boolean(t.due_date) && new Date(t.due_date!) < startOfToday();
        const isOpen = editing === item.id;
        const pill = TASK_PRIORITIES.find((p) => p.id === (t.priority ?? "normal"))?.pill ?? null;
        const handle = handleProps(item.id);

        return (
          <li
            key={item.id}
            className="todo-row"
            data-drag-id={item.done ? undefined : item.id}
            data-drag={dragId === item.id ? "true" : undefined}
            style={{
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              background: overdue ? "var(--danger-bg)" : "var(--surface)",
              border: `1px solid ${overdue ? "var(--danger-border)" : isOpen ? "var(--border-2)" : "var(--border)"}`,
              opacity: item.done ? 0.55 : 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              {canDrag && (
                <button
                  type="button"
                  className="todo-handle"
                  style={{ visibility: item.done ? "hidden" : undefined }}
                  disabled={item.done}
                  aria-label={`Move "${item.text}" up or down (drag, or use the arrow keys)`}
                  title="Drag to put it higher or lower"
                  {...(item.done
                    ? {}
                    : {
                        onPointerDown: (e: React.PointerEvent) => {
                          setEditing(null);
                          handle.onPointerDown(e);
                        },
                        onKeyDown: handle.onKeyDown,
                      })}
                >
                  <DragDots />
                </button>
              )}
              <input
                type="checkbox"
                checked={item.done}
                onChange={(e) => onToggle(item.id, e.target.checked)}
                aria-label={item.done ? `Mark "${item.text}" as not done` : `Mark "${item.text}" as done`}
                style={{
                  width: 16,
                  height: 16,
                  marginTop: 2,
                  accentColor: "var(--text-1)",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              />
              <button
                type="button"
                onClick={() => setEditing(isOpen ? null : item.id)}
                aria-expanded={isOpen}
                title="Edit this to-do"
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  color: "inherit",
                  font: "inherit",
                  minWidth: 0,
                  flex: 1,
                  textAlign: "left",
                  cursor: "pointer",
                  overflowWrap: "anywhere",
                }}
              >
                <TaskLine t={t} overdue={overdue} pill={pill} showPerson={false} showClientLink={false} />
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`Delete ${item.text}`}
                title="Delete"
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-3)",
                  cursor: "pointer",
                  padding: 4,
                  lineHeight: 0,
                  flexShrink: 0,
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {isOpen && (
              <TaskEditor
                task={t}
                clients={clients}
                priorityAvailable={detailsAvailable}
                wordingOnly={!detailsAvailable}
                onCancel={() => setEditing(null)}
                onSave={async (patch) => {
                  const ok = await onSave(item.id, patch);
                  if (ok) setEditing(null);
                  return ok;
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
