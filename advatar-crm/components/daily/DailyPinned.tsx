import { todayKey } from "@/lib/videos";
import { addDays, loadDaily } from "@/lib/daily";
import { DailyPinnedCard } from "./Daily";

/**
 * The daily tasks group pinned to the dashboard (0073), for ticking
 * today's off without leaving it. Nothing when none is pinned, or when
 * 0073 hasn't been run. Reads the person's own rows only (owner-only RLS).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function DailyPinned({ supabase }: { supabase: any }) {
  const utc = todayKey();
  const state = await loadDaily(supabase, { activeOnly: true, checksSince: addDays(utc, -2) }).catch(() => null);
  const group = state?.groups.find((g) => g.active && g.pinned);
  if (!state || !group) return null;
  const tasks = state.tasks.filter((t) => t.group_id === group.id && !t.removed_at).sort((a, b) => a.position - b.position);
  return <DailyPinnedCard group={group} tasks={tasks} checks={state.checks} serverDay={utc} />;
}
