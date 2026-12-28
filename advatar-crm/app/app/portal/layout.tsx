import { early } from "@/lib/early";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PortalNav } from "@/components/PortalNav";
import { loadService } from "@/lib/client-service";
import { RealtimeRefresh } from "@/components/RealtimeRefresh";
import { ClientTour } from "@/components/portal/ClientTour";
import { headers } from "next/headers";
import { VIEW_AS_HEADER } from "@/lib/view-as";

// Phase 9: shared shell for every /app/portal/* page. Does the one
// check every portal page previously had to repeat on its own (Phase
// 2's known gap: a client-role signup not yet linked to a real
// `clients` row via profiles.client_id) in exactly one place, mounts
// the portal's own sub-nav, and sets up the live-update subscription
// that every page under this section benefits from.
//
// Each individual page (page.tsx, content/page.tsx, etc.) still
// re-fetches profile.client_id itself before querying anything —
// that's not wasted duplication, it's this codebase's existing
// convention (app/app/layout.tsx re-fetches `role` despite
// middleware.ts already having checked it) so that every
// page/layout's data access stands on its own regardless of where
// it's nested, the same way RLS itself doesn't trust the layer above
// it either.
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("client_id")
    .eq("id", user.id)
    .single();

  if (!profile?.client_id) {
    return (
      <main className="page page-xs">
        <p style={{ fontFamily: "var(--font-body)", color: "var(--text-3)" }}>
          Your account isn't linked to a project yet — check back once your team has set things up.
        </p>
      </main>
    );
  }

  const clientId = profile.client_id;

  // 0095: they opened their app. Never counted when we're only looking at it ourselves.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const opened = early(headers().get(VIEW_AS_HEADER) === null ? (supabase as any).rpc("app_opened") : Promise.resolve(null));
  // The rest of the menu's questions, asked at the same time.
  const seenSoon = early(supabase.from("profiles").select("tour_seen_at").eq("id", user.id).maybeSingle());
  const countsSoon = early(
    Promise.all([
      supabase.from("client_credentials").select("id", { count: "exact", head: true }).eq("client_id", clientId),
      supabase.from("invoices").select("id", { count: "exact", head: true }).eq("client_id", clientId),
      supabase.from("client_accounts").select("client_id", { count: "exact", head: true }).eq("client_id", clientId),
    ])
  );
  const serviceSoon = early(loadService(clientId, { forClient: true }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const salesSoon = early<{ data: unknown }>((supabase as any).rpc("my_sales"));

  // `messages` has no `client_id` column of its own, only `thread_id`
  // (Phase 3's schema) — one thread per client, enforced by
  // `message_threads.client_id` being `unique`. So "subscribe to
  // messages for this client_id" concretely means "subscribe to this
  // client's one thread". If the thread doesn't exist yet (no staff
  // member has opened Messages for this client at all), there's
  // nothing to filter on — the `messages` subscription is simply
  // omitted rather than passed an empty/unfiltered filter, since an
  // unfiltered `messages` channel would ask Realtime to evaluate RLS
  // against every row in the table on every change instead of none.
  const { data: thread } = await supabase.from("message_threads").select("id").eq("client_id", clientId).maybeSingle();

  // A new video used to open a full-screen dialog here. The pop-ups in
  // the corner (NotificationToasts, mounted in the app shell for every
  // role) now announce it instead and take the client straight to it.

  // Tabs for things this client actually has. A client with no saved
  // logins, or no invoices and no account note yet, gets no tab that
  // would open on an empty page. Each count may fail before its
  // migration runs, which reads as "nothing yet".
  // The welcome and tour, the first time this account ever signs in
  // (0048). Read on its own: before 0048 the column isn't there, and
  // then nothing is shown rather than showing it on every visit.
  const { data: seenRow, error: seenError } = await seenSoon;
  const firstVisit = !seenError && !(seenRow as { tour_seen_at?: string | null } | null)?.tour_seen_at;

  const [logins, invoices, account] = await countsSoon;
  const hidden: string[] = [];
  if (logins.error || !logins.count) hidden.push("/app/portal/logins");
  if ((invoices.error || !invoices.count) && (account.error || !account.count)) hidden.push("/app/portal/account");
  // "Your service" once the team has set it up (0080), or they paid a proposal.
  if (!(await serviceSoon).deliverables) hidden.push("/app/portal/service");
  if (!(await salesSoon).data) hidden.push("/app/portal/sales");

  await opened;

  return (
    <div>
      <RealtimeRefresh
        channelName={`portal:${clientId}`}
        subscriptions={[
          { table: "planners", filter: `client_id=eq.${clientId}` },
          { table: "documents", filter: `client_id=eq.${clientId}` },
          ...(thread ? [{ table: "messages", filter: `thread_id=eq.${thread.id}` }] : []),
        ]}
      />
      <PortalNav hidden={hidden} />
      {children}
      {/* In the CEO's "view their CRM" window the tour keeps the
          preview on every page it opens, and never uses up the
          client's own first look. */}
      <ClientTour autoStart={firstVisit} hidden={hidden} preview={headers().get(VIEW_AS_HEADER) !== null} />
    </div>
  );
}
