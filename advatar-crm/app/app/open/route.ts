import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { VIEW_AS_HEADER } from "@/lib/view-as";
import { lookOf } from "@/lib/alerts/kinds";
import { clearElsewhere } from "@/lib/alerts/push";
import type { ProfileRole } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

/**
 * Where tapping a phone alert goes: marks it as opened, takes it off their other devices
 * and lands on the right page. When several became one card, it opens the list of them.
 */
export async function GET(request: Request) {
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const id = new URL(request.url).searchParams.get("n") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return go("/app");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return go("/login");
  const [{ data: me }, { data: n }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("notifications").select("id, kind, href").eq("id", id).eq("user_id", user.id).maybeSingle(),
  ]);
  if (!me || !n) return go("/app");
  const look = lookOf(n.kind, me.role as ProfileRole);
  let to: string = n.href ?? "/app";
  let ids = [n.id];
  if (look.many) {
    const { data: same } = await supabase.from("notifications").select("id, href").eq("user_id", user.id).eq("kind", n.kind).eq("read", false).not("pushed_at", "is", null).gte("created_at", new Date(Date.now() - 86400000).toISOString()).limit(200);
    const rows = (same ?? []) as { id: string; href: string | null }[];
    if (rows.length > 1) {
      ids = rows.map((r) => r.id);
      if (look.list && new Set(rows.map((r) => r.href)).size > 1) to = look.list;
    }
  }
  if (!headers().get(VIEW_AS_HEADER)) {
    await supabase.from("notifications").update({ read: true }).in("id", ids);
    await clearElsewhere(createAdminClient(), user.id, cookies().get("alert_device")?.value ?? null).catch(() => {});
  }
  return go(to.startsWith("/app") ? to : "/app");
}
