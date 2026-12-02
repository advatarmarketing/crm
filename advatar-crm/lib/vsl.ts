import { z } from "zod";
import { driveFileId } from "@/lib/video-links";

/**
 * The video sales letter page, app.advatar.co.uk/enquire (0062).
 *
 * Everything on it that words or pictures can change lives in one
 * jsonb row (site_pages, slug "enquire-vsl", the page's first address,
 * kept as the row's name), edited on the page itself
 * by the CEO or operations. What is here is the shape of that row, the
 * wording it starts with, and the one function that turns whatever
 * arrives (a saved row, an edit) into something safe to show.
 */

export const VSL_SLUG = "enquire-vsl";

export interface VslLogo {
  id: string;
  name: string;
  /** A public URL: our own storage (uploaded and evened out), or a pasted link. */
  url: string;
}

/**
 * One thing attached to a case study:
 *   "media" — a video or photo shown on the page (Cloudinary, Google
 *             Drive, a YouTube or Vimeo video), several making a gallery;
 *   "link"  — a button to somewhere else: their Instagram, TikTok or
 *             YouTube page or post, their website.
 */
export interface VslMediaItem {
  id: string;
  type: "media" | "link";
  url: string;
  /** For a link, the words on its button. Empty: the platform's name. */
  label: string;
  /**
   * For a Google Drive file, whose link doesn't say what it is: show it
   * as a video (the phone's own player) or a photo. Others: "auto".
   */
  show: "auto" | "video" | "photo";
}

export interface VslCase {
  id: string;
  kind: "case_study" | "testimonial";
  /** These three may carry bold, italic and underline (lib/rich-text.tsx). */
  title: string;
  body: string;
  /** Who said it, or whose business it is: "Sarah, owner of Mehfil". */
  person: string;
  media: VslMediaItem[];
}

export interface VslLinkSection {
  heading: string;
  body: string;
  button: string;
  url: string;
}

export interface VslContent {
  title: string;
  /** A shorter title for phones, where the full one can't fit two big lines. Empty: the same title. */
  mobile_title: string;
  subheading: string;
  video_url: string;
  /** The line beside the stars: "95% client satisfaction rate". */
  proof_headline: string;
  /** The small line under it: "50+ brands helped over the last 2 years". */
  proof_line: string;
  show_stars: boolean;
  form_heading: string;
  logos_heading: string;
  logos: VslLogo[];
  cases_heading: string;
  cases: VslCase[];
  case_cta_text: string;
  case_cta_button: string;
  next: VslLinkSection;
  about: VslLinkSection;
  work: VslLinkSection;
  final_heading: string;
  final_button: string;
}

export const DEFAULT_VSL: VslContent = {
  title: "We build brands people can’t scroll past",
  mobile_title: "",
  subheading: "Watch this short video to see how we turn content into customers, then tell us about your business below.",
  video_url: "",
  proof_headline: "95% client satisfaction rate",
  proof_line: "50+ brands helped over the last 2 years",
  show_stars: true,
  form_heading: "Tell us about your business",
  logos_heading: "Who we’ve helped extraordinarily build",
  logos: [],
  cases_heading: "Case studies and testimonials",
  cases: [],
  case_cta_text: "Do you want the same impact for your brand or business?",
  case_cta_button: "Get started",
  next: {
    heading: "What will happen next?",
    body: "Once you send the form, we’ll be in touch within 48 hours to book a discovery call. We’ll get to know your business, show you what we’d do, and you decide if it’s right for you.",
    button: "See what working with us looks like",
    url: "https://www.advatar.co.uk/look-inside",
  },
  about: {
    heading: "Who we are",
    body: "A creative team of strategists, videographers and editors who build brands through content that gets seen.",
    button: "About us",
    url: "https://www.advatar.co.uk/about",
  },
  work: {
    heading: "View more of our work",
    body: "Campaigns, content and results from the brands we work with.",
    button: "See our work",
    url: "https://www.advatar.co.uk/our-work",
  },
  final_heading: "Want to build something special with us?",
  final_button: "Fill in the form",
};

