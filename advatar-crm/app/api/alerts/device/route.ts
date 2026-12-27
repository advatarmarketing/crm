import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clearElsewhere, goodSub, type Sub } from "@/lib/alerts/push";

export const dynamic = "force-dynamic";

/**
 * Asked quietly each time the app opens: is this phone still on, and still theirs? And told
 * when something's been opened here, so it goes from their other devices. A plain route, not a
 * server action, so it never makes the page load again.
 */
export async function POST(request: Request) {
  // Only from our own pages.
  if (!/^application\/json/.test(request.headers.get("content-type") ?? "")) return NextResponse.json({ on: false }, { status: 400 });
  const {
    data: { user },
  } = await createClient().auth.getUser();
  if (!user) return NextResponse.json({ on: false }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { sub?: Sub; opened?: boolean } | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  if (body?.opened) {
    await clearElsewhere(admin, user.id, cookies().get("alert_device")?.value ?? null).catch(() => {});
    return NextResponse.json({ on: true });
  }
  if (!goodSub(body?.sub)) return NextResponse.json({ on: false });
  const sub = body.sub;
  const { data } = await admin.from("push_devices").select("id, user_id").eq("endpoint", sub.endpoint).maybeSingle();
  if (!data) return NextResponse.json({ on: false });
  if (data.user_id !== user.id) {
    // Someone else has signed in here. The last person's alerts stop on this device.
    await admin.from("push_devices").delete().eq("id", data.id);
    return NextResponse.json({ on: false });
  }
  await admin.from("push_devices").update({ seen_at: new Date().toISOString(), p256dh: sub.p256dh, auth: sub.auth }).eq("id", data.id);
  cookies().set("alert_device", data.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 400 * 86400 });
  return NextResponse.json({ on: true });
}
