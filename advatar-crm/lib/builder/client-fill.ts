import "server-only";
import { fieldsFor, isFilled, type Brief, type BuildKind } from "@/lib/builder/brief";
import type { ProposalContent, Choice } from "@/lib/proposals/content";

/**
 * "Fill from the client's record" (Phase 5). Reads what Advatar already
 * knows about the client and fills only the empty boxes of a brief,
 * saying where each value came from. Never reads passwords or logins
 * (client_credentials is never touched here).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type FillSource = "Client record" | "Brand kit" | "Content plan" | "Proposal" | "Files";

export interface Candidate {
  key: string;
  value: string | string[];
  source: FillSource;
}

const clip = (s: string, n = 2000) => s.replace(/\s+\n/g, "\n").trim().slice(0, n);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Website lines and add-ons the client chose on a proposal. Pure. */
export function proposalWebsiteItems(content: ProposalContent | null | undefined, choice: Choice | null | undefined): string[] {
  if (!content?.slides || !choice?.package) return [];
  const out: string[] = [];
  for (const s of content.slides) {
    if (!s.enabled || s.group !== "website") continue;
    for (const l of s.lines ?? []) if ((l.qty?.[choice.package] ?? 0) > 0) out.push(l.label);
    for (const e of s.extras ?? []) if ((choice.extras?.[`${s.id}:${e.id}`] ?? 0) > 0) out.push(e.label);
  }
  return [...new Set(out.map((x) => x.trim()).filter(Boolean))];
}

/** The branding rows and pillars of a content plan, as brief values. Pure. */
export function planCandidates(content: unknown): Candidate[] {
  const c = (content ?? {}) as { branding?: { rows?: { label?: string; value?: string }[] }; pillars?: { items?: { name?: string; subtitle?: string }[] } };
  const rows = c.branding?.rows ?? [];
  const row = (re: RegExp) => str(rows.find((r) => re.test(str(r.label)))?.value);
  const out: Candidate[] = [];
  const add = (key: string, value: string) => value && out.push({ key, value: clip(value), source: "Content plan" });
  add("pitch", row(/mission/i));
  add("tone", row(/tone/i));
  add("fonts", row(/font/i));
  add("colours", row(/colou?r/i));
  const essence = row(/essence/i);
  const pillars = (c.pillars?.items ?? []).map((p) => [str(p.name), str(p.subtitle)].filter(Boolean).join(": ")).filter(Boolean);
  const edge = [essence && `Brand in three words: ${essence}.`, pillars.length ? `What they talk about (content pillars): ${pillars.join("; ")}.` : ""].filter(Boolean).join(" ");
  add("edge", edge);
  return out;
}

/** Only the empty boxes this kind of build has; the first source for a box wins. Pure. */
export function applyCandidates(kind: BuildKind, brief: Brief, candidates: Candidate[]): { brief: Brief; sources: Record<string, FillSource> } {
  const keys = new Set(fieldsFor(kind).map((f) => f.key));
  const out: Brief = { ...brief };
  const sources: Record<string, FillSource> = {};
  for (const c of candidates) {
    if (!keys.has(c.key) || isFilled(out[c.key]) || !isFilled(c.value)) continue;
    out[c.key] = c.value;
    sources[c.key] = c.source;
  }
  return { brief: out, sources };
}

/** Everything we can read about the client, most trusted first. */
export async function clientCandidates(db: Db, clientId: string, kind: BuildKind): Promise<Candidate[]> {
  const settle = <T,>(p: PromiseLike<{ data: T }>) => Promise.resolve(p).then((r) => r.data, () => null);
  const [client, kit, plan, proposal, assets, docs] = await Promise.all([
    settle<Record<string, unknown> | null>(db.from("clients").select("name, contact_email, contact_phone, social_urls").eq("id", clientId).maybeSingle()),
    settle<Record<string, unknown> | null>(db.from("client_brand_kits").select("colours, fonts, logo_urls, tone_of_voice").eq("client_id", clientId).maybeSingle()),
    settle<{ content: unknown } | null>(db.from("planners").select("content").eq("client_id", clientId).maybeSingle()),
    settle<{ content: ProposalContent; choice: Choice } | null>(
      db.from("proposals").select("content, choice").eq("client_id", clientId).not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(1).maybeSingle()
    ),
    settle<{ kind: string | null; title: string | null; url: string | null; mime_type: string | null }[]>(
      db.from("client_assets").select("kind, title, url, mime_type").eq("client_id", clientId).order("created_at", { ascending: false }).limit(60)
    ),
    settle<{ name: string | null; url: string | null; mime_type: string | null }[]>(
      db.from("documents").select("name, url, mime_type").eq("client_id", clientId).order("created_at", { ascending: false }).limit(60)
    ),
  ]);

  const out: Candidate[] = [];
  const add = (key: string, value: string | string[], source: FillSource) => out.push({ key, value: typeof value === "string" ? clip(value) : value, source });

  if (client) {
    if (str(client.name)) add("business_name", str(client.name), "Client record");
    if (str(client.contact_email)) add("email", str(client.contact_email), "Client record");
    if (str(client.contact_phone)) add("phone", str(client.contact_phone), "Client record");
    const socials = client.social_urls && typeof client.social_urls === "object" ? Object.values(client.social_urls as Record<string, unknown>).map(str).filter((u) => /^https?:\/\//.test(u)) : [];
    if (socials.length) add("socials", socials.join("\n"), "Client record");
  }
  if (kit) {
    if (Array.isArray(kit.colours) && kit.colours.length) add("colours", kit.colours.join(", "), "Brand kit");
    if (Array.isArray(kit.fonts) && kit.fonts.length) add("fonts", kit.fonts.join(", "), "Brand kit");
    if (Array.isArray(kit.logo_urls) && str(kit.logo_urls[0])) add("logo", str(kit.logo_urls[0]), "Brand kit");
    if (str(kit.tone_of_voice)) add("tone", str(kit.tone_of_voice), "Brand kit");
  }
  if (plan) out.push(...planCandidates(plan.content));
  if (proposal) {
    const items = proposalWebsiteItems(proposal.content, proposal.choice);
    if (items.length) add(kind === "app" ? "app_more" : "extra_pages", `From the proposal they paid for: ${items.join(", ")}`, "Proposal");
  }

  // Files: a logo, and photos/videos to use. Only names and links.
  const files = [
    ...(assets ?? []).map((a) => ({ name: str(a.title) || str(a.kind), url: str(a.url), mime: str(a.mime_type), kind: str(a.kind) })),
    ...(docs ?? []).map((d) => ({ name: str(d.name), url: str(d.url), mime: str(d.mime_type), kind: "" })),
  ].filter((f) => /^https?:\/\//.test(f.url));
  const logo = files.find((f) => /logo/i.test(f.name) || /logo/i.test(f.kind));
  if (logo) add("logo", logo.url, "Files");
  const media = files.filter((f) => f !== logo && (/^(image|video)\//.test(f.mime) || /\.(jpe?g|png|webp|gif|mp4|mov)(\?|$)/i.test(f.url))).slice(0, 12);
  if (media.length) add("photos", media.map((f) => `${f.name || "File"}: ${f.url}`).join("\n"), "Files");
  return out;
}
