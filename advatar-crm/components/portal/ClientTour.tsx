"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { markTourSeenAction } from "@/app/app/portal/tour-actions";
import { withViewAs } from "@/lib/view-as";

/**
 * A first-login welcome, the guided tour of someone's pages, and the ⓘ
 * button that replays it. Clients get ClientTour (below); the sales and
 * videography teams get TeamTour, which feeds this the same way.
 *
 * Shown once per account: the layout reads profiles.tour_seen_at (0048)
 * and only then mounts this with `autoStart`. It's marked seen the
 * moment the welcome opens, so it never comes back on another device —
 * even if they close the tab halfway through.
 *
 * Mounted in a layout, which stays put while the person moves between
 * pages, so the tour carries on across page changes.
 */

/**
 * One stop on the tour. `path` may carry a query (e.g. ?tab=replier) to
 * open a particular tab. `selector` is a comma list: the first is waited
 * for, the rest are fallbacks.
 */
export type TourStep = {
  path: string;
  selector: string;
  title: string;
  body: string;
  /**
   * Shown in the card when the page has nothing of theirs on it yet
   * (the page marks its empty state with data-tour-empty), so the step
   * still shows what will be there instead of an empty screen.
   */
  example?: React.ReactNode;
};
type Step = TourStep;

export type WelcomeScreen = { lines: React.ReactNode[] };

export type TourDone = { title: string; body: React.ReactNode; firsts?: string[] };

const ALL_STEPS: Step[] = [
  {
    path: "/app/portal",
    selector: "[data-tour='home'], .stat-row, main",
    title: "Your dashboard",
    body: "Your home page. What’s happening this month, what needs you, and what’s coming up, all at a glance.",
  },
  {
    path: "/app/portal/videos",
    selector: "[data-tour='videos'], main",
    title: "Your videos",
    body: "Every video we make for you lands here, newest first. Press play to watch it, or tell us exactly what to change.",
    example: <ExVideos />,
  },
  {
    path: "/app/portal/calendar",
    selector: "[data-tour='calendar'], main",
    title: "Calendar",
    body: "Your shoot days (●) and the day each video goes out (▶), plus any calls. Tap a day to see what’s on it.",
    example: <ExCalendar />,
  },
  {
    path: "/app/portal/plan",
    selector: ".planner-doc, main",
    title: "Content Plan",
    body: "Your strategy. Start with the Overview for this month’s goals, then flick through the tabs for pillars, formats and your videos.",
    example: <ExPlan />,
  },
  {
    path: "/app/portal/content",
    selector: "[data-tour='hub-dashboard'], main",
    title: "Content Hub",
    body: "How your social media is performing: followers, views, likes, comments and your most popular videos, kept up to date by your team.",
    example: <ExHub />,
  },
  {
    path: "/app/portal/service",
    selector: ".ys, main",
    title: "Your service",
    body: "Everything we do for you, area by area: what’s in your package and how much of each, in one place.",
  },
  {
    path: "/app/portal/account",
    selector: "main .card, main",
    title: "Account",
    body: "Your invoices and account details, in one place.",
  },
  {
    path: "/app/portal/messages",
    selector: "[data-tour='messages'], main",
    title: "Messages",
    body: "Talk to the team directly. We’ll reply right here.",
    example: <ExMessages />,
  },
  {
    path: "/app/portal/uploads",
    selector: "[data-tour='files-grid'], main",
    title: "Files",
    body: "Assets, raw footage, invoices, proposals and contracts, each in its own section. Tap one to open it.",
    example: <ExFiles />,
  },
  {
    path: "/app/portal/logins",
    selector: "main .card, main",
    title: "Logins",
    body: "The social media logins we hold for you, kept securely.",
  },
  {
    path: "/app/portal/todo",
    selector: "[data-tour='todo'], .stat-row, main",
    title: "To-do",
    body: "Anything we need from you, so nothing holds your content up.",
    example: <ExTodo />,
  },
  {
    path: "/app/portal/notes",
    selector: "[data-tour='notes'], main",
    title: "Notes",
    body: "Jot down ideas and thoughts for your content whenever they come to you. Only you can read them.",
    example: <ExNotes />,
  },
];

