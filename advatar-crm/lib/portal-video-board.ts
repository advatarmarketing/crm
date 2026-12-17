import "server-only";
import { loadVideos, type ContentVideo, type VideoCycle } from "@/lib/videos";
import type { ReviewMode, ReviewNote } from "@/components/videos/ClientVideoReview";

/**
 * The client's video boxes (their Videos page and the Videos part of
 * their Content Plan), with everything needed to open each video.
 *
 * Loaded on the server through the signed-in person's own session, so
 * row-level security decides what comes back, and "Preview their CRM"
 * (which renders on the server as the client) shows exactly what the
 * client sees. A cut only comes with a video when it's shared with
 * the client; team feedback never comes at all.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const THUMBS = "video-thumbnails";

/** One video, as much of it as a client may see. */
export interface BoardVideo {
  id: string;
  title: string | null;
  pillar: string | null;
  videoType: string | null;
  description: string | null;
  hook: string | null;
  body: string | null;
  cta: string | null;
  publishOn: string | null;
  postedAt: string | null;
  cycleId: string | null;
  position: number | null;
  dayOrder: number;
  aspect: string | null;
  /** A cut exists (shared with them or not yet). */
  made: boolean;
}

/** The cut they can watch, when it's shared with them. */
export interface BoardCut {
  submissionId: string;
  version: number;
  kind: "video" | "thumbnail" | "graphic";
  url: string | null;
  streamUrl: string | null;
  decision: "approved" | "changes_requested" | null;
  /** Null when their package has no limit. */
  roundsLeft: number | null;
  notes: ReviewNote[];
}

export interface BoardThumb {
  url: string;
  name: string | null;
}

export interface ClientBoard {
  available: boolean;
  cyclesOn: boolean;
  cycles: VideoCycle[];
  videos: BoardVideo[];
  cuts: Record<string, BoardCut>;
  thumbs: Record<string, BoardThumb>;
  mode: ReviewMode;
}

function toBoard(v: ContentVideo, extra: { cycle_id?: string | null; position?: number | null; aspect?: string | null } | undefined): BoardVideo {
  return {
    id: v.id,
    title: v.title,
    pillar: v.pillar,
    videoType: v.video_type,
    description: v.description,
    hook: v.hook,
    body: v.body,
    cta: v.cta,
    publishOn: v.publish_on,
    postedAt: v.posted_at,
    cycleId: extra?.cycle_id ?? null,
    position: extra?.position ?? null,
    dayOrder: v.day_order,
    aspect: extra?.aspect ?? null,
    made: Boolean(v.submission_id),
  };
}

