"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PIcon } from "@/components/proposals/PIcon";
import { MediaBox, isVideo } from "@/components/proposals/Media";
import type { IconName, Media } from "@/lib/proposals/content";
import { areaLine, grouped, itemCount, prettyDate, type Deliverables, type ServicePrice, type ServiceSection, type ServiceStory as Story } from "@/lib/service-view";

/**
 * "Your service" in the proposal's look (0084): the same dark stage,
 * drifting orange light, words that rise in as you scroll, pictures and
 * videos that open full screen, and icon tiles. It reads like a story:
 * what we do for them, then each area with what they get, then
 * everything on one page, then (only when switched on) what they pay.
 *
 * The client sees it in their portal; the team sees exactly the same
 * on the client's Package tab, with the price marked when it's hidden.
 */

const d = (n: number) => ({ ["--d" as string]: n }) as CSSProperties;

const GROUP_ICON: Record<string, IconName> = {
  "High Quality Visuals": "camera",
  "Ad Campaigns": "megaphone",
  "Influencer Marketing": "users",
  Website: "globe",
};

/**
 * Rises in when it scrolls into view. On the server, without
 * JavaScript, and with reduced motion, everything simply shows; once
 * the page is running, parts still below the screen wait until reached.
 */
function Reveal({ className, id, children, testid }: { className: string; id?: string; children: ReactNode; testid?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [wait, setWait] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Reduced motion: nothing waits, everything is simply there.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    setWait(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setWait(false);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section ref={ref} id={id} className={className} data-wait={wait ? "true" : undefined} data-testid={testid}>
      {children}
    </section>
  );
}

function Art({ icon, label }: { icon: IconName; label: string }) {
  return (
    <div className="yss-art" aria-hidden="true">
      <span className="yss-art-ring" />
      <span className="yss-art-icon">
        <PIcon name={icon} size={46} />
      </span>
      <span className="yss-art-label">{label}</span>
    </div>
  );
}

function Tick() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function ServiceStory({
  d: svc,
  story,
  price,
  audience,
  showPrice,
  who,
}: {
  d: Deliverables;
  story: Story;
  price: ServicePrice | null;
  audience: "client" | "team";
  showPrice: boolean;
  who: { business: string; firstName: string | null };
}) {
  const groups = grouped(svc);
  const count = itemCount(svc);
  const since = prettyDate(svc.startedOn);
  const [openTab, setOpenTab] = useState<string | null>(null);
  const mediaOf = (s: ServiceSection): Media[] => (s.media?.length ? s.media : story.parts[s.id]?.media ?? []);
  const lead = `here's everything we do for ${who.business || "you"}`;
  const greeting = who.firstName ? `${who.firstName}, ${lead}` : lead.charAt(0).toUpperCase() + lead.slice(1);
  // The team's preview draws a hidden price too, marked as hidden; the
  // client only ever gets one while it's switched on.
  const priceShown = audience === "team" ? !!price : !!price && showPrice;
  let n = 0;

  return (
    <div className="yss" data-testid="service-story" data-audience={audience}>
      <div className="yss-orb yss-orb-a" aria-hidden="true" />
      <div className="yss-orb yss-orb-b" aria-hidden="true" />

      <Reveal className="yss-open" testid="service-open">
        <p className="pp-kicker pp-in" style={d(0)}>
          {greeting}
        </p>
        <h2 className="yss-h1 pp-in" style={d(1)}>
          {svc.name}
        </h2>
        {svc.tagline && (
          <p className="pp-sub pp-in" style={d(2)}>
            {svc.tagline}
          </p>
        )}
        <ul className="yss-facts pp-in" style={d(3)}>
          {since && <li>Since {since}</li>}
          <li>
            <b>{svc.sections.length}</b> {svc.sections.length === 1 ? "area" : "areas"}
          </li>
          <li>
            <b>{count}</b> {count === 1 ? "thing" : "things"} we deliver
          </li>
        </ul>
        <div className="yss-areas">
          {svc.sections.map((s, i) => {
            const m = mediaOf(s)[0];
            return (
              <button key={s.id} type="button" className="yss-area-card pp-in" style={d(4 + Math.min(i, 8))} onClick={() => scrollTo(`yss-${s.id}`)} data-testid="service-area-card">
                <span className="pp-bundle-vis">
                  {m ? (
                    isVideo(m.url) ? (
                      <video src={m.url} autoPlay muted loop playsInline preload="metadata" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.url} alt="" loading="lazy" />
                    )
                  ) : (
                    <PIcon name={s.icon} size={18} />
                  )}
                </span>
                <span className="pp-bundle-text">
                  <b>{s.title}</b>
                  <i>{areaLine(s)}</i>
                </span>
                <span className="yss-area-go" aria-hidden="true">
                  ↓
                </span>
              </button>
            );
          })}
        </div>
      </Reveal>

      {groups.map((g) => {
        const ch = story.chapters[g.group];
        const icon = GROUP_ICON[g.group] ?? g.sections[0]?.icon ?? "spark";
        return (
          <div key={g.group} className="yss-group">
            {ch && (ch.title || ch.headlines.length || ch.media.length) ? (
              <Reveal className="yss-chapter" testid="service-chapter">
                <div className="yss-chapter-text">
                  <p className="pp-kicker pp-in" style={d(0)}>
                    {ch.kicker || g.group}
                  </p>
                  <h2 className="yss-h2 pp-in" style={d(1)}>
                    {ch.title || g.group}
                  </h2>
                  {ch.headlines.length > 0 && (
                    <ul className="pp-heads">
                      {ch.headlines.map((h, i) => (
                        <li key={i} className="pp-in" style={d(2 + i)}>
                          {h}
                        </li>
                      ))}
                    </ul>
                  )}
                  {ch.points.length > 0 && (
                    <div className="pp-points">
                      {ch.points.map((pt, i) => (
                        <span key={i} className="pp-point pp-in" style={d(3 + ch.headlines.length + i)}>
                          <PIcon name={pt.icon} size={18} />
                          {pt.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {ch.media.length > 0 ? (
                  <div className={`pp-mosaic pp-mosaic-${Math.min(ch.media.length, 6)}`}>
                    {ch.media.map((m, i) => (
                      <div key={i} className="pp-in" style={d(2 + i)}>
                        <MediaBox m={m} preview={false} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="pp-in" style={d(2)}>
                    <Art icon={icon} label={g.group} />
                  </div>
                )}
              </Reveal>
            ) : (
              <Reveal className="yss-divider">
                <span className="yss-divider-icon pp-in" style={d(0)}>
                  <PIcon name={icon} size={22} />
                </span>
                <h2 className="yss-h2 pp-in" style={d(1)}>
                  {g.group}
                </h2>
              </Reveal>
            )}

            {g.sections.map((s) => {
              n += 1;
              const part = story.parts[s.id];
              const media = mediaOf(s);
              return (
                <Reveal key={s.id} id={`yss-${s.id}`} className="yss-area" testid="service-area">
                  <div className="yss-area-top">
                    <div className="yss-area-text">
                      <p className="pp-kicker pp-in" style={d(0)}>
                        <span className="yss-num">{String(n).padStart(2, "0")}</span> {part?.kicker || g.group}
                      </p>
                      <h3 className="yss-h2 pp-in" style={d(1)}>
                        {s.title}
                      </h3>
                      {part?.headlines.map((h, i) => (
                        <p key={i} className="pp-sub pp-in" style={d(2 + i)}>
                          {h}
                        </p>
                      ))}
                    </div>
                    {media.length > 0 ? (
                      <div className={`pp-strip yss-strip-${Math.min(media.length, 4)}`}>
                        {media.slice(0, 4).map((m, i) => (
                          <div key={i} className="pp-in" style={d(2 + i)}>
                            <MediaBox m={m} preview={false} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="pp-in" style={d(2)}>
                        <Art icon={s.icon} label={s.title} />
                      </div>
                    )}
                  </div>

                  {part && part.points.length > 0 && (
                    <div className="pp-tiles">
                      {part.points.map((pt, i) => (
                        <span key={i} className="pp-tile pp-in" style={d(3 + i)}>
                          <span className="pp-tile-icon">
                            <PIcon name={pt.icon} size={24} />
                          </span>
                          {pt.label}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="yss-get pp-in" style={d(4)} data-testid="service-get">
                    <div className="yss-get-head">
                      <span>What you get</span>
                      <span>Part of {svc.name}</span>
                    </div>
                    <ul className="yss-lines">
                      {s.items.map((it) => (
                        <li key={it.id}>
                          <span className="yss-tick">
                            <Tick />
                          </span>
                          <span className="yss-line-text">
                            <b>
                              {it.tag === "extra" && <em>Added</em>}
                              {it.tag === "one-off" && <em className="yss-once">One-off</em>}
                              {it.label}
                            </b>
                            {it.detail && <small>{it.detail}</small>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {s.note && <p className="pp-note">{s.note}</p>}
                  </div>
                </Reveal>
              );
            })}
          </div>
        );
      })}

      <Reveal className="yss-summary" testid="service-summary">
        <p className="pp-kicker pp-in" style={d(0)}>
          {svc.name}
        </p>
        <h2 className="yss-h2 pp-in" style={d(1)}>
          Everything, on one page
        </h2>
        <p className="pp-sub pp-in" style={d(2)}>
          Tap an area to see what&rsquo;s in it.
        </p>
        <div className="pp-tabs">
          {groups.map((g, i) => {
            const m = g.sections.flatMap(mediaOf)[0] ?? story.chapters[g.group]?.media[0] ?? null;
            const open = openTab === g.group;
            const things = g.sections.reduce((a, s) => a + s.items.length, 0);
            return (
              <div key={g.group} className="pp-tab pp-in" data-open={open ? "true" : undefined} style={d(3 + i)}>
                <button type="button" className="pp-tab-head" aria-expanded={open} onClick={() => setOpenTab(open ? null : g.group)} data-testid="service-tab">
                  <span className="pp-tab-vis">
                    {m ? (
                      <MediaBox m={{ url: m.url, caption: "" }} preview={false} zoom={false} />
                    ) : (
                      <span className="pp-ph">
                        <PIcon name={GROUP_ICON[g.group] ?? g.sections[0]?.icon ?? "spark"} size={26} />
                      </span>
                    )}
                  </span>
                  <span className="pp-tab-label">
                    <i>{i + 1}.</i> {g.group}
                  </span>
                  <span className="pp-tab-price yss-tab-count">
                    {things} {things === 1 ? "thing" : "things"}
                  </span>
                </button>
                {open && (
                  <ul className="pp-tab-list">
                    {g.sections.map((s) => (
                      <li key={s.id}>
                        <span>{s.title}</span>
                        <b>{areaLine(s)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </Reveal>

      {priceShown && price && (
        <Reveal className="yss-price-wrap" testid="service-price">
          <div className={`yss-price pp-in${audience === "team" && !showPrice ? " is-hidden" : ""}`} style={d(0)}>
            {audience === "team" && (
              <span className={`yss-price-flag${showPrice ? " is-on" : ""}`} data-testid="service-price-flag">
                {showPrice ? "The client sees this" : "Hidden from client"}
              </span>
            )}
            <div className="pp-total-num">
              <span>{price.label}</span>
              <strong>{price.amount}</strong>
              {price.per && <small>{price.per}</small>}
            </div>
            {price.lines.length > 0 && (
              <div className="pp-adjust yss-price-lines">
                {price.lines.map((l, i) => (
                  <div key={i} className={`pp-adj-row${l.tone === "off" ? " is-off" : ""}`}>
                    <span>{l.label}</span>
                    {l.tone === "was" ? <s>{l.value}</s> : <b>{l.value}</b>}
                  </div>
                ))}
              </div>
            )}
            {price.notes.map((t, i) => (
              <p key={i} className="yss-price-note">
                {t}
              </p>
            ))}
          </div>
        </Reveal>
      )}

      {svc.note && (
        <Reveal className="yss-foot-wrap">
          <p className="yss-foot pp-in" style={d(0)}>
            {svc.note}
          </p>
        </Reveal>
      )}
    </div>
  );
}