/*
 * The examples: small, plainly made-up previews of what each page
 * holds, for when the real page has nothing on it yet.
 */
function ExVideos() {
  return (
    <div className="ct-ex-list">
      {[
        ["Video 3", "Ready to watch", true],
        ["Video 2", "Posted 2 Dec", false],
        ["Video 1", "Posted 28 Nov", false],
      ].map(([t, s, hot]) => (
        <div key={String(t)} className="ct-ex-row">
          <span className="ct-ex-thumb" aria-hidden="true">▶</span>
          <span className="ct-ex-grow">{t}</span>
          <span className={hot ? "ct-ex-pill is-hot" : "ct-ex-pill"}>{s}</span>
        </div>
      ))}
    </div>
  );
}
function ExCalendar() {
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  const marks: Record<number, string> = { 1: "●", 3: "▶", 5: "▶", 9: "▶", 12: "●", 13: "▶" };
  return (
    <div className="ct-ex-cal">
      {days.map((d, i) => (
        <span key={`h${i}`} className="ct-ex-cal-h">
          {d}
        </span>
      ))}
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className={marks[i] ? (marks[i] === "●" ? "ct-ex-day is-shoot" : "ct-ex-day is-post") : "ct-ex-day"}>
          {i + 1}
          {marks[i] && <b>{marks[i]}</b>}
        </span>
      ))}
    </div>
  );
}
function ExPlan() {
  return (
    <div className="ct-ex-tabs">
      {["Overview", "Videos", "Branding", "Pillars", "Format", "Timeline"].map((t, i) => (
        <span key={t} className={i === 0 ? "is-on" : undefined}>
          {t}
        </span>
      ))}
    </div>
  );
}
function ExHub() {
  return (
    <div className="ct-ex-stats">
      {[
        ["Followers", "2,418", "+312"],
        ["Views", "48.2k", "+21%"],
        ["Likes", "3,906", "+18%"],
      ].map(([l, v, d]) => (
        <span key={l}>
          <small>{l}</small>
          <b>{v}</b>
          <em>{d}</em>
        </span>
      ))}
    </div>
  );
}
function ExMessages() {
  return (
    <div className="ct-ex-chat">
      <span className="is-them">Hi! Video 3 is ready for you to watch 🎬</span>
      <span className="is-me">Love it, thank you!</span>
    </div>
  );
}
function ExFiles() {
  return (
    <div className="ct-ex-tabs">
      {["Assets", "Raw Footage", "Invoices", "Proposals", "Contracts"].map((t) => (
        <span key={t}>{t}</span>
      ))}
    </div>
  );
}
function ExTodo() {
  return (
    <div className="ct-ex-list">
      {["Send us your logo files", "Book your next shoot day"].map((t) => (
        <div key={t} className="ct-ex-row">
          <span className="ct-ex-box" aria-hidden="true" />
          <span className="ct-ex-grow">{t}</span>
        </div>
      ))}
    </div>
  );
}
function ExNotes() {
  return (
    <div className="ct-ex-list">
      <div className="ct-ex-row">
        <span className="ct-ex-grow">
          <b>Ideas for next month</b>
          <br />
          <small>Behind the scenes at our Friday event…</small>
        </span>
      </div>
    </div>
  );
}

const WELCOME: WelcomeScreen[] = [
  { lines: [<h1 key="a">Welcome to your marketing dashboard</h1>] },
  {
    lines: [
      <h2 key="a">Taking marketing seriously is the best decision you can make as a business, organisation or brand.</h2>,
      <p key="b">This lets you grow and scale while you focus on delivering your service. Leave the rest to us 🙂</p>,
    ],
  },
  {
    lines: [
      <h2 key="a">Over the last two years, we&rsquo;ve created campaigns and visuals for over 60 brands, so rest assured you&rsquo;re in safe hands 😊</h2>,
      <p key="b" className="ct-grey">
        Want to see our work? Check out our website at{" "}
        <a href="https://www.advatar.co.uk" target="_blank" rel="noopener noreferrer">
          www.advatar.co.uk
        </a>
      </p>,
    ],
  },
  {
    lines: [
      <h2 key="a">We&rsquo;re looking forward to strategising and creating even more results with you!</h2>,
      <p key="b">Let&rsquo;s get right into your app.</p>,
    ],
  },
];

