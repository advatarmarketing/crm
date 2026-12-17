"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Drag a list into order by a handle: mouse, finger or the arrow keys.
 *
 * The pointer is followed on the whole page rather than captured on the
 * handle: the row moves in the list while it's dragged, and moving it
 * loses a capture, so the drop would never be seen.
 *
 * Rows must carry data-drag-id={id} inside the element given listRef.
 */
export function useDragOrder({ ids, onDrop }: { ids: string[]; onDrop: (ids: string[]) => void }) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const order = dragOrder ?? ids;

  function dragTo(clientY: number) {
    if (!dragId || !listRef.current) return;
    // Its new place = how many of the OTHER rows sit above the pointer.
    // Counting the dragged row too made a row moved downward jump one
    // place past where it was dropped.
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-drag-id]"));
    const index = rows.filter((r) => {
      if (r.dataset.dragId === dragId) return false;
      const box = r.getBoundingClientRect();
      return box.top + box.height / 2 < clientY;
    }).length;
    setDragOrder((o) => {
      if (!o) return o;
      const from = o.indexOf(dragId);
      if (from < 0 || from === index) return o;
      const next = o.slice();
      next.splice(from, 1);
      next.splice(index, 0, dragId);
      return next;
    });
  }

  function endDrag() {
    if (!dragId) return;
    const after = dragOrder ?? ids;
    setDragId(null);
    setDragOrder(null);
    if (after.join() !== ids.join()) onDrop(after);
  }

  const live = useRef({ dragTo, endDrag });
  live.current = { dragTo, endDrag };
  useEffect(() => {
    if (!dragId) return;
    const move = (e: PointerEvent) => live.current.dragTo(e.clientY);
    const up = () => live.current.endDrag();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragId]);

  function nudge(id: string, by: number) {
    const next = ids.slice();
    const i = next.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= next.length) return;
    next.splice(i, 1);
    next.splice(j, 0, id);
    onDrop(next);
  }

  const handleProps = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      setDragOrder(ids);
      setDragId(id);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "ArrowUp") (e.preventDefault(), nudge(id, -1));
      if (e.key === "ArrowDown") (e.preventDefault(), nudge(id, 1));
    },
  });

  return { order, dragId, listRef, handleProps };
}

export function DragDots() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="9" cy="6" r="1.8" />
      <circle cx="15" cy="6" r="1.8" />
      <circle cx="9" cy="12" r="1.8" />
      <circle cx="15" cy="12" r="1.8" />
      <circle cx="9" cy="18" r="1.8" />
      <circle cx="15" cy="18" r="1.8" />
    </svg>
  );
}
