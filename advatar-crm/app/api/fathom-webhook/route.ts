import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { matchClient, readRecording, signedByFathom, teamByEmail } from "@/lib/sales/fathom";
import { recordingMatched } from "@/lib/sales/recordings";

export const dynamic = "force-dynamic";

/**
 * A finished call, sent by Fathom (0090). Only believed when it's signed
 * with our secret. The recording is kept and matched to a client by the
 * person's email and the booked time; if that isn't clear it waits on
 * Prospects for someone to say whose it was. It never makes a client.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!signedByFathom(rawBody, request.headers, process.env.FATHOM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Not signed by Fathom." }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "That isn't a recording." }, { status: 400 });
  }

  const team = await teamByEmail();
  const r = readRecording(payload, team);
  if (!r.title && !r.summary && !r.lines.length && !r.url) return NextResponse.json({ ok: true, status: "nothing in it" });
  // A meeting with only our own people on it isn't a client call.
  if (r.emails.length > 1 && r.emails.every((e) => team.has(e))) return NextResponse.json({ ok: true, status: "team meeting, not kept" });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const callId = r.id ? `fathom:${r.id}` : `fathom:${request.headers.get("webhook-id")}`;
  const { data: before } = await db.from("fathom_calls").select("id").in("fathom_call_id", [callId, r.id ?? callId]).limit(1);
  if (before?.length) return NextResponse.json({ ok: true, status: "already here" });

  const match = await matchClient(r.emails, r.startedAt, team);
  const { data: row, error } = await db
    .from("fathom_calls")
    .insert({
      fathom_call_id: callId,
      source: "webhook",
      title: r.title,
      meeting_url: r.url,
      summary: r.summary,
      action_items: r.actions,
      transcript: r.lines.length ? r.lines : null,
      started_at: r.startedAt,
      ended_at: r.endedAt,
      invitees: r.emails,
      person_id: r.recordedBy ? team.get(r.recordedBy)?.id ?? null : null,
      received_at: new Date().toISOString(),
      client_id: match.clientId,
      matched_by: match.how,
      applied: Boolean(match.clientId),
      reviewed_at: match.clientId ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ ok: true, status: "already here" });
    console.error("fathom-webhook: couldn't save the recording", error.message);
    return NextResponse.json({ error: "Couldn't save the recording." }, { status: 500 });
  }
  if (match.clientId) await recordingMatched(row.id);
  else {
    const { data: ceos } = await db.from("profiles").select("id").eq("role", "ceo");
    if (ceos?.length)
      await db.from("notifications").insert(ceos.map((c: { id: string }) => ({ user_id: c.id, kind: "meeting", title: "Who was this call with?", body: `${r.title ?? "A recorded call"} came in from Fathom. Say which client it was.`, href: "/app/prospects?tab=calls" })));
  }
  return NextResponse.json({ ok: true, matched: Boolean(match.clientId) });
}
