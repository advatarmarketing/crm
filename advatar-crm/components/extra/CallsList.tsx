"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { cash, whenWords, type CallRow } from "@/lib/extra/types";

const DO: Record<CallRow["next_how"], string> = { call: "Call", message: "Message", booked: "Booked in" };

/** Calls to make (0096), in the order to do them. New leads are always first. */
export function CallsList({ rows, now, many }: { rows: CallRow[]; now: number; /** They call for more than one client. */ many: boolean }) {
  const router = useRouter();
  // Leads come in while the page is open, and a new one can't wait.
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 45000);
    return () => clearInterval(t);
  }, [router]);
  const open = rows.filter((r) => r.next_at);
  const fresh = (r: CallRow) => r.tries === 0 && r.status === "new";
  // A brand new lead can't wait: its time is the latest we should call, not when to start.
  const at = (r: CallRow) => (fresh(r) && whenWords(r.next_at!, now).tone === "today" && Date.parse(r.next_at!) - now < 6 * 60000 ? "now" : whenWords(r.next_at!, now).tone);
  const ready = open.filter((r) => at(r) === "now").sort((a, b) => Number(fresh(b)) - Number(fresh(a)) || (fresh(a) ? b.lead_at.localeCompare(a.lead_at) : a.next_at!.localeCompare(b.next_at!)));
  const groups = [
    { title: "Do now", list: ready },
    { title: "Later today", list: open.filter((r) => at(r) === "today") },
    { title: "Coming up", list: open.filter((r) => at(r) === "later") },
  ];
  const done = rows.filter((r) => !r.next_at).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="xs">
      {!open.length && <p className="access-note">Nobody to call right now. New leads show up here by themselves.</p>}
      {groups.map(
        (g) =>
          g.list.length > 0 && (
            <section key={g.title} aria-label={g.title}>
              <h2 className="xs-h">
                {g.title} <span className="sl-hint">{g.list.length}</span>
              </h2>
              <ul className="xs-calls">
                {g.list.map((r) => {
                  const w = whenWords(r.next_at!, now);
                  return (
                    <li key={r.id}>
                      <Link href={`/app/calls/${r.id}`} data-tone={at(r)}>
                        <span className="xs-call-top">
                          <strong>{r.name ?? "No name"}</strong>
                          {fresh(r) ? <span className="pill pill-warn">New lead</span> : r.status === "booked" && <span className="pill pill-violet">Booked</span>}
                        </span>
                        <span className="xs-call-do">
                          {r.next_how === "call" && !r.phone ? "Message (no number)" : DO[r.next_how]} {fresh(r) && w.tone === "today" ? w.words.replace("Today", "by") : `· ${w.words}`}
                        </span>
                        <span className="xs-call-ask">
                          {[many && r.client, r.asked].filter(Boolean).join(" · ") || "No message"}
                          {r.tries > 0 && ` · tried ${r.tries} time${r.tries === 1 ? "" : "s"}`}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )
      )}
      {done.length > 0 && (
        <details className="xs-more">
          <summary>Finished in the last 30 days ({done.length})</summary>
          <ul className="xs-calls">
            {done.slice(0, 100).map((r) => (
              <li key={r.id}>
                <Link href={`/app/calls/${r.id}`}>
                  <span className="xs-call-top">
                    <strong>{r.name ?? "No name"}</strong>
                    <span className={r.status === "won" ? "pill pill-ok" : "pill"}>{r.status === "won" ? `Joined${r.value ? `, ${cash(Number(r.value), r.currency)}` : ""}` : r.lost_why ?? (r.status === "lost" ? "Not for them" : "No more tries")}</span>
                  </span>
                  {many && <span className="xs-call-ask">{r.client}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
