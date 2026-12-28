import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRole } from "@/lib/supabase/types";
import { loadClientMeters } from "@/lib/client-work";
import { HEALTH_LABEL } from "@/lib/deadlines";
import { loadLoads } from "@/lib/guide/load";
import { points } from "@/lib/guide/types";
import { displayName, initials as initialsOf } from "@/lib/names";

export const dynamic = "force-dynamic";

/**
 * The admin-side list of videographers, built the same shape as
 * /app/clients: a list here, a detail page behind each row.
 *
 * Management only. middleware.ts already keeps videographers and
 * clients out of /app/videographers entirely (it isn't in their
 * ALLOWED_PREFIXES), and `profiles`' RLS decides what comes back
 * regardless — but staff can reach any /app path, so this checks for
 * management specifically rather than letting a staff member browse
 * the whole team's workload.
 */
export default async function VideographersPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const role = (profile as { role?: string } | null)?.role as ProfileRole | undefined;

  if (role !== "ceo" && role !== "operations_manager") {
    redirect("/app/dashboard");
  }

  const [{ data: videographers }, { data: assignments }, { data: openTasks }, { data: upcoming }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .eq("role", "videographer")
        .order("full_name", { nullsFirst: false }),
      supabase.from("client_staff").select("staff_id, client_id"),
      supabase.from("tasks").select("id, assigned_to").eq("done", false),
      supabase
        .from("schedule_events")
        .select("id, assigned_to, starts_at")
        .gte("starts_at", new Date().toISOString()),
    ]);

  type Row = { id: string; full_name: string | null; avatar_url: string | null };
  const rows = (videographers ?? []) as unknown as Row[];

  // 0094: how much each person is carrying, and any of their clients that's behind.
  const [loads, meters] = await Promise.all([loadLoads(supabase, rows.map((r) => r.id)).catch(() => new Map()), loadClientMeters(supabase).catch(() => [])]);
  const behind = new Map(meters.filter((m) => !m.internal && (m.meter.health === "late" || m.meter.health === "behind")).map((m) => [m.clientId, HEALTH_LABEL[m.meter.health].toLowerCase()]));

  const clientCount = new Map<string, number>();
  for (const a of (assignments ?? []) as unknown as { staff_id: string }[]) {
    clientCount.set(a.staff_id, (clientCount.get(a.staff_id) ?? 0) + 1);
  }

  const taskCount = new Map<string, number>();
  for (const t of (openTasks ?? []) as unknown as { assigned_to: string | null }[]) {
    if (t.assigned_to) taskCount.set(t.assigned_to, (taskCount.get(t.assigned_to) ?? 0) + 1);
  }

  const nextEvent = new Map<string, string>();
  for (const e of ((upcoming ?? []) as unknown as { assigned_to: string | null; starts_at: string }[]).sort(
    (a, b) => a.starts_at.localeCompare(b.starts_at)
  )) {
    if (e.assigned_to && !nextEvent.has(e.assigned_to)) nextEvent.set(e.assigned_to, e.starts_at);
  }

  return (
    <main className="page">
      <div className="page-head">
        <h1 className="page-title page-title-accent">Videographers</h1>
        <Link href="/app/settings/logins" className="btn" style={{ textDecoration: "none" }}>
          + Add a videographer
        </Link>
      </div>

      {rows.length === 0 ? (
        <p style={{ fontFamily: "var(--font-body)", fontSize: 14, color: "var(--text-3)" }}>
          No videographers yet. Create one under Logins and they'll appear here.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((v) => {
            const next = nextEvent.get(v.id);
            const load = loads.get(v.id) as import("@/lib/guide/load").PersonLoad | undefined;
            const over = Boolean(load && load.max !== null && load.total > load.max + 1e-9);
            const late = (load?.rows ?? []).filter((r) => behind.has(r.clientId));
            const unset = (load?.rows ?? []).filter((r) => r.points === null);
            return (
              <li key={v.id}>
                <Link
                  href={`/app/videographers/${v.id}`}
                  className="card card-link"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    padding: "16px 18px",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: "50%",
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-display)",
                      fontSize: 16,
                      color: "var(--text-2)",
                      flexShrink: 0,
                    }}
                  >
                    {initialsOf(v.full_name)}
                  </span>

                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontFamily: "var(--font-body)", fontSize: 15, fontWeight: 600, color: "var(--text-1)" }}>
                      {displayName(v.full_name)}
                    </span>
                    <span style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-3)", marginTop: 3 }}>
                      {clientCount.get(v.id) ?? 0} client{(clientCount.get(v.id) ?? 0) === 1 ? "" : "s"}
                      {" · "}
                      {taskCount.get(v.id) ?? 0} open task{(taskCount.get(v.id) ?? 0) === 1 ? "" : "s"}
                      {next
                        ? ` · next: ${new Date(next).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                        : " · nothing scheduled"}
                    </span>
                    {load && load.rows.length > 0 && (
                      <span className="vg-person">
                        <span className={over ? "pill pill-danger" : "pill"}>
                          {points(load.total)}
                          {load.max !== null ? ` of ${points(load.max)}` : ""} load points{over ? ": too much for their level" : ""}
                        </span>
                        {late.map((r) => (
                          <span key={r.clientId} className={behind.get(r.clientId) === "late" ? "pill pill-danger" : "pill pill-warn"}>
                            {r.name}: {behind.get(r.clientId)}
                          </span>
                        ))}
                        {unset.length > 0 && <span className="pill pill-warn">No package set: {unset.map((r) => r.name).join(", ")}</span>}
                      </span>
                    )}
                  </span>

                  <span aria-hidden="true" style={{ color: "var(--accent)", flexShrink: 0, lineHeight: 0 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

