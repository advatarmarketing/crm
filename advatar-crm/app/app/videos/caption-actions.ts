"use server";

import { plain } from "@/lib/plain-error";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CAPTION_MAX, cleanCaptionOptions, type CaptionOption, type CaptionOptions } from "@/lib/captions";
import { writeCaptions } from "@/lib/captions-server";

/**
 * The caption box on a video (0068). Reading and saving go through the
 * signed-in person's own session, so content_videos' rules decide who
 * may see and change a caption. Writing suggestions costs money, so it
 * is for the people who can change the caption: the CEO, operations and
 * staff on the client.
 */

const TEAM_WRITERS = ["ceo", "operations_manager", "staff"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function me(): Promise<{ supabase: any; userId: string | null; role: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, userId: null, role: null };
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return { supabase, userId: user.id, role: (data as { role?: string } | null)?.role ?? null };
}

const NOT_RUN = "Captions need database update 0068. Ask for it to be run in Supabase.";
const missing = (msg?: string) => /caption/.test(msg ?? "") && /column|does not exist|schema cache/i.test(msg ?? "");

export async function loadCaptionAction(videoId: string): Promise<{ caption: string; updatedAt: string | null; error: string | null; available: boolean }> {
  const { supabase, userId } = await me();
  if (!userId) return { caption: "", updatedAt: null, error: "Not signed in.", available: true };
  const { data, error } = await supabase.from("content_videos").select("caption, caption_updated_at").eq("id", videoId).maybeSingle();
  if (error) return { caption: "", updatedAt: null, error: missing(error.message) ? null : "Couldn’t load the caption.", available: !missing(error.message) };
  const row = data as { caption: string | null; caption_updated_at: string | null } | null;
  return { caption: row?.caption ?? "", updatedAt: row?.caption_updated_at ?? null, error: null, available: true };
}

export async function saveCaptionAction(videoId: string, caption: string): Promise<{ error: string | null; updatedAt?: string }> {
  const { supabase, userId, role } = await me();
  if (!userId) return { error: "Not signed in." };
  if (!role || !TEAM_WRITERS.includes(role)) return { error: "Only the team can change a caption." };
  const text = caption.replace(/\r\n/g, "\n").trim();
  if (text.length > CAPTION_MAX) return { error: `Captions can be up to ${CAPTION_MAX.toLocaleString()} characters. This one is ${text.length.toLocaleString()}.` };
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("content_videos")
    .update({ caption: text || null, caption_updated_at: now, updated_by: userId } as never)
    .eq("id", videoId)
    .select("client_id");
  if (error) return { error: missing(error.message) ? NOT_RUN : "It didn’t save. Try again." };
  const rows = (data ?? []) as { client_id: string }[];
  if (!rows.length) return { error: "You can’t change this video’s caption." };
  revalidatePath(`/app/clients/${rows[0].client_id}`);
  return { error: null, updatedAt: now };
}

export async function writeCaptionsAction(
  videoId: string,
  brief: string,
  rawOptions: Partial<CaptionOptions>
): Promise<{ error: string | null; options?: CaptionOption[] }> {
  const { supabase, userId, role } = await me();
  if (!userId) return { error: "Not signed in." };
  if (!role || !TEAM_WRITERS.includes(role)) return { error: "Only the team can write captions." };
  const text = (brief ?? "").trim().slice(0, 2000);
  const options = cleanCaptionOptions(rawOptions);

  // Through the person's own session: no row means they can't see it.
  const { data: v } = await supabase
    .from("content_videos")
    .select("id, client_id, title, pillar, description, hook, body, cta, clients(name)")
    .eq("id", videoId)
    .maybeSingle();
  const video = v as {
    client_id: string;
    title: string | null;
    pillar: string | null;
    description: string | null;
    hook: string | null;
    body: string | null;
    cta: string | null;
    clients: { name: string } | null;
  } | null;
  if (!video) return { error: "That video couldn’t be found." };

  const scripted = [video.description, video.hook, video.body, video.cta].some((x) => x?.trim());
  if (!text && !scripted) return { error: "Tell it what the caption should say (this video has no script yet)." };

  const [{ data: kit }, { data: recentRows }] = await Promise.all([
    supabase.from("client_brand_kits").select("tone_of_voice, dos, donts").eq("client_id", video.client_id).maybeSingle(),
    supabase
      .from("content_videos")
      .select("caption")
      .eq("client_id", video.client_id)
      .neq("id", videoId)
      .not("caption", "is", null)
      .order("caption_updated_at", { ascending: false, nullsFirst: false })
      .limit(4),
  ]);
  const brand = kit as { tone_of_voice: string | null; dos: string | null; donts: string | null } | null;

  const res = await writeCaptions({
    clientId: video.client_id,
    brief: text,
    options,
    video: {
      clientName: video.clients?.name ?? "the client",
      title: video.title,
      pillar: video.pillar,
      script: [
        { label: "What it is", text: video.description },
        { label: "Hook", text: video.hook },
        { label: "Body", text: video.body },
        { label: "Call to action in the video", text: video.cta },
      ],
      brand: brand ? { tone: brand.tone_of_voice, dos: brand.dos, donts: brand.donts } : null,
      recent: ((recentRows ?? []) as { caption: string | null }[]).map((r) => (r.caption ?? "").slice(0, 600)).filter(Boolean),
    },
  });
  if (!res.ok) return { error: res.error };
  return { error: null, options: res.options };
}
