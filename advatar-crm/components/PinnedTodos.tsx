import { TodoPanel, type TodoEntry } from "@/components/TodoPanel";
import { withTaskExtras, withTaskPriorities } from "@/lib/tasks";

/**
 * The to-dos the signed-in person pinned to their dashboard (0074), open
 * ones only. Pins are personal (task_pins is owner-only), and the to-dos
 * themselves are read under the person's own RLS, so a pin on something
 * they can no longer see simply doesn't show. Nothing before 0074, or
 * when nothing is pinned.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function PinnedTodos({ supabase }: { supabase: any }) {
  const { data: pins, error } = await supabase.from("task_pins").select("task_id, created_at").order("created_at", { ascending: false }).limit(50);
  if (error || !pins?.length) return null;
  const ids = (pins as { task_id: string }[]).map((p) => p.task_id);
  const { data: rows } = await supabase
    .from("tasks")
    .select("id, text, due_date, done, client_id, assigned_to, clients(name)")
    .in("id", ids)
    .eq("done", false);
  const list = ((rows ?? []) as (TodoEntry & { clients?: { name: string | null } | null })[])
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map(({ clients, ...t }) => ({ ...t, clientName: clients?.name ?? null }));
  if (!list.length) return null;
  const { tasks: prioritised, priorityAvailable } = await withTaskPriorities<TodoEntry>(supabase, list);
  const { tasks } = await withTaskExtras(supabase, prioritised);
  return (
    <section className="section" style={{ maxWidth: 780 }}>
      <div className="section-head">
        <h2 className="section-title">Pinned</h2>
        <p className="section-sub">
          {tasks.length} to-do{tasks.length === 1 ? "" : "s"} you pinned · tap the pin to take one off
        </p>
      </div>
      <TodoPanel initialTasks={tasks} editable={false} canEdit={false} pinsAvailable onlyPinned priorityAvailable={priorityAvailable} showClientLink={false} emptyMessage="Nothing pinned." />
    </section>
  );
}
