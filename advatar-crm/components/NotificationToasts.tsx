"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { AppNotification } from "@/components/NotificationBell";
import { OPENED } from "@/components/alerts/AlertSync";

/**
 * New notifications as a big pop-up in the middle of the screen: the
 * page dims, and a card says what happened with one big button to go
 * straight to it. It stays until it's answered: Open (go there, and
 * it's read), Later (it waits in the bell) or, with several waiting,
 * Next and Dismiss all. While one is showing in a background tab, the
 * tab's title flashes.
 *
 * What pops up:
 *   - on arrival, anything unread from the last three days that has not
 *     popped up on this device before (so logging in shows what came
 *     in while you were away);
 *   - anything new while the app is open, live where Supabase Realtime
 *     carries the table (0043 adds it), and otherwise within a minute,
 *     because this also checks quietly in the background.
 *
 * `from`: nothing created before this pops up (a client's first sign-in:
 * what happened before they ever logged in waits in the bell instead).
 *
 * The bell keeps the full list; this is the nudge, not the record.
 */

const SEEN_KEY = "toasts.seen";
const RECENT_DAYS = 3;
const POLL_MS = 60_000;
/** On arrival after a long time away, the newest this many; the bell has the rest. */
const MAX_QUEUE = 8;

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function writeSeen(seen: Set<string>) {
  try {
    // Only the newest few hundred: enough to never repeat one, not
    // enough to grow forever.
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-300)));
  } catch {
    /* storage blocked: pop-ups may repeat on the next visit, nothing worse */
  }
}

type Look = { label: string; icon: string; tone: string; action: string };

/** What each kind of notification is called, its picture and colour, and its button. */
function lookFor(kind: string): Look {
  if (kind === "website_enquiry") return { label: "New enquiry", icon: "✉️", tone: "orange", action: "See the enquiry" };
  if (kind === "proposal") return { label: "Proposal", icon: "📄", tone: "orange", action: "Open the deal" };
  if (kind === "upload_new_version" || kind === "asset_added") return { label: "New upload", icon: "🎬", tone: "violet", action: "Watch it" };
  if (kind === "upload_new_version_client" || kind === "upload_shared" || kind === "submission_shared")
    return { label: "Ready to watch", icon: "🎬", tone: "violet", action: "Watch it" };
  if (kind === "client_decision") return { label: "Client verdict", icon: "✅", tone: "green", action: "See what they said" };
  if (kind === "upload_feedback" || kind === "upload_client_feedback") return { label: "New feedback", icon: "💬", tone: "blue", action: "Read it" };
  if (kind.startsWith("message")) return { label: "New message", icon: "💬", tone: "blue", action: "Read it" };
  if (kind === "task_assigned") return { label: "New task for you", icon: "📌", tone: "red", action: "See the task" };
  if (kind === "task_updated" || kind === "task_deadline_changed") return { label: "Task changed", icon: "📌", tone: "red", action: "See the task" };
  if (kind === "client_assigned" || kind === "client_created") return { label: "New client", icon: "🤝", tone: "green", action: "Open the client" };
  if (kind === "meeting") return { label: "Recorded call", icon: "🎙️", tone: "orange", action: "Open it" };
  if (kind === "training") return { label: "Sales training", icon: "🎓", tone: "green", action: "Open it" };
  if (kind === "enquiry_waiting") return { label: "Still waiting", icon: "✉️", tone: "red", action: "See the enquiry" };
  if (kind === "meeting_soon") return { label: "Starting soon", icon: "📞", tone: "blue", action: "Open it" };
  if (kind.startsWith("shoot_")) return { label: "Shoot", icon: "🎥", tone: "violet", action: "Open the calendar" };
  if (kind === "step_late" || kind === "steps_today") return { label: "Your steps", icon: "📌", tone: "red", action: "See them" };
  if (kind === "videos_due" || kind === "running_low") return { label: "Videos", icon: "🎬", tone: "violet", action: "See them" };
  if (kind === "video_approved") return { label: "Approved", icon: "✅", tone: "green", action: "Open it" };
  if (kind === "video_live") return { label: "It's live", icon: "🎬", tone: "green", action: "See it" };
  if (kind === "report_ready") return { label: "Your report", icon: "📈", tone: "blue", action: "Read it" };
  if (kind === "journey") return { label: "Your Journey", icon: "🎓", tone: "green", action: "Open it" };
  if (kind === "morning") return { label: "Today", icon: "☀️", tone: "orange", action: "Open it" };
  if (kind === "invoice_paid") return { label: "Payment received", icon: "💷", tone: "green", action: "Open it" };
  return { label: "New notification", icon: "🔔", tone: "orange", action: "Open it" };
}

