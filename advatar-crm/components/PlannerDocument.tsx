"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_PLANNER_CONTENT,
  PLANNER_PH,
  makeId,
  type PlannerContent,
  type PlannerSlot,
} from "@/lib/planner/content";
import { PastePlanDialog } from "@/components/planner/PastePlanDialog";
import { PLANNER_CSS } from "@/lib/planner/css";
import { OverviewBoard } from "@/components/planner/OverviewBoard";

// The plan opens on the Overview, for the team and the client alike.
// Videos comes straight after, drawn to stand out: it is what the
// client is paying for.
const NAV_SECTIONS: { id: string; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "videos", label: "Videos" },
  { id: "branding", label: "Branding" },
  { id: "pillars", label: "Pillars" },
  { id: "format", label: "Format" },
  { id: "workflow", label: "Workflow" },
  { id: "metrics", label: "Metrics" },
  { id: "competitors", label: "Competitors" },
  { id: "producing", label: "Our Work" },
  { id: "timeline", label: "Timeline" },
  { id: "guarantee", label: "Guarantee" },
];

// What a client reads first is the Overview, then the videos. The
// team's editor keeps its own order above.
const CLIENT_ORDER = ["overview", "videos"];

const SAVE_DEBOUNCE_MS = 600;

// Immutable nested update: setDeep(content, ['pillars','items',0,'name'], 'New name')
function setDeep(obj: any, path: (string | number)[], value: any): any {
  if (path.length === 0) return value;
  const [key, ...rest] = path;
  if (Array.isArray(obj)) {
    const arr = obj.slice();
    arr[key as number] = setDeep(arr[key as number], rest, value);
    return arr;
  }
  return { ...obj, [key]: setDeep(obj?.[key], rest, value) };
}

/**
 * Whether a slot has anything worth confirming before it goes.
 *
 * Only the id is structural; everything else is something a person
 * typed. The link counts too -- a slot whose only content is a
 * delivered video is the one you least want to lose by accident.
 */
function slotIsEmpty(slot: PlannerSlot): boolean {
  return (Object.entries(slot) as [string, unknown][]).every(
    ([key, value]) => key === "id" || typeof value !== "string" || value.trim() === ""
  );
}