// -----------------------------------------------------------------
// Reading and checking
// -----------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max);
/** Empty, or a web link. Everything shown or linked to is https. */
const link = z
  .string()
  .trim()
  .max(1000)
  .refine((s) => s === "" || /^https:\/\//i.test(s), "Links must start with https://");

const section = z.object({ heading: text(160), body: text(3000), button: text(80), url: link });

const schema = z.object({
  title: text(500),
  mobile_title: text(500),
  subheading: text(1500),
  video_url: link,
  proof_headline: text(120),
  proof_line: text(200),
  show_stars: z.boolean(),
  form_heading: text(160),
  logos_heading: text(160),
  logos: z
    .array(
      z.object({
        id: text(60).min(1),
        name: text(120),
        // https, as everywhere; plain http only for a copy running on this computer.
        url: z
          .string()
          .trim()
          .max(1000)
          .refine((s) => /^https:\/\//i.test(s) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(s), "Each logo needs an image"),
      })
    )
    .max(80),
  cases_heading: text(160),
  cases: z
    .array(
      z.object({
        id: text(60).min(1),
        kind: z.enum(["case_study", "testimonial"]),
        title: text(400),
        body: text(8000),
        person: text(160),
        media: z
          .array(
            z.object({
              id: text(60).min(1),
              type: z.enum(["media", "link"]),
              url: link.refine((u) => u !== "", "Each photo, video or link needs its address"),
              label: text(120),
              show: z.enum(["auto", "video", "photo"]).default("auto"),
            })
          )
          .max(16),
      })
    )
    .max(40),
  case_cta_text: text(200),
  case_cta_button: text(60),
  next: section,
  about: section,
  work: section,
  final_heading: text(200),
  final_button: text(60),
});

/**
 * A saved row (which may be from an older shape, or missing pieces)
 * laid over the defaults. Anything that fails the rules falls back to
 * the default for that piece rather than taking the page down.
 */
/**
 * Whatever arrived, with anything missing filled in from the defaults:
 * a row saved before a field existed, or an edit sent by a page that
 * was opened before an update (it doesn't know the new fields). Older
 * shapes are brought up to date on the way.
 */
function withDefaults(raw: unknown): Record<string, unknown> {
  const base: VslContent = JSON.parse(JSON.stringify(DEFAULT_VSL));
  if (!raw || typeof raw !== "object") return base as unknown as Record<string, unknown>;
  const given = raw as Record<string, unknown>;
  const merged = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(given)) if (v !== undefined && v !== null) merged[k] = v;
  // Before several media: one optional link per case study.
  if (Array.isArray(merged.cases)) {
    merged.cases = (merged.cases as Record<string, unknown>[]).map((c) => {
      if (!c || typeof c !== "object") return c;
      const { media_url, ...rest } = c as Record<string, unknown> & { media_url?: unknown };
      if (Array.isArray(rest.media)) return rest;
      const url = typeof media_url === "string" ? media_url.trim() : "";
      return { ...rest, media: url ? [{ id: `m_${String(rest.id ?? "x")}`, type: "media", url, label: "" }] : [] };
    });
  }
  for (const key of ["next", "about", "work"] as const) {
    merged[key] = { ...base[key], ...((given[key] as object | null | undefined) ?? {}) };
  }
  return merged;
}

/**
 * A saved row (which may be from an older shape, or missing pieces)
 * laid over the defaults. Anything that fails the rules falls back to
 * the default for that piece rather than taking the page down.
 */
export function readVsl(raw: unknown): VslContent {
  const base: VslContent = JSON.parse(JSON.stringify(DEFAULT_VSL));
  const merged = withDefaults(raw);
  const parsed = schema.safeParse(merged);
  if (parsed.success) return parsed.data;
  // Keep what is valid, piece by piece.
  const out = { ...base } as Record<string, unknown>;
  const shape = schema.shape as Record<string, z.ZodTypeAny>;
  for (const key of Object.keys(shape)) {
    const one = shape[key].safeParse(merged[key]);
    if (one.success) out[key] = one.data;
  }
  return out as unknown as VslContent;
}

/** What each part is called on the page, for a problem worth reporting. */
const PART: Record<string, string> = {
  title: "the title",
  mobile_title: "the phone title",
  subheading: "the subheading",
  video_url: "the video link",
  proof_headline: "the proof line",
  proof_line: "the small proof line",
  form_heading: "the heading above the form",
  logos_heading: "the logos heading",
  logos: "a logo",
  cases_heading: "the case studies heading",
  cases: "a case study",
  case_cta_text: "the text beside the case study button",
  case_cta_button: "the case study button",
  next: "“What will happen next?”",
  about: "“Who we are”",
  work: "“View more of our work”",
  final_heading: "the last heading",
  final_button: "the last button",
};

/** An edit, checked: the content to save, or the first problem in plain words. */
export function checkVsl(raw: unknown): { ok: true; value: VslContent } | { ok: false; error: string } {
  const parsed = schema.safeParse(withDefaults(raw));
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  const top = String(issue.path[0] ?? "");
  const n = typeof issue.path[1] === "number" ? ` ${Number(issue.path[1]) + 1}` : "";
  const where = PART[top] ? `${PART[top]}${n}` : issue.path.join(" → ");
  const what = /too_big/.test(issue.code) ? "is too long" : issue.message;
  return { ok: false, error: where ? `Couldn’t save: ${where} ${what.startsWith("is ") ? what : `— ${what}`}.` : `Couldn’t save: ${what}.` };
}

/**
 * Said under a video or media box while editing when the link pasted
 * won't play on the page. Google Drive is the usual one: a folder link,
 * or the address of Drive itself, instead of the file's own share link.
 */
export function mediaLinkProblem(url: string, as: "media" | "link" = "media"): string | null {
  const u = url.trim();
  if (!u) return null;
  if (as === "media") {
    const p = linkPlatform(u);
    if (p.id !== "website" && p.id !== "youtube") return `A ${p.name} post can’t play on this page. Add it with “+ Add a link” instead.`;
  }
  if (!/^https:\/\//i.test(u)) return "Links must start with https://";
  let host = "";
  try {
    host = new URL(u).hostname;
  } catch {
    return "That doesn’t look like a link.";
  }
  if (/(^|\.)(drive|docs)\.google\.com$/.test(host) && !driveFileId(u)) {
    return /\/folders\//.test(u)
      ? "That’s a Google Drive folder. Open the video itself in Drive, then Share → Copy link, and paste that."
      : "That Google Drive link isn’t a file’s share link. Open the video in Drive, then Share → Copy link, and paste that.";
  }
  return null;
}

/** What a case study's link shows: a picture, a video, or nothing. */
export function mediaKind(url: string): "image" | "video" | null {
  const u = url.trim();
  if (!u) return null;
  // A Drive file plays in Drive's own preview, which shows a picture
  // just as well as a video, so it is treated as one either way.
  if (driveFileId(u)) return "video";
  if (/\/image\/upload\//.test(u) || /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(u)) return "image";
  return "video";
}

export type PlatformId = "instagram" | "tiktok" | "youtube" | "facebook" | "linkedin" | "x" | "website";

/** Which site a link goes to, for its icon and the words on its button. */
export function linkPlatform(url: string): { id: PlatformId; name: string } {
  let host = "";
  try {
    host = new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return { id: "website", name: "Website" };
  }
  const is = (d: string) => host === d || host.endsWith(`.${d}`);
  if (is("instagram.com")) return { id: "instagram", name: "Instagram" };
  if (is("tiktok.com")) return { id: "tiktok", name: "TikTok" };
  if (is("youtube.com") || host === "youtu.be") return { id: "youtube", name: "YouTube" };
  if (is("facebook.com") || host === "fb.com" || host === "fb.watch") return { id: "facebook", name: "Facebook" };
  if (is("linkedin.com")) return { id: "linkedin", name: "LinkedIn" };
  if (is("x.com") || is("twitter.com")) return { id: "x", name: "X" };
  return { id: "website", name: host || "Website" };
}

export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
