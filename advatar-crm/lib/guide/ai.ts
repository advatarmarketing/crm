import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadShared } from "@/lib/packs";

/**
 * What the CRM knows about a client, for the AI help prompts (0094). Anything
 * it doesn't know stays as a gap for the person to fill: it never guesses.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function loadAiDetails(db: Db, clientId: string): Promise<Record<string, string> | null> {
  // Read as the person asking: null when the client isn't theirs.
  const shared = await loadShared(db, clientId);
  if (!shared) return null;
  // An editor can't open the kick-off call, but does need these four answers from it.
  const { data } = await (createAdminClient() as Db).from("sales_calls").select("answers").eq("client_id", clientId).eq("call", "kickoff").order("started_at", { ascending: false }).limit(1).maybeSingle();
  const said = (field: string) => text((Object.values(data?.answers ?? {}) as { field: string | null; a: string }[]).find((x) => x.field === field)?.a);
  const kit = shared.kit;
  const limits = [...new Set([...shared.never, said("limits")].filter((x): x is string => Boolean(x)))].join("; ");
  const style = [kit?.colours?.length ? `colours ${kit.colours.join(", ")}` : null, kit?.fonts?.length ? `fonts ${kit.fonts.join(", ")}` : null, text(kit?.dos)].filter(Boolean).join("; ");
  const out: Record<string, string | null> = { business: shared.clientName, customers: said("customers"), goal: said("goal"), limits: limits || null, brand_style: style || null, tone: text(kit?.tone_of_voice), number: "5" };
  return Object.fromEntries(Object.entries(out).filter((x): x is [string, string] => Boolean(x[1])));
}

/** Who and what a stand-in needs to know, from what's in the CRM already. */
export async function loadHandover(db: Db, clientId: string) {
  const shared = await loadShared(db, clientId);
  if (!shared) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  const [card, videos, shoots, client] = await Promise.all([
    db.from("handovers").select("answers, updated_at").eq("client_id", clientId).maybeSingle(),
    db.from("content_videos").select("id, title, pillar, publish_on, posted_at, submission_id").eq("client_id", clientId).order("publish_on", { nullsFirst: false }).limit(300),
    db.from("schedule_events").select("id, title, starts_at").eq("client_id", clientId).gte("starts_at", new Date().toISOString()).order("starts_at").limit(3),
    db.from("clients").select("contact_name, contact_phone, contact_email").eq("id", clientId).maybeSingle(),
  ]);
  if (card.error) return "off" as const;
  const vids = (videos.data ?? []) as { id: string; title: string | null; pillar: string | null; publish_on: string | null; posted_at: string | null; submission_id: string | null }[];
  return {
    clientId,
    name: shared.clientName,
    answers: (card.data?.answers ?? {}) as Record<string, string>,
    updated: (card.data?.updated_at ?? null) as string | null,
    lead: shared.lead,
    videographer: shared.videographer,
    never: shared.never,
    contact: { name: text(client.data?.contact_name), phone: text(client.data?.contact_phone), email: text(client.data?.contact_email) },
    brand: { colours: (shared.kit?.colours ?? []) as string[], fonts: (shared.kit?.fonts ?? []) as string[], tone: text(shared.kit?.tone_of_voice), dos: text(shared.kit?.dos) },
    pillars: [...new Set(vids.map((v) => text(v.pillar)).filter((x): x is string => Boolean(x)))],
    making: vids.filter((v) => !v.posted_at && v.submission_id).length,
    next: vids.filter((v) => !v.posted_at && v.publish_on && v.publish_on >= today).slice(0, 3).map((v) => ({ id: v.id, day: v.publish_on as string, title: text(v.title) ?? "Untitled video" })),
    shoots: ((shoots.data ?? []) as { id: string; title: string; starts_at: string }[]).map((e) => ({ id: e.id, title: e.title, day: e.starts_at })),
  };
}
export type HandoverCard = Exclude<Awaited<ReturnType<typeof loadHandover>>, null | "off">;