type Mode = { kind: "idle" } | { kind: "welcome"; screen: number } | { kind: "tour"; step: number } | { kind: "done" } | { kind: "ask" };

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {back ? <path d="M19 12H5M11 6l-6 6 6 6" /> : <path d="M5 12h14M13 6l6 6-6 6" />}
    </svg>
  );
}

export function ClientTour({ autoStart, hidden = [], preview = false }: { autoStart: boolean; hidden?: string[]; preview?: boolean }) {
  const steps = useMemo(() => ALL_STEPS.filter((s) => !hidden.includes(s.path)), [hidden]);
  // In a "view their CRM" preview, the walkthrough only starts when it
  // was asked for ("Preview the walkthrough" adds ?tour=1); otherwise
  // the ⓘ button is there to play it. It never counts as the client's
  // own first look.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (preview && new URLSearchParams(window.location.search).get("tour") === "1") setAsked(true);
  }, [preview]);
  return (
    <GuidedTour
      autoStart={preview ? asked : autoStart}
      markSeen={!preview}
      preview={preview}
      steps={steps}
      welcome={WELCOME}
      home="/app/portal"
      done={{ title: "You’re all set", body: "That’s everything. You can replay this tour any time from the ⓘ button in the corner." }}
    />
  );
}

export function GuidedTour({
  autoStart,
  steps,
  welcome,
  home,
  done,
  markSeen = true,
  replayWelcome = false,
  showInfo = true,
  onClosed,
  preview = false,
}: {
  autoStart: boolean;
  steps: Step[];
  welcome: WelcomeScreen[];
  home: string;
  done: TourDone;
  /** False for a preview: the person watching isn't the one it's for. */
  markSeen?: boolean;
  /** The ⓘ button also offers the welcome message again. */
  replayWelcome?: boolean;
  /** False hides the ⓘ button (a preview has nothing to replay). */
  showInfo?: boolean;
  /** Called whenever it closes, finished or not. */
  onClosed?: () => void;
  /**
   * Running inside the CEO's "view their CRM" window. Every page the
   * tour opens has to keep ?_viewAs=1, or it loads as the viewer's own
   * CRM instead of the person being previewed (empty pages, or worse,
   * the viewer's own notes).
   */
  preview?: boolean;
}) {
  const [mode, setModeRaw] = useState<Mode>(autoStart ? { kind: "welcome", screen: 0 } : { kind: "idle" });
  const router = useRouter();
  const pathname = usePathname();
  const marked = useRef(false);
  const go = useCallback((p: string) => router.push(preview ? withViewAs(p) : p), [router, preview]);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const setMode = useCallback((m: Mode) => {
    setModeRaw(m);
    if (m.kind === "idle") closedRef.current?.();
  }, []);

  // A preview restarted from outside (autoStart flips back on).
  useEffect(() => {
    if (autoStart) setModeRaw((m) => (m.kind === "idle" || m.kind === "ask" ? { kind: "welcome", screen: 0 } : m));
  }, [autoStart]);

  // Seen as soon as it opens — once per account, on any device.
  useEffect(() => {
    if (autoStart && markSeen && !marked.current) {
      marked.current = true;
      markTourSeenAction().catch(() => undefined);
    }
  }, [autoStart, markSeen]);

  // Esc closes whatever is open.
  useEffect(() => {
    if (mode.kind === "idle") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMode({ kind: "idle" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode.kind, setMode]);

  // No scrolling the page behind the welcome.
  useEffect(() => {
    if (mode.kind !== "welcome" && mode.kind !== "done") return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [mode.kind]);

  const startTour = useCallback(() => setMode(steps.length ? { kind: "tour", step: 0 } : { kind: "done" }), [steps.length, setMode]);

  // Drawn straight into <body>. The app shell animates page changes
  // with a transform, and anything position:fixed inside a transformed
  // parent is pinned to that parent instead of the screen — which left
  // the welcome sitting below the menu rather than covering it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <>
      {mode.kind === "welcome" && (
        <Welcome
          screens={welcome}
          screen={mode.screen}
          onNext={() => (mode.screen < welcome.length - 1 ? setMode({ kind: "welcome", screen: mode.screen + 1 }) : startTour())}
          onSkip={() => setMode({ kind: "idle" })}
        />
      )}

      {mode.kind === "tour" && steps[mode.step] && (
        <Spotlight
          key={mode.step}
          step={steps[mode.step]}
          index={mode.step}
          total={steps.length}
          pathname={pathname}
          navigate={go}
          onBack={mode.step > 0 ? () => setMode({ kind: "tour", step: mode.step - 1 }) : null}
          onNext={() => (mode.step < steps.length - 1 ? setMode({ kind: "tour", step: mode.step + 1 }) : setMode({ kind: "done" }))}
          onClose={() => setMode({ kind: "idle" })}
        />
      )}

      {mode.kind === "done" && (
        <div className="ct-scrim ct-scrim-soft" role="dialog" aria-modal="true" aria-labelledby="ct-done-title">
          <div className="ct-done">
            <span className="ct-done-mark" aria-hidden="true">✓</span>
            <h2 id="ct-done-title">{done.title}</h2>
            <p>{done.body}</p>
            {done.firsts && done.firsts.length > 0 && (
              <ol className="ct-firsts">
                {done.firsts.map((f, i) => (
                  <li key={i}>
                    <span className="ct-firsts-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ol>
            )}
            <button
              type="button"
              className="ct-primary"
              autoFocus
              onClick={() => {
                setMode({ kind: "idle" });
                go(home);
              }}
            >
              Let&rsquo;s go
            </button>
          </div>
        </div>
      )}

      {/* The replay button. Hidden while the welcome or tour is open. */}
      {showInfo && (mode.kind === "idle" || mode.kind === "ask") && (
        <div className="ct-info-wrap">
          {mode.kind === "ask" && (
            <div className="ct-ask" role="dialog" aria-labelledby="ct-ask-q">
              <p id="ct-ask-q">Would you like to see the app tour again?</p>
              <div className="ct-ask-row">
                <button type="button" className="ct-primary ct-sm" autoFocus onClick={startTour}>
                  Yes, show me
                </button>
                {replayWelcome && (
                  <button type="button" className="ct-ghost ct-sm" onClick={() => setMode({ kind: "welcome", screen: 0 })}>
                    Welcome message
                  </button>
                )}
                <button type="button" className="ct-ghost ct-sm" onClick={() => setMode({ kind: "idle" })}>
                  No thanks
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            className="ct-info"
            aria-label="App tour"
            aria-expanded={mode.kind === "ask"}
            onClick={() => setMode(mode.kind === "ask" ? { kind: "idle" } : { kind: "ask" })}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M12 11v6" />
              <circle cx="12" cy="7.6" r="0.6" fill="currentColor" />
            </svg>
          </button>
        </div>
      )}
    </>,
    document.body
  );
}

function Welcome({ screens, screen, onNext, onSkip }: { screens: WelcomeScreen[]; screen: number; onNext: () => void; onSkip: () => void }) {
  const last = screen === screens.length - 1;
  return (
    <div className="ct-welcome" role="dialog" aria-modal="true" aria-label="Welcome">
      <div className="ct-orb ct-orb-a" aria-hidden="true" />
      <div className="ct-orb ct-orb-b" aria-hidden="true" />
      <button type="button" className="ct-skip" onClick={onSkip}>
        Skip
      </button>

      {/* Keyed by screen, so each one plays its entrance afresh. */}
      <div className="ct-screen" key={screen}>
        {screens[screen].lines.map((line, i) => (
          <div key={i} className="ct-line" style={{ animationDelay: `${180 + i * 420}ms` }}>
            {line}
          </div>
        ))}
      </div>

      <div className="ct-foot">
        <div className="ct-progress" aria-hidden="true">
          {screens.map((_, i) => (
            <span key={i} data-on={i <= screen ? "true" : undefined} />
          ))}
        </div>
        <button
          type="button"
          className="ct-next"
          onClick={onNext}
          aria-label={last ? "Start the tour" : "Next"}
          autoFocus
          style={{ animationDelay: `${500 + screens[screen].lines.length * 300}ms` }}
        >
          <Arrow />
        </button>
      </div>
    </div>
  );
}

type Box = { top: number; left: number; width: number; height: number };

/** Where the sticky menu bars at the top end, so nothing is lit up underneath them. */
function headBottom(): number {
  let bottom = 0;
  document.querySelectorAll<HTMLElement>(".glass-bar, header").forEach((el) => {
    const pos = getComputedStyle(el).position;
    const r = el.getBoundingClientRect();
    if ((pos === "sticky" || pos === "fixed") && r.top <= 1 && r.bottom > bottom && r.bottom < window.innerHeight / 3) bottom = r.bottom;
  });
  return bottom;
}

function Spotlight({
  step,
  index,
  total,
  pathname,
  navigate,
  onBack,
  onNext,
  onClose,
}: {
  step: Step;
  index: number;
  total: number;
  pathname: string | null;
  navigate: (p: string) => void;
  onBack: (() => void) | null;
  onNext: () => void;
  onClose: () => void;
}) {
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState(0);
  const target = useRef<Element | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [popH, setPopH] = useState(180);
  // Nothing of theirs on this page yet: show the example instead.
  const [blank, setBlank] = useState(false);

  // Take them to the page first. A path may carry a query that opens a
  // particular tab. Asked once per step: if the page sends them
  // somewhere else instead, the card still shows after a moment rather
  // than the tour pushing back and forth forever.
  const [base, query] = step.path.split("?");
  const [arrived, setArrived] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    const search = window.location.search;
    const here = pathname === base && (query ? query.split("&").every((q) => search.includes(q)) : !search.includes("section="));
    if (here) {
      setArrived(true);
      return;
    }
    if (!asked.current) {
      asked.current = true;
      navigate(step.path);
    }
    const t = window.setTimeout(() => setArrived(true), 3500);
    return () => window.clearTimeout(t);
  }, [pathname, base, query, step.path, navigate]);

  // Then find what to point at, once the page has drawn it.
  useEffect(() => {
    if (!arrived) return;
    let cancelled = false;
    let tries = 0;
    target.current = null;
    setBox(null);
    setBlank(false);
    const wanted = step.selector.split(",").map((x) => x.trim());
    const shown = (sel: string) => {
      const x = document.querySelector(sel) as HTMLElement | null;
      return x && x.offsetHeight > 0 ? x : null;
    };
    const find = () => {
      if (cancelled) return;
      // A page with nothing of theirs on it says so (data-tour-empty):
      // the card then shows the step's example, and points at the real
      // spot if there is one (an empty calendar is still a calendar),
      // else at the empty message.
      const empty = shown("main [data-tour-empty]");
      if (empty) setBlank(true);
      // The first choice is waited for (pages load their parts after
      // they appear); the fallbacks only after a few seconds.
      const el = shown(wanted[0]) ?? (empty && tries > 3 ? empty : null) ?? (tries > 30 ? wanted.slice(1).map(shown).find(Boolean) ?? null : null);
      if (el || tries > 40) {
        if (!el || (tries > 30 && !shown(wanted[0]))) setBlank(true);
        target.current = el ?? document.querySelector("main");
        // Clear of the sticky header and menu at the top.
        const head = headBottom();
        const y = (target.current?.getBoundingClientRect().top ?? 0) + window.scrollY - Math.max(head, 0) - 28;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        window.setTimeout(measure, 420);
        return;
      }
      tries++;
      window.setTimeout(find, 100);
    };
    const measure = () => {
      if (cancelled) return;
      // Nothing to point at (the page didn't draw): still show the card,
      // lighting up the whole screen, so the tour never gets stuck.
      if (!target.current) {
        setVw(window.innerWidth);
        setBox({ top: 8, left: 8, width: window.innerWidth - 16, height: window.innerHeight - 16 });
        return;
      }
      const r = target.current.getBoundingClientRect();
      const pad = 10;
      // A whole page is taller than the screen: light up what's in view.
      const head = headBottom();
      const top = Math.max(r.top - pad, Math.max(head, 0) + 6, 4);
      const bottom = Math.min(r.bottom + pad, window.innerHeight - 12);
      setVw(window.innerWidth);
      setBox({
        top,
        left: Math.max(r.left - pad, 8),
        width: Math.min(r.width + pad * 2, window.innerWidth - 16),
        height: Math.max(bottom - top, 60),
      });
    };
    find();
    const onMove = () => measure();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, { passive: true });
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove);
    };
  }, [arrived, step.selector]);

  useLayoutEffect(() => {
    if (pop.current) setPopH(pop.current.offsetHeight);
  }, [box, blank]);

  // Arrow keys and Enter move through the tour.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onNext();
      else if (e.key === "ArrowLeft" && onBack) onBack();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onBack]);

  // Next to the spotlight, with a small arrow pointing at it: below it
  // if there's room, else above. When the lit-up part fills the screen,
  // the card sits in the bottom-right corner instead. On a phone it's a
  // sheet along the bottom.
  const phone = vw > 0 && vw < 640;
  let style: React.CSSProperties = {};
  let side: "below" | "above" | "corner" = "corner";
  let caretX = 0;
  if (box && !phone) {
    const width = 360;
    const left = Math.min(Math.max(box.left, 16), vw - width - 16);
    const below = box.top + box.height + 16;
    const above = box.top - popH - 16;
    if (below + popH < window.innerHeight - 8) {
      side = "below";
      style = { top: below, left, width };
    } else if (above > 8) {
      side = "above";
      style = { top: above, left, width };
    } else {
      style = { top: window.innerHeight - popH - 24, left: vw - width - 24, width };
    }
    caretX = Math.min(Math.max(box.left + Math.min(box.width / 2, 80) - left, 24), width - 24);
  }
  const pct = Math.round(((index + 1) / total) * 100);

  return (
    <div className="ct-tour" role="dialog" aria-modal="true" aria-labelledby="ct-step-title">
      {/* Darkens everything except the spotlit area. Clicks on the dark
          part are swallowed so the page isn't used mid-step. */}
      <div className="ct-block" onClick={(e) => e.stopPropagation()} />
      {box ? (
        <>
          <div className="ct-hole" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
          <div className="ct-ring" aria-hidden="true" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
        </>
      ) : (
        <div className="ct-hole ct-hole-wait" />
      )}

      <div ref={pop} className={phone ? "ct-pop ct-pop-sheet" : "ct-pop"} style={style} data-ready={box ? "true" : undefined} data-side={phone ? undefined : side}>
        {!phone && side !== "corner" && <span className="ct-caret" aria-hidden="true" style={{ left: caretX }} />}
        <div className="ct-pop-top">
          <span className="ct-count">
            Step {index + 1} of {total}
          </span>
          <button type="button" className="ct-x" onClick={onClose} aria-label="End the tour">
            ×
          </button>
        </div>
        <div className="ct-bar" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label="Tour progress">
          <span style={{ width: `${pct}%` }} />
        </div>
        <h3 id="ct-step-title">{step.title}</h3>
        <p>{step.body}</p>
        {blank && step.example && (
          <div className="ct-ex">
            <span className="ct-ex-label">Example · yours will show here</span>
            {step.example}
          </div>
        )}
        <div className="ct-pop-row">
          {onBack ? (
            <button type="button" className="ct-ghost ct-sm" onClick={onBack}>
              <Arrow back /> Back
            </button>
          ) : (
            <button type="button" className="ct-link" onClick={onClose}>
              Skip tour
            </button>
          )}
          <button type="button" className="ct-go" onClick={onNext} autoFocus>
            <span>{index === total - 1 ? "Finish" : "Next"}</span>
            <Arrow />
          </button>
        </div>
      </div>
    </div>
  );
}
