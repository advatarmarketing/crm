"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { emailIsConfigured, sendEmail } from "@/lib/email";
import { requestOrigin } from "@/lib/proposals/origin";

/**
 * The "Email the client" button on a video: one email, sent when
 * someone on the team presses it, saying the video is ready to watch
 * ("ready") or has gone out on social media ("posted").
 *
 * Nothing is sent on its own. The draft is filled in from the client's
 * page, shown to the person pressing the button, and sent only once
 * they press Send, so they can change the wording or the address
 * first. Each one sent goes on the client's activity timeline, which
 * is also where "last emailed" is read back from.
 */

export type VideoEmailKind = "ready" | "posted";

export interface VideoEmailDraft {
  error: string | null;
  /** Addresses we know for the client: their contact email, then their logins. */
  to: string[];
  subject: string;
  message: string;
  /** The button in the email, and where it goes. */
  link: string | null;
  linkLabel: string;
  /** Whether the CRM can send email itself. If not, the page offers the person's own email app. */
  canSend: boolean;
  /** The last time this email went out for this video. */
  lastSent: { at: string; to: string } | null;
}

export interface VideoEmailResult {
  error: string | null;
  sentTo?: string;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const KIND_LOG = "video_emailed";

const PLATFORM: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  x: "X",
  other: "online",
};

async function whoIsSending() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, error: "Not signed in." };
  const { data: me } = await supabase.from("profiles").select("role, full_name, notify_email").eq("id", user.id).maybeSingle();
  const profile = me as { role?: string; full_name?: string | null; notify_email?: string | null } | null;
  if (!profile?.role || !["ceo", "operations_manager", "staff"].includes(profile.role)) {
    return { supabase, user: null, error: "Only the team can email a client." };
  }
  return {
    supabase,
    user,
    error: null,
    name: profile.full_name?.trim() || null,
    replyTo: profile.notify_email?.trim() || user.email || null,
  };
}

interface Facts {
  clientId: string;
  clientName: string;
  contactName: string | null;
  title: string;
  to: string[];
  hasLogin: boolean;
  videoUrl: string | null;
  posts: { platform: string; url: string }[];
}

/**
 * What the email needs, read as the person pressing the button, so the
 * database decides whether they may see this video at all. Only the
 * client's login addresses need the admin client, as they live on
 * auth.users, and only once the video is known to be theirs to see.
 */
