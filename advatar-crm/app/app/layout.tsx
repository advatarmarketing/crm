import { PageLoading } from "@/components/PageLoading";
import { Suspense, type ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppNav } from "@/components/AppNav";
import { ScrollReveal } from "@/components/ScrollReveal";
import { loadMyAccess } from "@/lib/team-access";
import { mySalesClients } from "@/lib/extra/load";
import { early } from "@/lib/early";
import { PreviewNavigation } from "@/components/PreviewNavigation";
import { NotificationToasts } from "@/components/NotificationToasts";
import { AlertSync } from "@/components/alerts/AlertSync";
import { SwitchOnPrompt } from "@/components/alerts/SwitchOn";
import { TeamTour } from "@/components/TeamTour";
import { internalClientIds } from "@/lib/internal-clients";
import type { TeamTourKind } from "@/lib/team-tour";
import { TalkButton } from "@/components/voice/TalkButton";
import { HOME_BY_ROLE, VIEW_AS_HEADER } from "@/lib/view-as";
import type { AppNotification } from "@/components/NotificationBell";
import type { ProfileRole } from "@/lib/supabase/types";

// Shared shell for everything under /app/*. middleware.ts has already
// confirmed there's a session and that this role is allowed on
// whatever path was requested by the time this layout runs — this
// only re-fetches the role to decide what the nav shows, which is
// presentation, not a second enforcement layer.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

  if (!profile?.role) {
    redirect("/login");
  }

  // The bell's first page of notifications, fetched here so it paints
  // filled in rather than empty-then-populated. RLS on `notifications`
  // (0025) returns your own rows only, so there is nothing to filter.
  // A missing table (0025 not run yet) comes back as an error, not a
  // throw — the bell then simply renders empty.
  //
  // Everything this frame needs is asked for at once: it runs before
  // every page, so each wait here is a wait everywhere.
  //
  // The preview header is set by middleware only, and only on a verified
  // request. By this point `supabase` is already the other person's
  // client, so their role, nav and notifications are genuinely theirs.
  const isPreview = headers().get(VIEW_AS_HEADER) !== null;
  const myRole = profile.role as ProfileRole;
  const teamTour = myRole === "videographer" || myRole === "staff";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const soon = {
    // They opened the app themselves. Never counted when somebody else is only looking at it.
    opened: early(isPreview ? Promise.resolve(null) : db.rpc("app_opened")),
    seen: early(myRole === "client" ? db.from("profiles").select("tour_seen_at").eq("id", user.id).maybeSingle() : Promise.resolve(null)),
    alerts: early(db.from("alert_settings").select("user_id").limit(1)),
    voice: early(!isPreview && myRole === "ceo" ? db.from("voice_runs").select("id").limit(1) : Promise.resolve({ error: true })),
    access: early(loadMyAccess(supabase, user.id, myRole)),
    calls: early(["ceo", "operations_manager", "staff"].includes(myRole) ? mySalesClients(supabase) : Promise.resolve([])),
    tour: early(!isPreview && (teamTour || myRole === "ceo" || myRole === "operations_manager") ? loadTourBits(supabase, user.id, teamTour) : Promise.resolve(null)),
  };
  const { data: notifications } = await supabase
    .from("notifications")
    .select("id, kind, title, body, href, read, created_at")
    .order("created_at", { ascending: false })
    .limit(20);

  // A client is never greeted with pop-ups about things that happened
  // before they first signed in (videos shared while their login was
  // being set up, say): those wait in the bell. Their first visit is
  // when the welcome tour first opened (0048's tour_seen_at); on that
  // very first visit it's now. Read on its own, so a database without
  // the column keeps the old behaviour.
  let popupsFrom: string | null = null;
  let toured = false;
  if ((profile as { role?: string }).role === "client") {
    const { data: seenRow, error: seenError } = (await soon.seen) as { data: unknown; error: unknown };
    if (!seenError) popupsFrom = (seenRow as { tour_seen_at?: string | null } | null)?.tour_seen_at ?? new Date().toISOString();
    toured = Boolean((seenRow as { tour_seen_at?: string | null } | null)?.tour_seen_at);
  }

  // Phone alerts: offered once 0092 has been run.
  const alertsReady = !((await soon.alerts) as { error: unknown }).error;

  // The microphone, for the CEO, once 0098 has been run.
  const talks = !isPreview && myRole === "ceo" && !((await soon.voice) as { error: unknown }).error;

  // Staff whose Logins switch is off (0044) have nothing behind Passwords.
  const access = await soon.access;
  const hiddenLinks = access.logins ? [] : ["/app/passwords"];
  // "Calls to make" (0096) is only there for people who call a client's leads.
  if (["ceo", "operations_manager", "staff"].includes((profile as { role: string }).role) && !(await soon.calls).length) hiddenLinks.push("/app/calls");

  // The team walkthrough (welcome + tour). Sales and videographers get
  // their own once; the CEO and operations can preview either. Not
  // inside a "view their CRM" preview: that window can't save anything,
  // and the walkthrough isn't the viewer's to use up.
  const role = profile.role as ProfileRole;
  const tourKind: TeamTourKind | null = role === "videographer" ? "videography" : role === "staff" ? "sales" : null;
  const showsTour = !isPreview && (tourKind !== null || role === "ceo" || role === "operations_manager");
  const tour = showsTour ? await soon.tour : null;

  await soon.opened;

  return (
    <div style={{ minHeight: "100vh" }}>
      <ScrollReveal />
      <PageLoading />
      {isPreview && <PreviewNavigation />}
      <AppNav role={profile.role as ProfileRole} notifications={(notifications ?? []) as AppNotification[]} hidden={hiddenLinks} />
      {/* Not while previewing somebody else's login: their toasts are
          not yours to dismiss. */}
      {!isPreview && <NotificationToasts userId={user.id} from={popupsFrom} />}
      {!isPreview && <AlertSync userId={user.id} />}
      {/* Not on a client's very first visit: the welcome comes first. */}
      {!isPreview && alertsReady && !(role === "client" && !toured) && <SwitchOnPrompt home={HOME_BY_ROLE[role]} client={role === "client"} />}
      {children}
      {talks && <TalkButton />}
      {tour && (
        <Suspense fallback={null}>
          <TeamTour kind={tourKind} autoStart={tour.firstVisit} clientId={tour.clientId} hidden={hiddenLinks} replier={tour.replier} />
        </Suspense>
      )}
    </div>
  );
}

/**
 * What the team walkthrough needs: whether this is their first visit
 * (0048's tour_seen_at, shared with the client tour), one of their
 * clients so it can open a real client page, and whether they have the
 * Professional Replier (0056). Each part fails quietly to "no": before
 * 0048, nobody is shown it rather than everyone on every visit.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadTourBits(supabase: any, userId: string, ownTour: boolean) {
  const [seen, clients, replier, internal] = await Promise.all([
    ownTour ? supabase.from("profiles").select("tour_seen_at").eq("id", userId).maybeSingle() : Promise.resolve({ data: null, error: true }),
    supabase.from("clients").select("id").order("created_at", { ascending: false }).limit(20),
    ownTour ? supabase.rpc("can_use_replier") : Promise.resolve({ data: true, error: null }),
    internalClientIds(supabase).catch(() => new Set<string>()),
  ]);
  const firstVisit = ownTour && !seen.error && !(seen.data as { tour_seen_at?: string | null } | null)?.tour_seen_at;
  const clientId = ((clients.data ?? []) as { id: string }[]).find((c) => !internal.has(c.id))?.id ?? null;
  return { firstVisit, clientId, replier: !replier.error && Boolean(replier.data) };
}
