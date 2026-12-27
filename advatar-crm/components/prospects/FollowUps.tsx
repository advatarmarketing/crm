"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageBox } from "@/components/system/MessageBox";
import type { FollowUp } from "@/lib/sales/follow-ups";
import { shortDate } from "@/lib/system-format";

/** Every open proposal: whether they've opened it, and the next follow-up with its message ready (0090). */
export function FollowUps({ rows }: { rows: FollowUp[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length) return <p className="pd-empty">No open proposals. Once a link has been sent, its follow-ups show here.</p>;
  return (
    <ul className="fu">
      {rows.map((r) => {
        const n = r.next;
        return (
          <li key={r.dealId}>
            <div className="fu-top">
              <div>
                <Link href={`/app/prospects/deals/${r.dealId}`}>
                  <b>{r.business}</b>
                </Link>
                <span>
                  Sent {shortDate(r.sent)} · {r.accepted ? "accepted, waiting for payment" : r.finished ? `read to the end ${shortDate(r.finished)}` : r.opened ? `opened ${shortDate(r.opened)}` : "not opened yet"}
                </span>
              </div>
              <div className="fu-next">
                {n ? (
                  <>
                    <span className="sy-due" data-tone={n.late > 0 ? "late" : n.late === 0 ? "today" : "later"}>
                      {n.late > 0 ? `${n.late} day${n.late === 1 ? "" : "s"} late` : n.late === 0 ? "Today" : shortDate(`${n.due}T12:00:00Z`)}
                    </span>
                    {r.clientId && n.messageId ? (
                      <button type="button" className="btn" aria-expanded={open === r.dealId} onClick={() => setOpen(open === r.dealId ? null : r.dealId)}>
                        {n.title}
                      </button>
                    ) : (
                      <span>Follow up, day {n.day}</span>
                    )}
                  </>
                ) : (
                  <span>All four sent. Call them, or mark the deal as lost.</span>
                )}
              </div>
            </div>
            {!r.clientId && <p className="sl-hint">Not joined to a client in the CRM, so there&rsquo;s no ready message.</p>}
            {open === r.dealId && r.clientId && n?.messageId && <MessageBox key={n.messageId} clientId={r.clientId} messageId={n.messageId} stepId={null} onClose={() => setOpen(null)} />}
          </li>
        );
      })}
    </ul>
  );
}
