"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Section } from "@/lib/guide/types";
import { CopyText } from "@/components/seo/SeoControls";
import { Edit, SectionBody } from "./Sections";

const GAP: Record<string, string> = {
  transcript: "paste the text of the video, with times",
  footage_list: "list the footage you have",
  mood: "the mood you want",
  details: "paste the captions, post text and what each shot shows",
  action: "what people should do next",
  customers: "who their customers are",
  goal: "what this video is for",
  limits: "anything they never want: ask the client lead",
  brand_style: "their colours, fonts and look",
  tone: "how they talk",
  business: "the business",
};

/** AI help (0094): four prompts to copy, with the client's details filled in. A person makes every last decision. */
export function AiHelp({ sections, clients, clientId, details: known, canManage }: { sections: Section[]; clients: { id: string; name: string }[]; clientId: string | null; details: Record<string, string>; canManage: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const details: Record<string, string> = { number: "5", ...known };
  const fill = (t: string) => t.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => details[k] ?? `[${GAP[k] ?? k.replace(/_/g, " ")}]`);
  const gaps = (t: string) => [...new Set([...t.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).filter((k) => !details[k]))];
  return (
    <div className="vg-sections">
      <label className="vg-which">
        <span>Which client?</span>
        <select value={clientId ?? ""} onChange={(e) => router.push(`/app/tools/ai${e.target.value ? `?client=${e.target.value}` : ""}`, { scroll: false })}>
          <option value="">Pick a client to fill in their details</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {sections.map((s) => {
        const raw = s.type === "prompt" ? (s.items as string[]).join("\n\n") : "";
        const missing = gaps(raw);
        return (
          <section key={s.id} id={s.id} className="card card-pad-sm">
            <div className="vg-check-head">
              <h2 className="cw-h">{s.title}</h2>
              <span className="sl-row">
                {canManage && (
                  <button type="button" className="btn vg-small" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id} aria-label={`Edit ${s.title}`}>
                    {open === s.id ? "Close" : "Edit"}
                  </button>
                )}
                {s.type === "prompt" && open !== s.id && <CopyText text={fill(raw)} className="btn btn-primary vg-small" />}
              </span>
            </div>
            {open === s.id ? (
              <Edit page="ai" sections={sections} s={s} onDone={() => setOpen(null)} />
            ) : s.type === "prompt" ? (
              <>
                {missing.length > 0 && <p className="cw-sub">After you paste it, fill in the {missing.length === 1 ? "part" : `${missing.length} parts`} in [square brackets].</p>}
                <p className="vg-prompt">{fill(raw)}</p>
              </>
            ) : (
              <SectionBody s={s} />
            )}
          </section>
        );
      })}
    </div>
  );
}
