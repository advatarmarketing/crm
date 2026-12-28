import "server-only";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkVsl, newId, readVsl, VSL_SLUG, type VslContent } from "@/lib/vsl";
import type { StoryContent } from "./types";

/** Puts a permitted case study on the enquiry page, or takes it off (0095). Callers check who's asking first. */

async function change(edit: (c: VslContent) => VslContent, by: string | null): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("site_pages").select("content").eq("slug", VSL_SLUG).maybeSingle();
  if (error) return "The enquiry page couldn’t be opened. Try again.";
  const next = checkVsl(edit(readVsl((data as { content?: unknown } | null)?.content ?? null)));
  if (!next.ok) return next.error;
  const saved = await admin.from("site_pages").upsert({ slug: VSL_SLUG, content: next.value, updated_at: new Date().toISOString(), updated_by: by } as never, { onConflict: "slug" });
  if (saved.error) return "The enquiry page couldn’t be saved. Try again.";
  revalidatePath("/enquire");
  return null;
}

const safe = (s: string) => s.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function putCase(id: string, c: StoryContent, by: string): Promise<string | null> {
  // "Something:" at the start of a paragraph shows in bold on the page.
  const facts = (c.facts ?? []).map((f) => `- ${f.label}: ${f.value}`).join("\n");
  const body = [
    c.start?.trim() && `Where they started: ${c.start.trim()}`,
    c.did?.trim() && `What we did: ${c.did.trim()}`,
    c.changed?.trim() && `What changed: ${c.changed.trim()}`,
    facts,
    c.quote?.trim() && `In their words: “${c.quote.trim().replace(/^[“"]|[”"]$/g, "")}”`,
  ]
    .filter((x): x is string => Boolean(x))
    .map(safe)
    .join("\n\n");
  const url = /^https:\/\//i.test(c.link?.trim() ?? "") ? c.link!.trim() : null;
  return change(
    (p) => ({
      ...p,
      cases: [...p.cases.filter((x) => x.id !== id), { id, kind: "case_study", title: safe(c.title ?? ""), body, person: safe(c.person ?? ""), media: url ? [{ id: newId("m"), type: "link", url, label: "", show: "auto" }] : [] }],
    }),
    by
  );
}

export const takeCaseOff = (id: string, by: string | null) => change((p) => ({ ...p, cases: p.cases.filter((x) => x.id !== id) }), by);