async function facts(supabase: ReturnType<typeof createClient>, videoId: string): Promise<Facts | string> {
  const { data: video } = await supabase
    .from("content_videos")
    .select("id, client_id, title, submission_id")
    .eq("id", videoId)
    .maybeSingle();
  const v = video as { id: string; client_id: string; title: string | null; submission_id: string | null } | null;
  if (!v) return "That video isn’t there any more, or you can’t see it.";

  const [{ data: client }, { data: posts }, sub] = await Promise.all([
    supabase.from("clients").select("name, contact_name, contact_email").eq("id", v.client_id).maybeSingle(),
    supabase.from("video_posts").select("platform, url").eq("video_id", v.id).order("created_at"),
    v.submission_id
      ? supabase.from("submissions").select("title, current_version").eq("id", v.submission_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const c = client as { name: string; contact_name: string | null; contact_email: string | null } | null;
  if (!c) return "You can’t see this client.";
  const s = sub.data as { title: string | null; current_version: number } | null;

  let videoUrl: string | null = null;
  if (v.submission_id && s && s.current_version >= 1) {
    const { data: ver } = await supabase
      .from("submission_versions")
      .select("url")
      .eq("submission_id", v.submission_id)
      .eq("version", s.current_version)
      .maybeSingle();
    videoUrl = (ver as { url: string | null } | null)?.url ?? null;
  }

  const to: string[] = [];
  const add = (e: string | null | undefined) => {
    const clean = e?.trim().toLowerCase();
    if (clean && EMAIL.test(clean) && !to.includes(clean)) to.push(clean);
  };
  add(c.contact_email);

  let hasLogin = false;
  try {
    const admin = createAdminClient();
    const { data: logins } = await admin.from("profiles").select("id, notify_email").eq("role", "client").eq("client_id", v.client_id);
    const rows = (logins ?? []) as { id: string; notify_email: string | null }[];
    hasLogin = rows.length > 0;
    for (const r of rows) {
      if (r.notify_email?.trim()) add(r.notify_email);
      else {
        const { data } = await admin.auth.admin.getUserById(r.id);
        add(data.user?.email);
      }
    }
  } catch {
    // No service key here: the contact email on the client is enough.
  }

  return {
    clientId: v.client_id,
    clientName: c.name,
    contactName: c.contact_name?.trim() || null,
    title: (v.title?.trim() || s?.title?.trim() || "your new video").slice(0, 200),
    to,
    hasLogin,
    videoUrl,
    posts: ((posts ?? []) as { platform: string; url: string }[]).filter((p) => /^https?:\/\//i.test(p.url)),
  };
}

function draftFor(kind: VideoEmailKind, f: Facts, sender: string | null) {
  const first = f.contactName?.split(/\s+/)[0] ?? null;
  const hi = first ? `Hi ${first},` : "Hi,";
  const sign = `Thanks,\n${sender ? `${sender}\n` : ""}Advatar`;
  const portal = f.hasLogin ? `${requestOrigin()}/app/portal/videos` : null;
  const quoted = f.title === "your new video" ? f.title : `“${f.title}”`;

  if (kind === "ready") {
    const link = portal ?? f.videoUrl;
    return {
      subject: f.title === "your new video" ? "Your new video is ready to watch" : `Your new video is ready to watch: ${f.title}`,
      message: [
        hi,
        "",
        `Good news: ${quoted} is ready for you to watch.`,
        portal
          ? "You can watch it on the Videos page of your Advatar portal, and approve it or let us know if you'd like any changes."
          : "Have a watch and let us know what you think, or if you'd like any changes.",
        "",
        sign,
      ].join("\n"),
      link,
      linkLabel: "Watch your video",
    };
  }

  const where = [...new Set(f.posts.map((p) => PLATFORM[p.platform] ?? "online"))];
  const on = where.length === 0 ? "" : where.length === 1 ? ` on ${where[0]}` : ` on ${where.slice(0, -1).join(", ")} and ${where[where.length - 1]}`;
  const links = f.posts.map((p) => `${PLATFORM[p.platform] ?? "Link"}: ${p.url}`);
  return {
    subject: f.title === "your new video" ? "Your new video is live" : `Your video is live: ${f.title}`,
    message: [
      hi,
      "",
      `${f.title === "your new video" ? "Your new video" : quoted} has just been posted${on}.`,
      ...(links.length > 1 ? ["", "You can see it here:", ...links] : []),
      "",
      "Give it a like and a share to help it get going.",
      "",
      sign,
    ].join("\n"),
    link: f.posts[0]?.url ?? portal,
    linkLabel: f.posts.length > 0 ? "See it live" : "Open your portal",
  };
}

async function lastSent(supabase: ReturnType<typeof createClient>, clientId: string, videoId: string, kind: VideoEmailKind) {
  const { data } = await supabase
    .from("client_activity")
    .select("created_at, meta")
    .eq("client_id", clientId)
    .eq("kind", KIND_LOG)
    .contains("meta", { video_id: videoId, email: kind })
    .order("created_at", { ascending: false })
    .limit(1);
  const row = ((data ?? []) as { created_at: string; meta: { to?: string } | null }[])[0];
  return row ? { at: row.created_at, to: row.meta?.to ?? "" } : null;
}

export async function videoEmailDraftAction(videoId: string, kind: VideoEmailKind): Promise<VideoEmailDraft> {
  const empty: VideoEmailDraft = { error: null, to: [], subject: "", message: "", link: null, linkLabel: "", canSend: false, lastSent: null };
  const who = await whoIsSending();
  if (!who.user) return { ...empty, error: who.error };
  const f = await facts(who.supabase, videoId);
  if (typeof f === "string") return { ...empty, error: f };
  const d = draftFor(kind, f, who.name ?? null);
  return {
    error: null,
    to: f.to,
    ...d,
    canSend: emailIsConfigured(),
    lastSent: await lastSent(who.supabase, f.clientId, videoId, kind),
  };
}

export async function sendVideoEmailAction(
  videoId: string,
  kind: VideoEmailKind,
  input: { to: string; subject: string; message: string }
): Promise<VideoEmailResult> {
  const who = await whoIsSending();
  if (!who.user) return { error: who.error };
  if (!emailIsConfigured()) return { error: "Email isn’t set up in the CRM yet. Use “Open in my email” instead." };

  const to = [
    ...new Set(
      input.to
        .split(/[,;\s]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  if (to.length === 0) return { error: "Add the client’s email address." };
  if (to.length > 5) return { error: "That’s more than 5 addresses. Send it to 5 or fewer." };
  const bad = to.find((e) => !EMAIL.test(e) || e.length > 200);
  if (bad) return { error: `“${bad}” doesn’t look like an email address.` };
  const subject = input.subject.trim().slice(0, 200);
  const message = input.message.trim().slice(0, 5000);
  if (!subject) return { error: "Add a subject." };
  if (!message) return { error: "Add a message." };

  const f = await facts(who.supabase, videoId);
  if (typeof f === "string") return { error: f };
  const d = draftFor(kind, f, who.name ?? null);

  const r = await sendEmail({
    to,
    subject,
    text: message,
    actionUrl: d.link ?? undefined,
    actionLabel: d.linkLabel,
    footer: `Sent by ${who.name ? `${who.name} at ` : ""}Advatar. Reply to this email to get in touch.`,
    replyTo: who.replyTo ?? undefined,
  });
  if (!r.sent) {
    return { error: r.reason === "failed" ? `The email didn’t send: ${r.detail}` : "Email isn’t set up in the CRM yet." };
  }

  await logActivity(who.supabase, {
    clientId: f.clientId,
    kind: KIND_LOG,
    summary: kind === "ready" ? `Emailed the client that “${f.title}” is ready to watch` : `Emailed the client that “${f.title}” is posted`,
    meta: { video_id: videoId, email: kind, to: to.join(", ") },
    actorId: who.user.id,
  });

  return { error: null, sentTo: to.join(", ") };
}
