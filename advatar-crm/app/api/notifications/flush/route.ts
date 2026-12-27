import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAlerts } from "@/lib/alerts/send";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Sends the phone alerts and emails for what's new in the bell.
 *
 * Three things call it, and it doesn't matter if they overlap (lib/alerts/send.ts
 * claims each one before sending it):
 *
 * 1. The database, the moment a notification is made (0092, through pg_net). A
 *    Supabase Database Webhook on `notifications` INSERT does the same job.
 * 2. The database's timer, every 5 minutes (0092, through pg_cron): calls about to
 *    start, late steps, unanswered enquiries, and emails for things nobody opened.
 * 3. Vercel Cron, once a day, as a safety net. This project is on Vercel's Hobby plan,
 *    which fails the WHOLE DEPLOYMENT over anything more often: don't add one here.
 *
 * The database signs its calls with a pass it keeps itself. If NOTIFICATIONS_CRON_SECRET
 * is set, that works too, and callers with neither are turned away. With none set the
 * route stays open: it only ever sends what was already due, to the person it's for.
 */
export async function POST(request: Request) {
  const admin = createAdminClient();
  const secret = process.env.NOTIFICATIONS_CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization") ?? "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (admin as any).from("push_keys").select("pass").maybeSingle();
    const ok = [secret, process.env.CRON_SECRET, data?.pass].some((s) => s && auth === `Bearer ${s}`);
    if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runAlerts(admin));
}

// Vercel Cron issues GET requests.
export async function GET(request: Request) {
  return POST(request);
}
