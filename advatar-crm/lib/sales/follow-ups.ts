import { addDays } from "@/lib/videos";

/** Every open proposal and its next follow-up (0090): 1, 3, 7 and 14 days after it was sent. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const DAYS = [
  { day: 1, key: "m11" },
  { day: 3, key: "m12" },
  { day: 7, key: "m13" },
  { day: 14, key: "m14" },
];

export interface FollowUp {
  dealId: string;
  proposalId: string;
  business: string;
  contact: string | null;
  clientId: string | null;
  sent: string;
  opened: string | null;
  finished: string | null;
  accepted: boolean;
  /** Null once all four have gone. */
  next: { day: number; due: string; late: number; messageId: string | null; title: string | null } | null;
}

const london = (d: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(d));

export async function loadFollowUps(supabase: Db, now = Date.now()): Promise<FollowUp[]> {
  const [deals, messages] = await Promise.all([
    supabase
      .from("proposal_deals")
      .select("id, business_name, contact_name, client_id, proposals!inner(id, version, status, sent_at, first_opened_at, finished_at)")
      .eq("status", "open")
      .in("proposals.status", ["sent", "awaiting_payment", "awaiting_cash"])
      .limit(300),
    supabase.from("system_messages").select("id, key, title").in("key", DAYS.map((d) => d.key)).eq("active", true),
  ]);
  const rows = ((deals.data ?? []) as Db[]).map((d) => ({ d, p: [...d.proposals].sort((a: Db, b: Db) => b.version - a.version)[0] })).filter((x) => x.p?.sent_at);
  if (!rows.length) return [];
  const byKey = new Map(((messages.data ?? []) as { id: string; key: string; title: string }[]).map((m) => [m.key, m]));
  const ids = rows.map((x) => x.d.client_id).filter(Boolean);
  const { data: sent } = byKey.size && ids.length ? await supabase.from("client_messages").select("client_id, message_id, sent_at").in("client_id", ids).in("message_id", [...byKey.values()].map((m) => m.id)) : { data: [] };
  const today = london(now);
  return rows
    .map(({ d, p }): FollowUp => {
      const day0 = london(p.sent_at);
      const gone = new Set(((sent ?? []) as Db[]).filter((s) => s.client_id === d.client_id && s.sent_at >= p.sent_at).map((s) => s.message_id));
      // A later one sent means the earlier ones are behind us.
      const lastGone = DAYS.reduce((a, x, i) => (byKey.get(x.key) && gone.has(byKey.get(x.key)!.id) ? i : a), -1);
      // Without the record of what was sent (no client joined to it), go by the date.
      const passed = d.client_id ? lastGone : DAYS.reduce((a, x, i) => (addDays(day0, x.day) < today ? i : a), -1);
      const n = DAYS[passed + 1];
      const m = n ? byKey.get(n.key) : null;
      const due = n ? addDays(day0, n.day) : null;
      return {
        dealId: d.id,
        proposalId: p.id,
        business: d.business_name,
        contact: d.contact_name,
        clientId: d.client_id,
        sent: p.sent_at,
        opened: p.first_opened_at,
        finished: p.finished_at,
        accepted: p.status !== "sent",
        next: n && due ? { day: n.day, due, late: Math.round((Date.parse(today) - Date.parse(due)) / 86400000), messageId: m?.id ?? null, title: m?.title ?? null } : null,
      };
    })
    .sort((a, b) => (a.next?.due ?? "9999").localeCompare(b.next?.due ?? "9999"));
}