export async function loadClientBoard(supabase: Db, clientId: string, userId: string): Promise<ClientBoard> {
  const empty: ClientBoard = { available: true, cyclesOn: true, cycles: [], videos: [], cuts: {}, thumbs: {}, mode: "unset" };

  const [res, cyc, place, shape, pkgRes] = await Promise.all([
    loadVideos(supabase, { clientId }),
    supabase.from("content_cycles").select("id, client_id, number, starts_on, ends_on").eq("client_id", clientId).order("number"),
    // Each later migration's columns on their own, so a missing one
    // costs that detail and not the boxes.
    supabase.from("content_videos").select("id, cycle_id, position").eq("client_id", clientId),
    supabase.from("content_videos").select("id, aspect").eq("client_id", clientId),
    supabase.from("client_packages").select("revisions, revision_rounds").eq("client_id", clientId).maybeSingle(),
  ]);
  if (!res.available) return { ...empty, available: false };

  const extra = new Map<string, { cycle_id?: string | null; position?: number | null; aspect?: string | null }>();
  for (const p of (place.error ? [] : place.data ?? []) as { id: string; cycle_id: string | null; position: number | null }[]) extra.set(p.id, { ...p });
  for (const a of (shape.error ? [] : shape.data ?? []) as { id: string; aspect: string | null }[]) extra.set(a.id, { ...extra.get(a.id), aspect: a.aspect });

  const pkg = (pkgRes.error ? null : pkgRes.data) as { revisions: "none" | "approve" | "full"; revision_rounds: number | null } | null;
  const mode: ReviewMode = pkg?.revisions ?? "unset";

  const videos = res.videos.map((v) => toBoard(v, extra.get(v.id)));

  // The cuts shared with them: the upload, its versions and the
  // client's side of the conversation.
  const linked = new Map<string, string>();
  for (const v of res.videos) if (v.submission_id) linked.set(v.submission_id, v.id);
  const cuts: Record<string, BoardCut> = {};
  if (linked.size > 0) {
    const ids = Array.from(linked.keys());
    let subs = await supabase
      .from("submissions")
      .select("id, visibility, current_version, kind, client_decision, client_change_rounds")
      .in("id", ids)
      .eq("visibility", "team_and_client")
      .gte("current_version", 1);
    if (subs.error) {
      subs = await supabase.from("submissions").select("id, visibility, current_version").in("id", ids).eq("visibility", "team_and_client").gte("current_version", 1);
    }
    const shared = (subs.data ?? []) as { id: string; current_version: number; kind?: string | null; client_decision?: string | null; client_change_rounds?: number | null }[];
    if (shared.length > 0) {
      const sharedIds = shared.map((s) => s.id);
      const [versions, notes] = await Promise.all([
        supabase.from("submission_versions").select("submission_id, version, url, stream_url").in("submission_id", sharedIds),
        supabase
          .from("submission_feedback")
          .select("id, submission_id, body, audience, timecode_seconds, author_id, created_at")
          .in("submission_id", sharedIds)
          .eq("audience", "client")
          .order("created_at", { ascending: true }),
      ]);
      let versionRows = versions.data as { submission_id: string; version: number; url: string | null; stream_url?: string | null }[] | null;
      if (versions.error) {
        const plain = await supabase.from("submission_versions").select("submission_id, version, url").in("submission_id", sharedIds);
        versionRows = plain.data ?? [];
      }
      const noteRows = (notes.error ? [] : notes.data ?? []) as { id: string; submission_id: string; body: string; timecode_seconds: number | null; author_id: string | null; created_at: string }[];
      const rounds = mode === "full" && pkg?.revision_rounds ? pkg.revision_rounds : null;
      for (const s of shared) {
        const latest = (versionRows ?? []).find((r) => r.submission_id === s.id && r.version === s.current_version);
        const kind = s.kind === "thumbnail" || s.kind === "graphic" ? s.kind : "video";
        cuts[linked.get(s.id)!] = {
          submissionId: s.id,
          version: s.current_version,
          kind,
          url: latest?.url ?? null,
          streamUrl: latest?.stream_url ?? null,
          decision: s.client_decision === "approved" || s.client_decision === "changes_requested" ? s.client_decision : null,
          roundsLeft: rounds ? Math.max(0, rounds - (s.client_change_rounds ?? 0)) : null,
          notes: noteRows
            .filter((n) => n.submission_id === s.id)
            .map((n) => ({ id: n.id, body: n.body, timecode: n.timecode_seconds, authorName: null, mine: n.author_id === userId, createdAt: n.created_at })),
        };
      }
    }
  }

  // Thumbnails (0066), to download, for videos they can watch.
  const thumbs: Record<string, BoardThumb> = {};
  const withCut = Object.keys(cuts);
  if (withCut.length > 0) {
    const { data: rows, error } = await supabase.from("content_videos").select("id, thumbnail_path, thumbnail_name").in("id", withCut);
    const list = (error ? [] : rows ?? []) as { id: string; thumbnail_path: string | null; thumbnail_name: string | null }[];
    const paths = list.filter((r) => r.thumbnail_path);
    if (paths.length > 0) {
      const { data: signed } = await supabase.storage.from(THUMBS).createSignedUrls(paths.map((r) => r.thumbnail_path!), 3600);
      for (const r of paths) {
        const s = ((signed ?? []) as { path: string | null; signedUrl: string | null }[]).find((x) => x.path === r.thumbnail_path);
        if (s?.signedUrl) thumbs[r.id] = { url: s.signedUrl, name: r.thumbnail_name };
      }
    }
  }

  return {
    available: true,
    cyclesOn: !cyc.error,
    cycles: (cyc.error ? [] : cyc.data ?? []) as VideoCycle[],
    videos,
    cuts,
    thumbs,
    mode,
  };
}
