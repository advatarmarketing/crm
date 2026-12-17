import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Where an upload notification's "Watch it" goes (0065): straight to
 * that video's own page, whoever you are.
 *
 *   CEO, operations, staff  the client's Videos tab, with the video open
 *   videographer            their client page, with the video open
 *   client                  their Videos page, with the video open
 *
 * The lookup is made as the signed-in person, so nobody is sent to a
 * video they couldn't open anyway. A link that isn't on the schedule
 * (an upload outside it) falls back to the Uploads page for that client.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const to = (path: string) => NextResponse.redirect(new URL(path, url));
  const submission = url.searchParams.get("s") ?? "";
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return to(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  if (!/^[0-9a-f-]{36}$/i.test(submission)) return to("/app/uploads");

  const [{ data: me }, { data: video }, { data: sub }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("content_videos").select("id, client_id").eq("submission_id", submission).limit(1).maybeSingle(),
    supabase.from("submissions").select("client_id").eq("id", submission).maybeSingle(),
  ]);
  const role = (me as { role?: string } | null)?.role ?? null;
  const v = video as { id: string; client_id: string } | null;
  const clientId = v?.client_id ?? (sub as { client_id: string | null } | null)?.client_id ?? null;

  if (role === "client") return to(v ? `/app/portal/videos?video=${v.id}` : "/app/portal/videos");
  if (!v) return to(clientId ? `/app/uploads?client=${clientId}` : "/app/uploads");
  if (role === "videographer") return to(`/app/my-clients/${v.client_id}?video=${v.id}`);
  return to(`/app/clients/${v.client_id}?tab=videos&video=${v.id}`);
}
