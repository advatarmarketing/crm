/** The "what we need" page (0093): what we ask a new client for, and what's still missing. Safe for the browser. */

export type NeedKey = "brand" | "logins" | "people" | "likes" | "never" | "dates" | "offers" | "footage" | "ads";

export interface NeedAnswers {
  brand?: { colours?: string[]; fonts?: string[]; logo?: boolean; none?: boolean };
  logins?: { list?: { platform: string; name: string; how: "login" | "access" }[]; none?: boolean };
  people?: { list?: { name: string; child?: boolean }[]; phone?: string; none?: boolean };
  likes?: { list?: { url: string; why: string }[]; none?: boolean };
  never?: { text?: string; none?: boolean };
  dates?: { list?: { day: string; what: string }[]; none?: boolean };
  offers?: { offers?: string; questions?: string; none?: boolean };
  footage?: { links?: string[]; files?: number; none?: boolean };
  ads?: { given?: boolean; name?: string; none?: boolean };
}

export interface Need {
  key: NeedKey;
  title: string;
  why: string;
  /** How it reads in "We're just missing ...". */
  missing: string;
  /** The way to say "I haven't got one". Without it, we do need an answer. */
  none?: string;
  /** Only asked when their package has one of these. */
  services?: string[];
}

export const NEEDS: Need[] = [
  { key: "brand", title: "Your logo, colours and fonts", why: "So every video looks like you.", missing: "your logo and colours", none: "I don't have these yet" },
  { key: "logins", title: "Your social media logins", why: "So we can post for you.", missing: "your social media logins", none: "I'd rather sort this on a call", services: ["posting", "ads"] },
  { key: "people", title: "Who's on camera", why: "And the best number for the day.", missing: "who will be on camera and the best phone number", services: ["filming"] },
  { key: "likes", title: "Three accounts you like", why: "It shows us your taste faster than anything else.", missing: "a few accounts you like", none: "I can't think of any" },
  { key: "never", title: "Anything we must never show, say or use", why: "Music, faces, words, places, prices. We'll check every video against this.", missing: "anything we must never show or say", none: "Nothing I can think of" },
  { key: "dates", title: "Important dates in the next 3 months", why: "Events, launches, holidays, anything we should film or plan around.", missing: "your important dates", none: "Nothing coming up" },
  { key: "offers", title: "Your best offers, and what people always ask", why: "These make the best videos.", missing: "your best offers and the questions people always ask" },
  { key: "footage", title: "Photos and videos you already have", why: "We might be able to use them.", missing: "any photos and videos you already have", none: "I don't have any" },
  { key: "ads", title: "Access to your ad account", why: "The account and the card stay yours. We only need to be let in.", missing: "access to your ad account", none: "I don't have one, help me set it up", services: ["ads"] },
];

/** Only what their package needs. Nothing chosen yet means we ask for everything except ads. */
export const needsFor = (services: string[]): Need[] => NEEDS.filter((n) => !n.services || (services.length ? n.services.some((s) => services.includes(s)) : !n.services.every((s) => s === "ads")));

const said = (v?: string) => Boolean(v?.trim());

export function hasNeed(key: NeedKey, a: NeedAnswers): boolean {
  const v = a[key];
  if (!v) return false;
  if (v.none) return true;
  switch (key) {
    case "brand":
      return Boolean(a.brand?.logo || a.brand?.colours?.length);
    case "logins":
      return Boolean(a.logins?.list?.length);
    case "people":
      return Boolean(a.people?.list?.some((p) => said(p.name))) && said(a.people?.phone);
    case "likes":
      return Boolean(a.likes?.list?.some((l) => said(l.url)));
    case "never":
      return said(a.never?.text);
    case "dates":
      return Boolean(a.dates?.list?.some((d) => said(d.what)));
    case "offers":
      return said(a.offers?.offers) || said(a.offers?.questions);
    case "footage":
      return Boolean(a.footage?.links?.length || a.footage?.files);
    case "ads":
      return Boolean(a.ads?.given);
  }
}

export const missingNeeds = (services: string[], a: NeedAnswers): Need[] => needsFor(services).filter((n) => !hasNeed(n.key, a));

/** "a, b and c" */
export const joinAnd = (list: string[]): string => (list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

const day = (key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(key) ? new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }) : key);

/** What they told us, one line each, for the team. */
export function toldUs(a: NeedAnswers): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const add = (label: string, text?: string | null) => {
    if (text?.trim()) out.push({ label, text: text.trim() });
  };
  add("Colours and fonts", [...(a.brand?.colours ?? []), ...(a.brand?.fonts ?? [])].join(", "));
  add("Logins", (a.logins?.list ?? []).map((l) => `${l.platform}${l.name ? ` (${l.name})` : ""}: ${l.how === "login" ? "saved in Passwords" : "they're adding us"}`).join("\n"));
  add("On camera", (a.people?.list ?? []).filter((p) => said(p.name)).map((p) => p.name + (p.child ? " (under 18)" : "")).join(", "));
  add("Best number", a.people?.phone);
  add("Accounts they like", (a.likes?.list ?? []).filter((l) => said(l.url)).map((l) => l.url + (said(l.why) ? `: ${l.why}` : "")).join("\n"));
  add("Never show, say or use", a.never?.text);
  add("Important dates", (a.dates?.list ?? []).filter((d) => said(d.what)).map((d) => (d.day ? `${day(d.day)}: ` : "") + d.what).join("\n"));
  add("Best offers", a.offers?.offers);
  add("What people always ask", a.offers?.questions);
  add("Photos and videos", (a.footage?.links ?? []).join("\n"));
  add("Ad account", a.ads?.given ? `They've added us${a.ads.name ? `: ${a.ads.name}` : ""}` : null);
  const none = NEEDS.filter((n) => a[n.key]?.none).map((n) => `${n.title}: "${n.none}"`);
  add("Said no to", none.join("\n"));
  return out;
}
