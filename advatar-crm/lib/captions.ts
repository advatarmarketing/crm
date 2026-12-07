/**
 * Captions for videos: the preset options the team picks from before
 * asking the AI for three captions. Shared by the caption box on a
 * video and the server code that writes them (lib/captions-server.ts).
 */

export const CAPTION_MAX = 2200;

export const CAPTION_PLATFORMS = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "facebook", label: "Facebook" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "youtube", label: "YouTube Shorts" },
] as const;

export const CAPTION_LENGTHS = [
  { id: "short", label: "Short", hint: "1–2 lines", rule: "Short: one or two lines, under 150 characters before any hashtags." },
  { id: "medium", label: "Medium", hint: "3–5 lines", rule: "Medium: three to five short lines, roughly 150–400 characters before any hashtags." },
  { id: "long", label: "Long", hint: "a short story", rule: "Long: a short story-style caption, roughly 400–900 characters before any hashtags, broken into short paragraphs." },
] as const;

export const CAPTION_HASHTAGS = [
  { id: "none", label: "None", rule: "No hashtags at all." },
  { id: "few", label: "A few", hint: "3–5", rule: "Three to five relevant hashtags on their own line at the end." },
  { id: "lots", label: "Lots", hint: "10–15", rule: "Ten to fifteen hashtags on their own line at the end: a mix of broad, niche and local ones." },
] as const;

export const CAPTION_EMOJIS = [
  { id: "none", label: "None", rule: "No emojis." },
  { id: "few", label: "A few", rule: "One to three emojis where they add something, never in place of words." },
  { id: "lots", label: "Plenty", rule: "Emojis used freely to add energy, still easy to read." },
] as const;

export const CAPTION_CTAS = [
  { id: "none", label: "No call to action", rule: "No call to action." },
  { id: "follow", label: "Follow for more", rule: "End by asking them to follow for more." },
  { id: "comment", label: "Comment", rule: "End with a question or prompt that invites a comment." },
  { id: "share", label: "Share / save", rule: "End by asking them to share it or save it for later." },
  { id: "link", label: "Link in bio", rule: "End by pointing them to the link in bio." },
  { id: "contact", label: "Get in touch / book", rule: "End by inviting them to get in touch, book or visit." },
  { id: "donate", label: "Donate / support", rule: "End by inviting them to donate or support the cause." },
] as const;

type Ids<T extends readonly { id: string }[]> = T[number]["id"];

export interface CaptionOptions {
  platform: Ids<typeof CAPTION_PLATFORMS>;
  length: Ids<typeof CAPTION_LENGTHS>;
  hashtags: Ids<typeof CAPTION_HASHTAGS>;
  emojis: Ids<typeof CAPTION_EMOJIS>;
  cta: Ids<typeof CAPTION_CTAS>;
  /** Start with a scroll-stopping first line. */
  hooky: boolean;
}

export const DEFAULT_CAPTION_OPTIONS: CaptionOptions = {
  platform: "instagram",
  length: "medium",
  hashtags: "few",
  emojis: "few",
  cta: "none",
  hooky: true,
};

/** Anything unknown falls back to the default, so old saved choices never break the form. */
export function cleanCaptionOptions(o: Partial<Record<keyof CaptionOptions, unknown>> | null | undefined): CaptionOptions {
  const pick = <T extends readonly { id: string }[]>(list: T, v: unknown, d: Ids<T>): Ids<T> =>
    (list.some((x) => x.id === v) ? v : d) as Ids<T>;
  const d = DEFAULT_CAPTION_OPTIONS;
  return {
    platform: pick(CAPTION_PLATFORMS, o?.platform, d.platform),
    length: pick(CAPTION_LENGTHS, o?.length, d.length),
    hashtags: pick(CAPTION_HASHTAGS, o?.hashtags, d.hashtags),
    emojis: pick(CAPTION_EMOJIS, o?.emojis, d.emojis),
    cta: pick(CAPTION_CTAS, o?.cta, d.cta),
    hooky: typeof o?.hooky === "boolean" ? o.hooky : d.hooky,
  };
}

export interface CaptionOption {
  /** A few words on the angle it takes, e.g. "Behind the scenes". */
  angle: string;
  caption: string;
}