function isValidHttpUrl(value: string) {
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------
// Small editable-text primitive shared by every section below.
// Read-only mode renders plain text; editable mode renders a
// contentEditable node that commits on blur only (not on every
// keystroke), so the parent never re-renders mid-typing and the
// caret never jumps.
// ---------------------------------------------------------------
/**
 * Quotes a string for a CSS `content:` value.
 *
 * The prompts below are ordinary prose and contain apostrophes, dashes
 * and brackets, none of which need anything doing to them — but a
 * double quote or a backslash would end the string early and silently
 * drop the rest of the prompt, so both are escaped.
 */
function cssQuote(text: string) {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * What was typed, as it should be saved: line breaks kept, a dash or
 * star at the start of a line turned into a bullet, and stray blank
 * lines and trailing spaces tidied away.
 */
function cleanTyped(raw: string, multiline: boolean): string {
  const text = raw.replace(/\r/g, "").replace(/\u00a0/g, " ");
  if (!multiline) return text.replace(/\s*\n+\s*/g, " ");
  return text
    .split("\n")
    .map((line) => line.replace(/\s+$/, "").replace(/^(\s*)[-*\u2022\u2013]\s*(?=\S)/, "$1\u2022 "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
}

function Editable({
  as: Tag = "span",
  value,
  onCommit,
  editable,
  className,
  style,
  placeholder,
  multiline,
}: {
  as?: keyof JSX.IntrinsicElements;
  value: string;
  onCommit: (next: string) => void;
  editable: boolean;
  className?: string;
  style?: React.CSSProperties;
  /**
   * Greyed-out prompt shown while the field is empty, in the editor
   * only. It is never stored and never printed: a blank field in a
   * published plan stays blank rather than showing the client a
   * half-written instruction to ourselves.
   */
  placeholder?: string;
  /**
   * Whether Enter starts a new line (kept when saved and shown on the
   * page), or just finishes editing. Paragraphs default to new lines;
   * titles, labels and numbers don't.
   */
  multiline?: boolean;
}) {
  const lines = multiline ?? Tag === "p";
  // Remounted after each save: the browser rebuilds the text into its
  // own lines while someone types, and a fresh node is the only way to
  // be sure what's on screen is exactly what was saved.
  const [rev, setRev] = useState(0);
  const shown: React.CSSProperties | undefined = lines ? { whiteSpace: "pre-line", ...style } : style;

  if (!editable) {
    // Read-only and blank: draw nothing. A client reading the plan
    // should never meet an empty box where an answer would go.
    if (!value || !value.trim()) return null;
    return (
      <Tag className={className} style={shown}>
        {value}
      </Tag>
    );
  }

  const showPrompt = Boolean(placeholder) && !value.trim();

  return (
    <Tag
      key={rev}
      className={[className, showPrompt ? "is-ph" : null].filter(Boolean).join(" ") || undefined}
      style={
        showPrompt
          ? ({ ...shown, "--placeholder": cssQuote(placeholder!) } as React.CSSProperties)
          : shown
      }
      contentEditable
      suppressContentEditableWarning
      onKeyDown={(e: React.KeyboardEvent<Element>) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        if (!lines) {
          (e.currentTarget as HTMLElement).blur();
          return;
        }
        // One plain line break, not the <div> the browser would add.
        if (!document.execCommand("insertLineBreak")) document.execCommand("insertText", false, "\n");
      }}
      onBlur={(e: React.FocusEvent<Element>) => {
        const el = e.currentTarget as HTMLElement;
        const text = cleanTyped(el.innerText ?? el.textContent ?? "", lines);
        if (text !== value) onCommit(text);
        setRev((r) => r + 1);
      }}
    >
      {value}
    </Tag>
  );
}

function RemoveBtn({ onClick, className = "pillar-remove", title = "Remove" }: { onClick: () => void; className?: string; title?: string }) {
  return (
    <button type="button" className={className} title={title} onClick={onClick}>
      &times;
    </button>
  );
}

export function PlannerDocument({
  clientId,
  editable,
  requirePublished = false,
  emptyMessage = "Your content plan isn't published yet — check back soon.",
  videos,
  initialSection = "overview",
}: {
  clientId: string;
  editable: boolean;
  /**
   * Phase 7 split this out from `editable`. The client portal needs
   * BOTH read-only UI AND a hard status='published' filter (clients
   * must never see a draft, per Phase 3's RLS and this component's
   * own double-check). A videographer viewing /app/my-clients/[id]
   * also gets read-only UI, but per Phase 3's "planners: videographer
   * read assigned" policy they're allowed to see a client's plan
   * while it's still in draft — only `clients` are status-gated.
   * Pass this true only for the actual client-portal usage.
   */
  requirePublished?: boolean;
  /** Shown when there's nothing to render — wording differs by audience. */
  emptyMessage?: string;
  /**
   * What the Videos tab shows: the team's schedule editor, or the
   * client's list of videos. Before 0042 runs the plan falls back to
   * its old slot list here instead.
   */
  videos?: React.ReactNode;
  /** Which tab to open on. */
  initialSection?: string;
}) {
  const supabase = createClient();
  const [content, setContent] = useState<PlannerContent | null>(null);
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [loading, setLoading] = useState(true);
  const [notAvailable, setNotAvailable] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [activeSection, setActiveSection] = useState(initialSection);
  // Whether 0042's schedule exists. Until it does, the Videos tab shows
  // the plan's own slot list, exactly as before.
  const [scheduleReady, setScheduleReady] = useState<boolean | null>(null);
  const [pasting, setPasting] = useState(false);
  // 0048: the guarantee shows only where it's switched on for this
  // client. Null while unknown (or before 0048), which hides it.
  const [showGuarantee, setShowGuarantee] = useState<boolean | null>(null);
  const [guaranteeError, setGuaranteeError] = useState<string | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSentJson = useRef<string | null>(null);
  const contentRef = useRef<PlannerContent | null>(null);
  const statusRef = useRef(status);
  contentRef.current = content;
  statusRef.current = status;

  // ---------------- initial fetch / provision ----------------
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);

      let query = supabase.from("planners").select("*").eq("client_id", clientId);
      // Double-checked here even though Phase 3's RLS already blocks
      // a client session from ever getting a draft row back — belt
      // and braces per this phase's spec. Gated on requirePublished,
      // NOT on editable=false in general — a read-only videographer
      // view should still see a draft plan (Phase 3's RLS already
      // allows that for an assigned videographer), just without edit
      // controls.
      if (requirePublished) {
        query = query.eq("status", "published");
      }

      const { data: row } = await query.maybeSingle();

      if (cancelled) return;

      if (row) {
        setContent(row.content as unknown as PlannerContent);
        setStatus(row.status as "draft" | "published");
        lastSentJson.current = JSON.stringify(row.content);
        setLoading(false);
        return;
      }

      if (!editable) {
        // No published planner yet for this client — never create
        // one from the read-only/client side. Clients have no insert
        // policy on `planners` anyway (Phase 3), so this would fail
        // even if attempted; we just don't attempt it.
        setNotAvailable(true);
        setLoading(false);
        return;
      }

      // Staff/ceo viewing a client with no planner row yet — create
      // one from the default template.
      const { data: created } = await supabase
        .from("planners")
        .insert({ client_id: clientId, content: DEFAULT_PLANNER_CONTENT as any, status: "draft" })
        .select()
        .single();

      if (cancelled) return;

      if (created) {
        setContent(created.content as unknown as PlannerContent);
        setStatus(created.status as "draft" | "published");
        lastSentJson.current = JSON.stringify(created.content);
      } else {
        // Someone else created it between our select and insert
        // (two staff opening the same brand-new client at once) —
        // re-fetch rather than erroring out.
        const { data: retry } = await supabase
          .from("planners")
          .select("*")
          .eq("client_id", clientId)
          .maybeSingle();
        if (retry) {
          setContent(retry.content as unknown as PlannerContent);
          setStatus(retry.status as "draft" | "published");
          lastSentJson.current = JSON.stringify(retry.content);
        }
      }
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, editable]);

  // ---------------- realtime ----------------
  useEffect(() => {
    const channel = supabase
      .channel(`planners:${clientId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "planners", filter: `client_id=eq.${clientId}` },
        (payload) => {
          const row = payload.new as { content: PlannerContent; status: "draft" | "published" } | undefined;
          if (!row) return;
          const incomingJson = JSON.stringify(row.content);
          // Skip our own echo — we already have this content locally.
          if (incomingJson === lastSentJson.current) return;
          setContent(row.content);
          setStatus(row.status);
          lastSentJson.current = incomingJson;
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  // ---------------- debounced save ----------------
  const scheduleSave = useCallback(
    (next: PlannerContent, nextStatus: "draft" | "published" = statusRef.current) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaveState("saving");
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const json = JSON.stringify(next);
        const { error } = await supabase.from("planners").upsert(
          {
            client_id: clientId,
            content: next as any,
            status: nextStatus,
            updated_by: user?.id ?? null,
          },
          { onConflict: "client_id" }
        );
        lastSentJson.current = json;
        setSaveState(error ? "error" : "saved");
      }, SAVE_DEBOUNCE_MS);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientId]
  );

  const update = useCallback(
    (path: (string | number)[], value: any) => {
      setContent((prev) => {
        if (!prev) return prev;
        const next = setDeep(prev, path, value);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

  function toggleStatus() {
    const next = status === "draft" ? "published" : "draft";
    setStatus(next);
    if (contentRef.current) scheduleSave(contentRef.current, next);
  }

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("clients")
      .select("show_guarantee")
      .eq("id", clientId)
      .maybeSingle()
      .then(({ data, error }: { data: { show_guarantee?: boolean } | null; error: unknown }) => {
        if (!cancelled) setShowGuarantee(error ? null : data?.show_guarantee === true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  async function setGuaranteeShown(next: boolean) {
    setGuaranteeError(null);
    const before = showGuarantee;
    setShowGuarantee(next);
    const { error } = await supabase.from("clients").update({ show_guarantee: next }).eq("id", clientId);
    if (error) {
      setShowGuarantee(before);
      setGuaranteeError(/show_guarantee/.test(error.message) ? "Run database update 0048 in Supabase first." : error.message);
    }
  }

  // ---------------- is the video schedule there? ----------------
  useEffect(() => {
    let cancelled = false;
    supabase
      .from("content_videos")
      .select("id")
      .limit(1)
      .then(({ error }: { error: unknown }) => {
        if (!cancelled) setScheduleReady(!error);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <p style={{ fontFamily: "var(--font-body)", color: "var(--text-3)", padding: 24 }}>
        Loading plan…
      </p>
    );
  }

  if (notAvailable || !content) {
    return (
      <p style={{ fontFamily: "var(--font-body)", color: "var(--text-3)", padding: 24 }} data-tour-empty>
        {emptyMessage}
      </p>
    );
  }

  const sid = (name: string) => `planner-${clientId}-${name}`;

  // Read-only views (the client, a videographer) see only what was
  // filled in: an unanswered section is not drawn and has no tab.
  const has = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  const headFilled = (h: { tag: string; heading: string; desc: string }) => has(h.heading) || has(h.desc);
  const filled: Record<string, boolean> = {
    videos: true,
    // Always: until the team fills it in, the client sees example
    // content on their Overview rather than no tab at all.
    overview: true,
    branding: content.branding.rows.some((r) => has(r.value)),
    pillars: content.pillars.items.some((p) => has(p.name)),
    format: content.format.stats.some((st) => has(st.value)),
    workflow: content.workflow.steps.some((st) => has(st.title) || has(st.description)),
    metrics: content.metrics.items.some((m) => has(m.value)),
    competitors: content.competitors.links.some((l) => has(l.url) || has(l.title)),
    producing: content.producing.links.some((l) => has(l.url) || has(l.title)),
    timeline: content.timeline.items.some((t) => has(t.title) || has(t.date)),
    guarantee:
      showGuarantee === true && (has(content.guarantee.body) || content.guarantee.terms.some((t) => has(t.text))),
  };
  const ordered = editable
    ? NAV_SECTIONS
    : [...CLIENT_ORDER.map((id) => NAV_SECTIONS.find((x) => x.id === id)!), ...NAV_SECTIONS.filter((x) => !CLIENT_ORDER.includes(x.id))];
  const tabs = ordered.filter((sct) => editable || filled[sct.id]);
  const current = tabs.some((t) => t.id === activeSection) ? activeSection : tabs[0]?.id;
  const show = (id: string) => current === id;

  return (
    <div className="planner-doc">
      <style dangerouslySetInnerHTML={{ __html: PLANNER_CSS }} />

      <div className="slate-stripes" id={sid("top")}></div>
      <div className="hero">
        {/* Depth rather than a flat slab: a soft warm glow off the top
            corner and a faint vertical rule pattern, both drawn in CSS
            so there is no image to load or theme. */}
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-rules" aria-hidden="true" />

        <div className="hero-inner">
          <div className="hero-top">
            {/* The client's logo, in the masthead where it belongs.
                It used to sit in a large dashed box on the page BELOW
                the hero, which read as an upload widget somebody had
                left behind rather than as part of the document. */}
            {editable ? (
              <LogoSlot logoUrl={content.logoUrl} onChange={(url) => update(["logoUrl"], url)} />
            ) : (
              content.logoUrl && (
                <div className="hero-logo has-image">
                  <img src={content.logoUrl} alt="Business logo" />
                </div>
              )
            )}

            {/* The production metadata, as one quiet line along the top
                rather than a clapperboard strip. Still editor-only:
                it is set dressing, and it should not be the first
                thing a client reads. */}
            {editable && (
              <div className="hero-meta">
                <span>
                  Scene <Editable as="b" editable={editable} value={content.hero.scene} onCommit={(v) => update(["hero", "scene"], v)} placeholder={PLANNER_PH.hero.scene} />
                </span>
                <span>
                  Take <Editable as="b" editable={editable} value={content.hero.take} onCommit={(v) => update(["hero", "take"], v)} placeholder={PLANNER_PH.hero.take} />
                </span>
                <span>
                  Director <Editable as="b" editable={editable} value={content.hero.director} onCommit={(v) => update(["hero", "director"], v)} placeholder={PLANNER_PH.hero.director} />
                </span>
                <span>
                  Roll <Editable as="b" editable={editable} value={content.hero.roll} onCommit={(v) => update(["hero", "roll"], v)} placeholder={PLANNER_PH.hero.roll} />
                </span>
              </div>
            )}
          </div>

          <Editable
            as="h1"
            className="brand"
            editable={editable}
            value={content.hero.brand}
            onCommit={(v) => update(["hero", "brand"], v)}
            placeholder={PLANNER_PH.hero.brand}
          />

          <span className="hero-rule" aria-hidden="true" />

          <Editable
            as="p"
            className="hero-sub"
            editable={editable}
            value={content.hero.sub}
            onCommit={(v) => update(["hero", "sub"], v)}
            placeholder={PLANNER_PH.hero.sub}
          />
        </div>
      </div>

      {(editable || (content.thesis.quote ?? "").trim()) && (
      <div className="thesis">
        <p>
          <span className="lead-mark">&ldquo;</span>
          <Editable multiline editable={editable} value={content.thesis.quote} onCommit={(v) => update(["thesis", "quote"], v)} placeholder={PLANNER_PH.thesis.quote} />
          <span className="lead-mark">&rdquo;</span>
        </p>
        <Editable as="small" editable={editable} value={content.thesis.caption} onCommit={(v) => update(["thesis", "caption"], v)} placeholder={PLANNER_PH.thesis.caption} />
      </div>
      )}

      <nav className="page-nav" aria-label="Content plan sections">
        <div className="page-nav-inner" role="tablist">
          {tabs.map((sct) => (
            <button
              key={sct.id}
              type="button"
              role="tab"
              aria-selected={current === sct.id}
              onClick={() => setActiveSection(sct.id)}
              className={
                "page-nav-link" + (current === sct.id ? " active" : "") + (sct.id === "videos" ? " page-nav-feature" : "")
              }
            >
              {sct.id === "videos" ? "▶ Videos" : sct.label}
            </button>
          ))}
        </div>
      </nav>

      {show("overview") && (
        <>
          {(editable || headFilled(content.overview)) && (
            <SectionHead id={sid("overview")} editable={editable} data={content.overview} onCommit={(field, v) => update(["overview", field], v)} ph={PLANNER_PH.overview} />
          )}
          <OverviewBoard
            clientId={clientId}
            overview={content.overview}
            pillars={content.pillars.items}
            editable={editable}
            onChange={(field, v) => update(["overview", field], v)}
          />
        </>
      )}
      {show("branding") && (
      <section id={sid("branding")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.branding} onCommit={(field, v) => update(["branding", field], v)} ph={PLANNER_PH.branding} />
        <div className="brand-table">
          {content.branding.rows.map((row, i) => !editable && !has(row.value) ? null : (
            <div className="brand-row" key={row.id}>
              <Editable as="span" className="brand-label" editable={editable} value={row.label} onCommit={(v) => update(["branding", "rows", i, "label"], v)} />
              <Editable as="span" multiline className="brand-value" editable={editable} value={row.value} onCommit={(v) => update(["branding", "rows", i, "value"], v)} placeholder={row.ph} />
              {editable && (
                <RemoveBtn
                  className="brand-remove"
                  onClick={() =>
                    setContent((prev) => {
                      if (!prev) return prev;
                      const next = { ...prev, branding: { ...prev.branding, rows: prev.branding.rows.filter((_, idx) => idx !== i) } };
                      scheduleSave(next);
                      return next;
                    })
                  }
                />
              )}
            </div>
          ))}
        </div>
        {editable && (
          <button
            className="add-brand-btn"
            type="button"
            onClick={() =>
              setContent((prev) => {
                if (!prev) return prev;
                const next = {
                  ...prev,
                  branding: {
                    ...prev.branding,
                    rows: [...prev.branding.rows, { id: makeId("brand"), label: "New detail", value: "" }],
                  },
                };
                scheduleSave(next);
                return next;
              })
            }
          >
            + Add detail
          </button>
        )}
      </section>
      )}

      {show("pillars") && (
      <section id={sid("pillars")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.pillars} onCommit={(field, v) => update(["pillars", field], v)} ph={PLANNER_PH.pillars} />
        <div className="pillars">
          {content.pillars.items.map((pillar, i) => !editable && !has(pillar.name) ? null : (
            <div className="pillar-card" key={pillar.id}>
              {editable && (
                <RemoveBtn
                  title="Remove pillar"
                  onClick={() =>
                    setContent((prev) => {
                      if (!prev) return prev;
                      const next = { ...prev, pillars: { ...prev.pillars, items: prev.pillars.items.filter((_, idx) => idx !== i) } };
                      scheduleSave(next);
                      return next;
                    })
                  }
                />
              )}
              <div className="top-row">
                <Editable as="h3" editable={editable} value={pillar.name} onCommit={(v) => update(["pillars", "items", i, "name"], v)} placeholder={PLANNER_PH.pillars.name} />
                <Editable
                  as="span"
                  className="pct"
                  style={{ color: pillar.color }}
                  editable={editable}
                  value={pillar.pct ? `${pillar.pct}%` : ""}
                  placeholder={PLANNER_PH.pillars.pct}
                  onCommit={(v) => {
                    const num = parseInt(v.replace(/[^0-9]/g, ""), 10);
                    update(["pillars", "items", i, "pct"], Number.isNaN(num) ? 0 : Math.max(0, Math.min(100, num)));
                  }}
                />
              </div>
              <Editable as="span" className="role" editable={editable} value={pillar.subtitle} onCommit={(v) => update(["pillars", "items", i, "subtitle"], v)} placeholder={PLANNER_PH.pillars.subtitle} />
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${pillar.pct}%`, background: pillar.color }} />
              </div>
              <Editable as="p" editable={editable} value={pillar.description} onCommit={(v) => update(["pillars", "items", i, "description"], v)} placeholder={PLANNER_PH.pillars.description} />
              <div className="chips">
                {pillar.tags.map((tag, ti) => (
                  <span className="chip" key={ti}>
                    <Editable
                      as="span"
                      className="chip-text"
                      editable={editable}
                      value={tag}
                      onCommit={(v) => update(["pillars", "items", i, "tags", ti], v)}
                      placeholder={PLANNER_PH.pillars.tag}
                    />
                    {editable && (
                      <RemoveBtn
                        className="chip-remove"
                        title="Remove tag"
                        onClick={() =>
                          setContent((prev) => {
                            if (!prev) return prev;
                            const tags = prev.pillars.items[i].tags.filter((_, idx) => idx !== ti);
                            const items = prev.pillars.items.slice();
                            items[i] = { ...items[i], tags };
                            const next = { ...prev, pillars: { ...prev.pillars, items } };
                            scheduleSave(next);
                            return next;
                          })
                        }
                      />
                    )}
                  </span>
                ))}
                {editable && (
                  <button
                    className="chip-add"
                    type="button"
                    title="Add tag"
                    onClick={() =>
                      setContent((prev) => {
                        if (!prev) return prev;
                        const items = prev.pillars.items.slice();
                        items[i] = { ...items[i], tags: [...items[i].tags, "New tag"] };
                        const next = { ...prev, pillars: { ...prev.pillars, items } };
                        scheduleSave(next);
                        return next;
                      })
                    }
                  >
                    + Tag
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {editable && (
          <button
            className="add-pillar-btn"
            type="button"
            onClick={() =>
              setContent((prev) => {
                if (!prev) return prev;
                const next = {
                  ...prev,
                  pillars: {
                    ...prev.pillars,
                    items: [
                      ...prev.pillars.items,
                      {
                        id: makeId("pillar"),
                        name: "",
                        pct: 0,
                        subtitle: "",
                        description: "",
                        tags: [""],
                        color: "var(--red)",
                      },
                    ],
                  },
                };
                scheduleSave(next);
                return next;
              })
            }
          >
            + Add pillar
          </button>
        )}
      </section>
      )}

      {show("format") && (
      <section id={sid("format")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.format} onCommit={(field, v) => update(["format", field], v)} ph={PLANNER_PH.format} />
        <div className="format-row">
          {content.format.stats.map((stat, i) => !editable && !has(stat.value) ? null : (
            <div className="format-stat" key={i}>
              <Editable as="span" className="num" editable={editable} value={stat.value} onCommit={(v) => update(["format", "stats", i, "value"], v)} placeholder={stat.ph} />
              <Editable as="span" className="lbl" editable={editable} value={stat.label} onCommit={(v) => update(["format", "stats", i, "label"], v)} />
            </div>
          ))}
        </div>
      </section>
      )}

      {show("workflow") && (
      <section id={sid("workflow")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.workflow} onCommit={(field, v) => update(["workflow", field], v)} ph={PLANNER_PH.workflow} />
        <div className="workflow">
          {content.workflow.steps.map((step, i) => !editable && !has(step.title) && !has(step.description) ? null : (
            <div className="wf-step" key={step.id}>
              <Editable as="span" className="wf-num" editable={editable} value={step.num} onCommit={(v) => update(["workflow", "steps", i, "num"], v)} />
              <Editable as="h4" editable={editable} value={step.title} onCommit={(v) => update(["workflow", "steps", i, "title"], v)} placeholder={PLANNER_PH.workflow.title} />
              <Editable as="p" editable={editable} value={step.description} onCommit={(v) => update(["workflow", "steps", i, "description"], v)} placeholder={PLANNER_PH.workflow.description} />
            </div>
          ))}
        </div>
      </section>
      )}

      {show("metrics") && (
      <section id={sid("metrics")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.metrics} onCommit={(field, v) => update(["metrics", field], v)} ph={PLANNER_PH.metrics} />
        <div className="metrics">
          {content.metrics.items.map((m, i) => !editable && !has(m.value) ? null : (
            <div className="metric-card" key={m.id}>
              <Editable as="span" className="m-lbl" editable={editable} value={m.label} onCommit={(v) => update(["metrics", "items", i, "label"], v)} placeholder={PLANNER_PH.metrics.label} />
              <Editable as="span" className="m-val" editable={editable} value={m.value} onCommit={(v) => update(["metrics", "items", i, "value"], v)} placeholder={PLANNER_PH.metrics.value} />
            </div>
          ))}
        </div>
      </section>
      )}

      {show("competitors") && (
      <LinkListSection
        id={sid("competitors")}
        editable={editable}
        section={content.competitors}
        ph={PLANNER_PH.competitors}
        onHeadCommit={(field, v) => update(["competitors", field], v)}
        onLinkCommit={(i, field, v) => update(["competitors", "links", i, field], v)}
        onAdd={() =>
          setContent((prev) => {
            if (!prev) return prev;
            const next = { ...prev, competitors: { ...prev.competitors, links: [...prev.competitors.links, { id: makeId("link"), title: "", url: "" }] } };
            scheduleSave(next);
            return next;
          })
        }
        onRemove={(i) =>
          setContent((prev) => {
            if (!prev) return prev;
            const next = { ...prev, competitors: { ...prev.competitors, links: prev.competitors.links.filter((_, idx) => idx !== i) } };
            scheduleSave(next);
            return next;
          })
        }
      />
      )}

      {show("producing") && (
      <LinkListSection
        id={sid("producing")}
        editable={editable}
        section={content.producing}
        ph={PLANNER_PH.producing}
        onHeadCommit={(field, v) => update(["producing", field], v)}
        onLinkCommit={(i, field, v) => update(["producing", "links", i, field], v)}
        onAdd={() =>
          setContent((prev) => {
            if (!prev) return prev;
            const next = { ...prev, producing: { ...prev.producing, links: [...prev.producing.links, { id: makeId("link"), title: "", url: "" }] } };
            scheduleSave(next);
            return next;
          })
        }
        onRemove={(i) =>
          setContent((prev) => {
            if (!prev) return prev;
            const next = { ...prev, producing: { ...prev.producing, links: prev.producing.links.filter((_, idx) => idx !== i) } };
            scheduleSave(next);
            return next;
          })
        }
      />
      )}

      {show("videos") && (
        <section id={sid("videos")} style={{ paddingTop: 0 }}>
          {scheduleReady === false || !videos ? (
      <SlotPlannerSection
              id={sid("slots")}
              editable={editable}
              section={content.slots}
              pillarNames={content.pillars.items.map((p) => p.name)}
              onHeadCommit={(field, v) => update(["slots", field], v)}
              onSlotChange={(i, field, v) => update(["slots", "items", i, field], v)}
              onGenerate={(count) =>
                setContent((prev) => {
                  if (!prev) return prev;
                  const existing = prev.slots.items;
                  const items = Array.from({ length: count }, (_, i) => existing[i] ?? { id: makeId("slot"), title: "", description: "", pillar: "", link: "", hook: "", body: "", cta: "", wms: "", scenery: "", set: "" });
                  const next = { ...prev, slots: { ...prev.slots, items } };
                  scheduleSave(next);
                  return next;
                })
              }
              onSlotRemove={(index) =>
                setContent((prev) => {
                  if (!prev) return prev;
                  const items = prev.slots.items.filter((_, i) => i !== index);
                  const next = { ...prev, slots: { ...prev.slots, items } };
                  scheduleSave(next);
                  return next;
                })
              }
            />
          ) : scheduleReady === null ? (
            <p style={{ color: "var(--muted)", padding: "24px 0" }}>Loading videos…</p>
          ) : (
            <div className="plan-videos">{videos}</div>
          )}
        </section>
      )}

      {show("timeline") && (
      <section id={sid("timeline")} style={{ paddingTop: 0 }}>
        <SectionHeadInner editable={editable} data={content.timeline} onCommit={(field, v) => update(["timeline", field], v)} ph={PLANNER_PH.timeline} />
        <TimelineProgress items={content.timeline.items} />
        <div className="timeline">
          {content.timeline.items.map((item, i) => !editable && !has(item.title) && !has(item.date) ? null : (
            <div className={"timeline-item" + (item.done ? " done" : "")} key={item.id}>
              <div
                className="timeline-dot"
                title="Click to mark complete"
                onClick={() => update(["timeline", "items", i, "done"], !item.done)}
              />
              <div className="timeline-card">
                {editable && (
                  <RemoveBtn
                    className="timeline-remove"
                    onClick={() =>
                      setContent((prev) => {
                        if (!prev) return prev;
                        const next = { ...prev, timeline: { ...prev.timeline, items: prev.timeline.items.filter((_, idx) => idx !== i) } };
                        scheduleSave(next);
                        return next;
                      })
                    }
                  />
                )}
                <div className="timeline-date-row">
                  <Editable as="span" className="timeline-date" editable={editable} value={item.date} onCommit={(v) => update(["timeline", "items", i, "date"], v)} placeholder={PLANNER_PH.timeline.date} />
                  <span className="timeline-done-tag">✓ Done</span>
                </div>
                <Editable as="h4" className="timeline-title" editable={editable} value={item.title} onCommit={(v) => update(["timeline", "items", i, "title"], v)} placeholder={PLANNER_PH.timeline.title} />
                <Editable as="p" className="timeline-desc" editable={editable} value={item.description} onCommit={(v) => update(["timeline", "items", i, "description"], v)} placeholder={PLANNER_PH.timeline.description} />
                {/* Who owns the window and what is done by the end of
                    it. Hidden entirely in a read-only render when both
                    are empty, so an older plan that never had them
                    does not grow two blank rows. */}
                {(editable || item.owner?.trim() || item.milestone?.trim()) && (
                  <div className="timeline-meta">
                    <span className="timeline-meta-row">
                      <span className="timeline-meta-label">Owner</span>
                      <Editable as="span" className="timeline-meta-value" editable={editable} value={item.owner ?? ""} onCommit={(v) => update(["timeline", "items", i, "owner"], v)} placeholder={PLANNER_PH.timeline.owner} />
                    </span>
                    <span className="timeline-meta-row">
                      <span className="timeline-meta-label">Milestone</span>
                      <Editable as="span" className="timeline-meta-value" editable={editable} value={item.milestone ?? ""} onCommit={(v) => update(["timeline", "items", i, "milestone"], v)} placeholder={PLANNER_PH.timeline.milestone} />
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        {editable && (
          <button
            className="add-timeline-btn"
            type="button"
            onClick={() =>
              setContent((prev) => {
                if (!prev) return prev;
                const next = {
                  ...prev,
                  timeline: {
                    ...prev.timeline,
                    items: [...prev.timeline.items, { id: makeId("tl"), date: "", title: "", description: "", done: false, owner: "", milestone: "" }],
                  },
                };
                scheduleSave(next);
                return next;
              })
            }
          >
            + Add milestone
          </button>
        )}
      </section>
      )}

      {show("guarantee") && editable && (
        <div className="guarantee-switch">
          <label>
            <input
              type="checkbox"
              checked={showGuarantee === true}
              onChange={(e) => setGuaranteeShown(e.target.checked)}
            />
            <span>
              <strong>Show the guarantee to this client</strong>
              <small>Off for every client unless you switch it on here.</small>
            </span>
          </label>
          {guaranteeError && <p className="guarantee-switch-error">{guaranteeError}</p>}
        </div>
      )}
      {show("guarantee") && (
      <section className="guarantee-section" id={sid("guarantee")}>
        <div className="slate-stripes" />
        <div className="guarantee-mark">
          <svg viewBox="0 0 100 100" width="62" height="62" xmlns="http://www.w3.org/2000/svg">
            <circle cx="50" cy="50" r="46" fill="none" stroke="var(--red)" strokeWidth="1.4" />
            <circle cx="50" cy="50" r="37" fill="none" stroke="var(--red)" strokeWidth="1" />
            <path d="M34,51 L45,62 L67,38" fill="none" stroke="var(--red)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="guarantee-inner">
          <Editable as="span" className="guarantee-tag" editable={editable} value={content.guarantee.tag} onCommit={(v) => update(["guarantee", "tag"], v)} placeholder={PLANNER_PH.guarantee.tag} />
          <Editable as="h2" className="guarantee-h2" editable={editable} value={content.guarantee.heading} onCommit={(v) => update(["guarantee", "heading"], v)} placeholder={PLANNER_PH.guarantee.heading} />
          <Editable as="p" className="guarantee-body" editable={editable} value={content.guarantee.body} onCommit={(v) => update(["guarantee", "body"], v)} placeholder={PLANNER_PH.guarantee.body} />
          <div className="guarantee-terms">
            {content.guarantee.terms.map((term, i) => !editable && !has(term.text) ? null : (
              <div className="guarantee-term" key={term.id}>
                <span className="term-num">{String(i + 1).padStart(2, "0")}</span>
                <Editable as="span" multiline className="term-text" editable={editable} value={term.text} onCommit={(v) => update(["guarantee", "terms", i, "text"], v)} placeholder={PLANNER_PH.guarantee.term} />
                {editable && (
                  <RemoveBtn
                    className="gp-remove"
                    onClick={() =>
                      setContent((prev) => {
                        if (!prev) return prev;
                        const next = { ...prev, guarantee: { ...prev.guarantee, terms: prev.guarantee.terms.filter((_, idx) => idx !== i) } };
                        scheduleSave(next);
                        return next;
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
          {editable && (
            <button
              className="gp-add"
              type="button"
              onClick={() =>
                setContent((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, guarantee: { ...prev.guarantee, terms: [...prev.guarantee.terms, { id: makeId("term"), text: "" }] } };
                  scheduleSave(next);
                  return next;
                })
              }
            >
              + Add term
            </button>
          )}
        </div>
      </section>
      )}

      <footer>ADVATAR — PRODUCTION SCHEDULE — ROLL 01 OF MANY</footer>

      {editable && (
        <div className="toolbar">
          <span className="status">
            {saveState === "saving" && "Saving…"}
            {saveState === "saved" && "Saved"}
            {saveState === "error" && "Couldn't save — check connection"}
            {saveState === "idle" && "Click any text to edit"}
          </span>
          <button type="button" className="secondary" onClick={() => setPasting(true)}>
            Paste a plan
          </button>
          <button type="button" className="secondary" onClick={toggleStatus}>
            {status === "draft" ? "Publish" : "Unpublish"}
          </button>
        </div>
      )}

      {editable && pasting && (
        <PastePlanDialog
          onClose={() => setPasting(false)}
          onFill={(next) => {
            // The logo is the client's own and has nothing to do with
            // the pasted words, so it survives being filled over.
            const merged = { ...next, logoUrl: contentRef.current?.logoUrl ?? null };
            setContent(merged);
            scheduleSave(merged);
            setPasting(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}

// ---------------- shared subcomponents ----------------

function SectionHead({
  id,
  editable,
  data,
  onCommit,
  ph,
}: {
  id: string;
  editable: boolean;
  data: { tag: string; heading: string; desc: string };
  onCommit: (field: "tag" | "heading" | "desc", value: string) => void;
  ph?: { tag?: string; heading?: string; desc?: string };
}) {
  return (
    <section id={id}>
      <SectionHeadInner editable={editable} data={data} onCommit={onCommit} ph={ph} />
    </section>
  );
}

function SectionHeadInner({
  editable,
  data,
  onCommit,
  ph,
}: {
  editable: boolean;
  data: { tag: string; heading: string; desc: string };
  onCommit: (field: "tag" | "heading" | "desc", value: string) => void;
  /** The greyed prompts for this section's three head fields. */
  ph?: { tag?: string; heading?: string; desc?: string };
}) {
  return (
    <div className="section-head">
      <Editable as="span" className="tag" editable={editable} value={data.tag} onCommit={(v) => onCommit("tag", v)} placeholder={ph?.tag} />
      <Editable as="h2" editable={editable} value={data.heading} onCommit={(v) => onCommit("heading", v)} placeholder={ph?.heading} />
      <Editable as="p" className="desc" editable={editable} value={data.desc} onCommit={(v) => onCommit("desc", v)} placeholder={ph?.desc} />
    </div>
  );
}

function LogoSlot({ logoUrl, onChange }: { logoUrl: string | null; onChange: (url: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(file: File) {
    const reader = new FileReader();
    reader.onload = (e) => onChange(String(e.target?.result));
    reader.readAsDataURL(file);
  }

  return (
    <div className="hero-logo-wrap">
      <label className={"hero-logo" + (logoUrl ? " has-image" : " is-empty")}>
        {logoUrl ? <img src={logoUrl} alt="Business logo" /> : <span className="hero-logo-hint">{PLANNER_PH.logo}</span>}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = "";
          }}
        />
      </label>
      {logoUrl && (
        <button type="button" className="hero-logo-remove" onClick={() => onChange(null)}>
          Remove
        </button>
      )}
    </div>
  );
}

function LinkListSection({
  id,
  editable,
  section,
  onHeadCommit,
  onLinkCommit,
  onAdd,
  onRemove,
  ph,
}: {
  id: string;
  editable: boolean;
  section: { tag: string; heading: string; desc: string; links: { id: string; title: string; url: string }[] };
  onHeadCommit: (field: "tag" | "heading" | "desc", value: string) => void;
  onLinkCommit: (index: number, field: "title" | "url", value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** This list's own prompts — the two lists ask for different things. */
  ph?: { desc?: string; title?: string };
}) {
  return (
    <section id={id} style={{ paddingTop: 0 }}>
      <SectionHeadInner editable={editable} data={section} onCommit={onHeadCommit} ph={ph} />
      <div className="link-list">
        {section.links.map((link, i) => {
          const hasLink = isValidHttpUrl(link.url);
          // Read-only: a row with neither a name nor a link is a gap.
          if (!editable && !hasLink && !link.title.trim()) return null;
          return (
            <div className={"link-row" + (hasLink ? " has-link" : "")} key={link.id}>
              <span className="link-idx">{String(i + 1).padStart(2, "0")}</span>
              <Editable as="span" className="link-title" editable={editable} value={link.title} onCommit={(v) => onLinkCommit(i, "title", v)} placeholder={ph?.title} />
              {editable ? (
                <input
                  type="text"
                  className="link-input"
                  placeholder="Paste link…"
                  value={link.url}
                  onChange={(e) => onLinkCommit(i, "url", e.target.value)}
                />
              ) : (
                <span />
              )}
              <a className="link-open" href={hasLink ? link.url : "#"} target="_blank" rel="noopener noreferrer" title="Open link" aria-label="Open link">
                ↗
              </a>
              {editable && <RemoveBtn className="link-remove" onClick={() => onRemove(i)} />}
            </div>
          );
        })}
      </div>
      {editable && (
        <button className="add-link-btn" type="button" onClick={onAdd}>
          + Add link
        </button>
      )}
    </section>
  );
}

function SlotPlannerSection({
  id,
  editable,
  section,
  pillarNames,
  onHeadCommit,
  onSlotChange,
  onGenerate,
  onSlotRemove,
}: {
  id: string;
  editable: boolean;
  section: { tag: string; heading: string; desc: string; items: PlannerSlot[] };
  pillarNames: string[];
  onHeadCommit: (field: "tag" | "heading" | "desc", value: string) => void;
  onSlotChange: (index: number, field: SlotFieldName, value: string) => void;
  onGenerate: (count: number) => void;
  onSlotRemove: (index: number) => void;
}) {
  const [countInput, setCountInput] = useState(String(section.items.length));
  /**
   * Which slot is asking "are you sure".
   *
   * "Generate slots" could already drop slots off the END by lowering
   * the count, but there was no way to remove slot 3 of 12 -- the only
   * route was to retype eleven briefs one card to the left. This is
   * that missing control.
   *
   * A slot with anything written in it asks first. An empty one goes
   * straight away: there is nothing to lose and a confirm on an empty
   * card is just a second click.
   */
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section id={id} style={{ paddingTop: 0 }}>
      <SectionHeadInner editable={editable} data={section} onCommit={onHeadCommit} />
      {editable && (
        <div className="slot-controls">
          <label className="slot-count-label" htmlFor="slotCount">
            Videos this month
          </label>
          <input
            id="slotCount"
            type="number"
            className="slot-count-input"
            min={1}
            max={60}
            value={countInput}
            onChange={(e) => setCountInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                let n = parseInt(countInput, 10);
                if (Number.isNaN(n) || n < 1) n = 1;
                if (n > 60) n = 60;
                onGenerate(n);
              }
            }}
          />
          <button
            className="slot-generate-btn"
            type="button"
            onClick={() => {
              let n = parseInt(countInput, 10);
              if (Number.isNaN(n) || n < 1) n = 1;
              if (n > 60) n = 60;
              onGenerate(n);
            }}
          >
            Generate slots
          </button>
        </div>
      )}
      {groupSlotsBySet(section.items).map((group) => (
        <div className="slot-set" key={group.name || "__unset"}>
          {/* Only shown once a set has been named. Before that the
              plan is just a list of videos, and a heading reading
              "Unassigned" over every card would be noise. */}
          {group.name && (
            <div className="slot-set-head">
              <span className="slot-set-name">{group.name}</span>
              <span className="slot-set-count">
                {group.entries.length} video{group.entries.length === 1 ? "" : "s"} · one shoot day
              </span>
            </div>
          )}
          <div className="slot-grid">
        {group.entries.map(({ slot, i }) => {
          const hasLink = isValidHttpUrl(slot.link);
          return (
            <div className="slot-card" key={slot.id}>
              <span className="slot-num">{String(i + 1).padStart(2, "0")}</span>

              {editable &&
                (confirming === slot.id ? (
                  <div className="slot-confirm">
                    <span>Remove?</span>
                    <button
                      type="button"
                      className="yes"
                      onClick={() => {
                        setConfirming(null);
                        onSlotRemove(i);
                      }}
                    >
                      Remove
                    </button>
                    <button type="button" onClick={() => setConfirming(null)}>
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="slot-remove"
                    title="Remove this video"
                    aria-label={`Remove video ${i + 1}${slot.title ? `, ${slot.title}` : ""}`}
                    onClick={() => (slotIsEmpty(slot) ? onSlotRemove(i) : setConfirming(slot.id))}
                  >
                    &#215;
                  </button>
                ))}
              <Editable as="div" className="slot-title" editable={editable} value={slot.title} onCommit={(v) => onSlotChange(i, "title", v)} placeholder={PLANNER_PH.slots.title} />
              <Editable as="div" multiline className="slot-desc" editable={editable} value={slot.description} onCommit={(v) => onSlotChange(i, "description", v)} placeholder={PLANNER_PH.slots.description} />
              {editable ? (
                <select
              aria-label="Pillar" className="slot-pillar-select" value={slot.pillar} onChange={(e) => onSlotChange(i, "pillar", e.target.value)}>
                  <option value="">Select content pillar…</option>
                  {pillarNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                slot.pillar && <div className="slot-pillar-select">{slot.pillar}</div>
              )}
              {/* The preset brief. Every slot asks the same questions in
                  the same order, so a videographer reading the plan on
                  a shoot day always finds the answer in the same
                  place — and nobody has to remember the structure to
                  fill one in. */}
              <div className="slot-brief">
                <SlotField label="Hook" value={slot.hook} editable={editable} onCommit={(v) => onSlotChange(i, "hook", v)} placeholder={PLANNER_PH.slots.hook} />
                <SlotField label="The body" value={slot.body} editable={editable} onCommit={(v) => onSlotChange(i, "body", v)} placeholder={PLANNER_PH.slots.body} multiline />
                <SlotField label="CTA" value={slot.cta} editable={editable} onCommit={(v) => onSlotChange(i, "cta", v)} placeholder={PLANNER_PH.slots.cta} />
                <div className="slot-brief-pair">
                  <SlotField label="WMS" value={slot.wms} editable={editable} onCommit={(v) => onSlotChange(i, "wms", v)} placeholder={PLANNER_PH.slots.wms} />
                  <SlotField label="Scenery (i/a)" value={slot.scenery} editable={editable} onCommit={(v) => onSlotChange(i, "scenery", v)} placeholder={PLANNER_PH.slots.scenery} />
                </div>
                <SlotField label="Video Set" value={slot.set} editable={editable} onCommit={(v) => onSlotChange(i, "set", v)} placeholder={PLANNER_PH.slots.set} />
              </div>

              <div className={"slot-link-wrap" + (hasLink ? " has-link" : "")}>
                {editable ? (
                  <input
                    type="text"
                    className="slot-link-input"
                    placeholder="Paste finished video link…"
                    value={slot.link}
                    onChange={(e) => onSlotChange(i, "link", e.target.value)}
                  />
                ) : (
                  <span className="slot-link-input">{slot.link}</span>
                )}
                <a className="slot-link-open" href={hasLink ? slot.link : "#"} target="_blank" rel="noopener noreferrer" title="Open link" aria-label="Open link">
                  ↗
                </a>
              </div>
            </div>
          );
        })}
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * Slots in the order they were written, gathered under their shoot.
 *
 * Order is preserved rather than sorted: the sets appear in the order
 * their first video does, which is the order somebody planning the
 * month laid them out. Anything without a set yet falls to the end, so
 * naming a set pulls those videos up into it rather than shuffling the
 * whole page.
 *
 * The original index rides along because that is what edits are keyed
 * on — the slot's position in the saved document, not its position on
 * screen after grouping.
 */
function groupSlotsBySet(items: PlannerSlot[]) {
  const groups: { name: string; entries: { slot: PlannerSlot; i: number }[] }[] = [];
  const byName = new Map<string, { name: string; entries: { slot: PlannerSlot; i: number }[] }>();

  items.forEach((slot, i) => {
    const name = (slot.set ?? "").trim();
    let group = byName.get(name);
    if (!group) {
      group = { name, entries: [] };
      byName.set(name, group);
      groups.push(group);
    }
    group.entries.push({ slot, i });
  });

  // Un-set videos last, whatever order they were found in.
  return groups.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1));
}

/** Which parts of a slot are editable text. */
type SlotFieldName =
  | "title"
  | "description"
  | "pillar"
  | "link"
  | "hook"
  | "body"
  | "cta"
  | "wms"
  | "scenery"
  | "set";

/**
 * One labelled line of a slot's brief.
 *
 * The label is always rendered, filled in or not — that is what makes
 * this a template rather than a blank box. An empty field reads as
 * "Hook: —", which tells you the question was asked and not yet
 * answered; hiding it would just look like the brief was shorter.
 */
function SlotField({
  label,
  value,
  editable,
  onCommit,
  placeholder,
  multiline = false,
}: {
  label: string;
  value?: string;
  editable: boolean;
  onCommit: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const filled = Boolean(value && value.trim());

  return (
    <div className={"slot-field" + (multiline ? " slot-field-tall" : "")}>
      <span className="slot-field-label">{label}</span>
      {editable ? (
        <Editable
          as="div"
          multiline={multiline}
          className={"slot-field-value" + (filled ? "" : " is-empty")}
          editable
          value={value ?? ""}
          onCommit={onCommit}
          style={placeholder && !filled ? ({ "--placeholder": `"${placeholder}"` } as React.CSSProperties) : undefined}
        />
      ) : (
        <span className={"slot-field-value" + (filled ? "" : " is-empty")} style={multiline ? { whiteSpace: "pre-line" } : undefined}>
          {filled ? value : "—"}
        </span>
      )}
    </div>
  );
}

function TimelineProgress({ items }: { items: { done: boolean; date: string; title: string }[] }) {
  const total = items.length;
  const done = items.filter((i) => i.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  let badgeClass = "state-not-started";
  let badgeText = "Not started";
  let statusText = total ? `First up: ${items[0].date} — ${items[0].title}` : "Add a milestone to start tracking progress.";

  if (total === 0) {
    badgeText = "No milestones";
  } else if (done === total) {
    badgeClass = "state-complete";
    badgeText = "Complete";
    statusText = `All ${total} milestones delivered.`;
  } else if (done > 0) {
    badgeClass = "";
    badgeText = "In progress";
    const next = items.find((i) => !i.done);
    if (next) statusText = `Next up: ${next.date} — ${next.title}`;
  }

  return (
    <>
      <div className="timeline-status">
        <span className={"timeline-status-badge " + badgeClass}>{badgeText}</span>
        <span className="timeline-status-text">{statusText}</span>
      </div>
      <div className="timeline-progress">
        <div className="timeline-progress-track">
          <div className="timeline-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="timeline-progress-label">
          {done} of {total} milestone{total === 1 ? "" : "s"} complete
        </span>
      </div>
    </>
  );
}
