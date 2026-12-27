import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A recording now belongs to a client: join it to the call run in call
 * mode around the same time, note it on the client, and tell the person
 * who was on it that they can see how it went.
 */
export async function recordingMatched(callId: string): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: c } = await db.from("fathom_calls").select("id, client_id, title, person_id, started_at, received_at, clients(name, stage)").eq("id", callId).maybeSingle();
  if (!c?.client_id) return;
  const at = Date.parse(c.started_at ?? c.received_at);
  const { data: runs } = await db
    .from("sales_calls")
    .select("id, started_by, started_at")
    .eq("client_id", c.client_id)
    .gte("started_at", new Date(at - 2 * 3600000).toISOString())
    .lte("started_at", new Date(at + 2 * 3600000).toISOString());
  const near = ((runs ?? []) as { id: string; started_by: string | null; started_at: string }[]).sort((a, b) => Math.abs(Date.parse(a.started_at) - at) - Math.abs(Date.parse(b.started_at) - at))[0];
  const person = c.person_id ?? near?.started_by ?? null;
  await db.from("fathom_calls").update({ sales_call_id: near?.id ?? null, person_id: person }).eq("id", callId);
  await db.from("client_activity").insert({ client_id: c.client_id, kind: "meeting_linked", summary: `Recording added: ${c.title ?? "a call"}`, actor_id: null });
  if (person && c.clients?.stage !== "active")
    await db.from("notifications").insert({
      user_id: person,
      kind: "meeting",
      title: `Your call with ${c.clients?.name ?? "a client"} is in`,
      body: "See how it went, or draft their proposal from it.",
      href: `/app/clients/${c.client_id}?tab=steps`,
    });
}