export function NotificationToasts({ userId, from = null }: { userId: string; from?: string | null }) {
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const [queue, setQueue] = useState<AppNotification[]>([]);
  const seen = useRef<Set<string>>(new Set());
  const openBtn = useRef<HTMLButtonElement>(null);

  const push = useCallback((items: AppNotification[]) => {
    const fresh = items.filter((n) => !n.read && !seen.current.has(n.id) && (!from || (n.created_at ?? "") >= from));
    if (fresh.length === 0) return;
    for (const n of fresh) seen.current.add(n.id);
    writeSeen(seen.current);
    // Newest first; on a busy return, the newest few.
    setQueue((prev) => {
      const ids = new Set(prev.map((p) => p.id));
      const next = [...fresh.filter((n) => !ids.has(n.id)), ...prev];
      next.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
      return next.slice(0, MAX_QUEUE);
    });
    try {
      navigator.vibrate?.(120);
    } catch {
      /* not on this device */
    }
  }, [from]);

  const check = useCallback(async () => {
    const recent = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
    const since = from && from > recent ? from : recent;
    const { data } = await supabase
      .from("notifications")
      .select("id, kind, title, body, href, read, created_at")
      .eq("read", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_QUEUE);
    if (data) push(data as AppNotification[]);
  }, [supabase, push]);

  useEffect(() => {
    seen.current = readSeen();
    // A moment after the page settles, so it arrives on a page the
    // person can already see rather than during the paint.
    const first = setTimeout(check, 700);
    const poll = setInterval(check, POLL_MS);
    const channel = supabase
      .channel(`toasts:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: { new: AppNotification }) => push([payload.new])
      )
      .subscribe();
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, check, push]);

  // Never over the script while someone is on a call, or on a proposal that's being
  // shown to a client, a practice call, or while
  // they're already in Messages. They wait, and pop up on the next page.
  const quiet = /^\/app\/clients\/[^/]+\/call$|^\/app\/prospects\/proposals\/[^/]+\/preview$|^\/app\/journey\/sales\/practice\/|^\/app\/(portal\/)?messages$|^\/app\/open/.test(usePathname() ?? "");
  const current = quiet ? null : queue[0] ?? null;

  // Keyboard: Escape is Later. Focus lands on the big button.
  useEffect(() => {
    if (!current) return;
    openBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQueue((q) => q.slice(1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);

  // A background tab flashes its title while one is waiting.
  useEffect(() => {
    if (!current) return;
    const original = document.title;
    let on = false;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        document.title = original;
        return;
      }
      on = !on;
      document.title = on ? `🔔 ${lookFor(current.kind).label}` : original;
    }, 1200);
    return () => {
      window.clearInterval(timer);
      document.title = original;
    };
  }, [current]);

  if (!current) return null;
  const look = lookFor(current.kind);
  const more = queue.length - 1;

  async function open(n: AppNotification) {
    setQueue((q) => q.filter((x) => x.id !== n.id));
    await supabase.from("notifications").update({ read: true }).eq("id", n.id);
    window.dispatchEvent(new Event(OPENED));
    if (n.href) router.push(n.href);
    router.refresh();
  }

  return (
    <div className="npop-backdrop" onClick={(e) => e.target === e.currentTarget && setQueue((q) => q.slice(1))}>
      <div key={current.id} className={`npop npop--${look.tone}`} role="alertdialog" aria-modal="true" aria-labelledby="npop-title" aria-describedby="npop-body">
        <button type="button" className="npop-close" aria-label="Later" onClick={() => setQueue((q) => q.slice(1))}>
          ×
        </button>
        <div className="npop-icon" aria-hidden="true">
          <span>{look.icon}</span>
        </div>
        <p className="npop-label">
          {look.label}
          {more > 0 && <span className="npop-count"> · 1 of {queue.length}</span>}
        </p>
        <h2 id="npop-title" className="npop-title">
          {current.title}
        </h2>
        {current.body && (
          <p id="npop-body" className="npop-body">
            {current.body}
          </p>
        )}
        <div className="npop-actions">
          {current.href ? (
            <button ref={openBtn} type="button" className="npop-open" onClick={() => open(current)}>
              {look.action} →
            </button>
          ) : (
            <button ref={openBtn} type="button" className="npop-open" onClick={() => open(current)}>
              Got it
            </button>
          )}
          <button type="button" className="npop-later" onClick={() => setQueue((q) => q.slice(1))}>
            {more > 0 ? "Next" : "Later"}
          </button>
        </div>
        {more > 0 && (
          <button type="button" className="npop-all" onClick={() => setQueue([])}>
            Dismiss all {queue.length} (they stay in the bell)
          </button>
        )}
      </div>
    </div>
  );
}
