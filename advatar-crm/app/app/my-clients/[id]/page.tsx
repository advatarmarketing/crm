import { roleWord, stampUK } from "@/lib/format";
import { plain } from "@/lib/plain-error";
import { WelcomePanel } from "@/components/welcome/WelcomePanel";
import { DeliveredCard } from "@/components/welcome/DeliveredCard";
import { loadWelcome } from "@/lib/welcome/load";
import { loadDelivered } from "@/lib/delivered";
import { loadVariety } from "@/lib/variety";
import { todayKey } from "@/lib/videos";
import { StepsTab } from "@/components/system/StepsTab";
import { loadClientSystem } from "@/lib/system";
import { HappyPanel } from "@/components/happy/HappyPanel";
import { loadHappy } from "@/lib/happy/load";
import { ClientWorkDashboard } from "@/components/clientwork/ClientWorkDashboard";
import { ScriptsPanel } from "@/components/clientwork/ScriptsPanel";
import { loadClientWork } from "@/lib/client-work";
import { loadScripts } from "@/lib/scripts";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { VIEW_AS_HEADER } from "@/lib/view-as";
import { createClient } from "@/lib/supabase/server";
import { PlannerDocument } from "@/components/PlannerDocument";
import { VideoSchedule } from "@/components/videos/VideoSchedule";
import { BrandKitPanel } from "@/components/BrandKitPanel";
// emptyBrandKit from the plain module, NOT from BrandKitPanel: this is
// a server component, and calling a function imported from a
// "use client" module here throws and takes the page down. That was
// the bug — see lib/brand-kit.ts.
import { emptyBrandKit, type BrandKit } from "@/lib/brand-kit";
import { ClientTeamThread, type TeamMessage } from "@/components/ClientTeamThread";
import { SectionBoundary } from "@/components/SectionBoundary";
import { loadNamesById } from "@/lib/people";
import { loadVideographerShare } from "@/lib/team-access";

export const dynamic = "force-dynamic";

/**
 * Six queries, and any one of them failing used to take the whole page
 * with it — `Promise.all` rejects as a group, and the result was the
 * bare "Application error: a server-side exception has occurred"
 * screen with nothing on it but a digest.
 *
 * Each query is settled on its own now. A failure costs its own
 * section and says so by name; the rest of the page still renders.
 * That matters most for the parts of this page that depend on
 * migrations (`client_brand_kits` and `client_team_messages` arrived
 * in 0020) — on a database that is behind the code, a videographer
 * should still be able to read the plan (never the documents — 0043).
 *
 * Settling the queries was only half of it. A panel that RENDERS
 * badly — a null where it assumed a list, a planner saved in an older
 * shape — throws straight past all of this and out to the route's
 * error boundary, which is how a videographer opening a client still
 * got "that page didn't load" with every query having succeeded. So
 * each panel below is wrapped in `Panel`: a panel that throws now
 * costs that panel, names itself, and leaves the rest of the page
 * alone.
 */
type Settled<T> = { data: T | null; error: string | null };

/**
 * One panel, fenced off.
 *
 * The Suspense is not decoration and cannot be dropped. React 18 does
 * not run error boundaries during server rendering — a throw there
 * goes straight out to the route, which is exactly the 500 this is
 * meant to prevent. With a Suspense boundary above it, React gives up
 * on that subtree on the server, streams the fallback, and renders it
 * again in the browser, where the boundary is live and catches it.
 * Verified both ways in a browser: without the Suspense the page
 * still 500s; with it the page is fine and the one panel explains
 * itself.
 */
function Panel({ what, context, children }: { what: string; context: string; children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-3)" }}>
          Loading {what}…
        </p>
      }
    >
      <SectionBoundary what={what} context={context}>
        {children}
      </SectionBoundary>
    </Suspense>
  );
}

async function settle<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<Settled<T>> {
  try {
    const { data, error } = await query;
    return { data: data ?? null, error: (error && plain(error)) ?? null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? plain(e) : "Unknown error" };
  }
}

export default async function MyClientDetailPage({ params, searchParams }: { params: { id: string }; searchParams?: { video?: string } }) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [client, , thread, brandKit, teamMessages, nameById] = await Promise.all([
    settle<{ id: string; name: string; service: string | null; next_action: string | null }>(
      supabase.from("clients").select("id, name, service, next_action").eq("id", params.id).maybeSingle()
    ),
    Promise.resolve(null),
    settle<{ id: string }>(
      supabase.from("message_threads").select("id").eq("client_id", params.id).maybeSingle()
    ),
    settle<BrandKit>(supabase.from("client_brand_kits").select("*").eq("client_id", params.id).maybeSingle()),
    settle<TeamMessage[]>(
      supabase
        .from("client_team_messages")
        .select("id, body, created_at, author_id")
        .eq("client_id", params.id)
        .order("created_at", { ascending: true })
    ),
    // team_directory, not profiles: a videographer cannot read
    // anybody else's profile row, so every message in this thread
    // used to be from "Someone". See lib/people.ts.
    //
    // Caught here as well, even though it has its own fallback
    // inside: it is the one entry in this list that is not a settled
    // query, so a throw in it would reject the whole Promise.all and
    // undo every other guard on this page. Names are the most
    // expendable thing here — without them the thread still reads.
    loadNamesById(supabase).catch(() => new Map<string, string | null>()),
  ]);

  // Missing here means either the client doesn't exist, or (far more
  // likely) it exists but this videographer isn't in client_staff for
  // it — "clients: videographer read assigned" (Phase 3) simply
  // returns nothing for a client they're not assigned to. Both cases
  // look identical from here, which is the point: this route doesn't
  // leak which one it was.
  if (!client.data) {
    notFound();
  }

  const clientRow = client.data;
  // 0047: whether this videographer may send work straight to the client.
  const { canShare: canShareWithClient } = user ? await loadVideographerShare(supabase, user.id) : { canShare: false };

  // 0053: what needs doing for this client and when, and its scripts.
  const [work, scripts, system, happy] = await Promise.all([
    loadClientWork(supabase, clientRow.id).catch(() => null),
    loadScripts(supabase, clientRow.id).catch(() => null),
    loadClientSystem(supabase, clientRow.id, "videographer"),
    // 0095: how happy they are, and anything agreed that's theirs to do.
    loadHappy(supabase, clientRow.id),
  ]);

  // 0093: the next shoot, anything happening now, and how many videos are out.
  const [welcome, delivered, variety] = await Promise.all([
    system?.state && !system.state.ended ? loadWelcome(supabase, clientRow.id, system.state.stage_id, system.state.services ?? []).catch(() => null) : null,
    loadDelivered(supabase, clientRow.id).catch(() => null),
    loadVariety(supabase, clientRow.id, todayKey()).catch(() => []),
  ]);

  const messages = thread.data
    ? (await settle<{ id: string; body: string; sender_role: string | null; created_at: string }[]>(
        supabase
          .from("messages")
          .select("id, body, sender_role, created_at")
          .eq("thread_id", thread.data.id)
          .order("created_at", { ascending: true })
      )).data
    : null;

  const teamThread: TeamMessage[] = (teamMessages.data ?? []).map((m) => ({
    ...m,
    authorName: m.author_id ? nameById.get(m.author_id) ?? null : null,
  }));

  return (
    <main className="page">
      <h1 className="page-title page-title-accent" style={{ margin: "0 0 4px" }}>
        {clientRow.name}
      </h1>
      {clientRow.service && (
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-3)", margin: "0 0 32px" }}>
          {clientRow.service}
        </p>
      )}

      {work && (
        <section className="section" aria-label="Dashboard">
          <h2 className="section-title" style={{ marginBottom: 16 }}>
            Dashboard
          </h2>
          {welcome && <WelcomePanel clientId={clientRow.id} welcome={welcome} stage={system?.state?.stage_id ?? 1} role="videographer" />}
          <DeliveredCard delivered={delivered} variety={variety} active packageHref={null} hasPackage />
          <ClientWorkDashboard work={work} client={{ id: clientRow.id, name: clientRow.name }} canTick canAdd={false} me={user?.id ?? null} />
        </section>
      )}

      {/* 0088: their stage, and the steps this videographer owns. */}
      {system?.available && system.state && (
        <section className="section" aria-label="Steps">
          <h2 className="section-title" style={{ marginBottom: 16 }}>
            Steps
          </h2>
          {happy && <HappyPanel clientId={clientRow.id} happy={happy} role="videographer" me={user?.id ?? null} now={Date.now()} origin="" />}
          <StepsTab clientId={clientRow.id} isClient system={system} role="videographer" canManage={false} now={Date.now()} />
        </section>
      )}

      {scripts && (
        <section className="section" aria-label="Scripts">
          <h2 className="section-title" style={{ marginBottom: 16 }}>
            Scripts
          </h2>
          <ScriptsPanel clientId={clientRow.id} initialScripts={scripts.scripts} videos={scripts.videos} pillars={scripts.pillars} available={scripts.available} />
        </section>
      )}

      {/* Brand kit first: it is what you check before shooting, not
          after. Read-only here — client_brand_kits (0020) gives a
          videographer select access only. */}
      <section className="section" style={{ maxWidth: 760 }}>
        <h2 className="section-title" style={{ marginBottom: 16 }}>
          Brand kit
        </h2>
        {brandKit.error ? (
          <SectionProblem what="brand kit" detail={brandKit.error} />
        ) : (
          <Panel what="brand kit" context={`client ${params.id}`}>
            <BrandKitPanel initialKit={brandKit.data ?? emptyBrandKit(params.id)} editable={false} />
          </Panel>
        )}
      </section>

      <section className="section" style={{ maxWidth: 760 }}>
        <h2 className="section-title">
          Team thread
        </h2>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-3)", margin: "0 0 14px" }}>
          Internal — the client cannot see this
        </p>
        {teamMessages.error ? (
          <SectionProblem what="team thread" detail={teamMessages.error} />
        ) : (
          <Panel what="team thread" context={`client ${params.id}`}>
            <ClientTeamThread clientId={params.id} initialMessages={teamThread} currentUserId={user?.id ?? null} />
          </Panel>
        )}
      </section>

      <section className="section" style={{ maxWidth: 760 }}>
        <h2 className="section-title" style={{ marginBottom: 8 }}>
          Upload a video
        </h2>
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13.5, color: "var(--text-2)", margin: "0 0 12px", lineHeight: 1.6 }}>
          {canShareWithClient
            ? "Send it to the CEO and team for approval first, or straight to the client."
            : "It goes to the CEO and operations for approval. Once they approve it, the client sees it."}
        </p>
        <Link href={`/app/uploads?client=${clientRow.id}`} className="btn btn-primary" style={{ textDecoration: "none" }}>
          + Upload a video for {clientRow.name}
        </Link>
      </section>

      <section className="section">
        <h2 className="section-title" style={{ marginBottom: 16 }}>
          Content Plan
        </h2>
        {/* Read-only per Phase 3's default RLS for videographers —
            select-only on planners, no status filter (unlike the
            client portal, a videographer can see a draft, just can't
            edit it yet). See PlannerDocument.tsx's requirePublished
            prop doc comment for why this differs from the client
            portal's usage. The videos inside it are read-only too,
            except for the link: the videographer adds each video's
            link and new versions there (0058). In a CEO's "view their
            CRM" window that can't save, so it only says so. */}
        <Panel what="content plan" context={`client ${clientRow.id}`}>
          <PlannerDocument
            clientId={clientRow.id}
            editable={false}
            emptyMessage="No plan has been started for this client yet."
            // A notification's "Watch it" (?video=) opens on the video.
            initialSection={searchParams?.video ? "videos" : undefined}
            videos={<VideoSchedule clientId={clientRow.id} editable={false} linkMode={headers().get(VIEW_AS_HEADER) !== null ? "preview" : "add"} />}
          />
        </Panel>
      </section>

      {/* No Documents section: contracts and signed agreements are
          not a videographer's business, and 0043 removed their access
          to them in the database as well. */}

      <section className="section" style={{ maxWidth: 760 }}>
        <h2 className="section-title" style={{ marginBottom: 16 }}>
          Messages
        </h2>
        {/* Still read-only here, deliberately, even though Phase 10
            gave videographers real send/mark-read RLS on messages
            (0007_messaging.sql) — this snippet is a preview embedded
            in the client's info tab, not a second chat interface.
            Adding a composer here too would mean two different pieces
            of UI writing to the same thread with their own local
            state, which is exactly the kind of drift this app's
            "one obvious way to read/write a table" convention avoids
            elsewhere (see ChatShell.tsx's own note on this). Full
            messaging for this client lives at /app/messages now. */}
        {!messages || messages.length === 0 ? (
          <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-3)" }}>
            No messages yet.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {messages.map((m) => (
              <li
                key={m.id}
                style={{
                  padding: "10px 12px",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface)",
                }}
              >
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--text-3)", textTransform: "uppercase", marginBottom: 4 }}>
                  {roleWord(m.sender_role)} · {m.created_at ? stampUK(m.created_at) : ""}
                </div>
                <div style={{ fontFamily: "var(--font-body)", fontSize: 14, color: "var(--text-1)" }}>{m.body}</div>
              </li>
            ))}
          </ul>
        )}
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-3)", marginTop: 10 }}>
          <Link href="/app/messages" style={{ color: "var(--text-1)" }}>
            Reply from Messages →
          </Link>
        </p>
      </section>
    </main>
  );
}

/**
 * One section's worth of bad news, in place of that section.
 *
 * Names the part that failed and repeats what the database said. The
 * message is for whoever runs the CRM, so it is shown rather than
 * hidden — "relation client_brand_kits does not exist" is an
 * instruction if you can read it and harmless if you can't.
 */
function SectionProblem({ what, detail }: { what: string; detail: string }) {
  return (
    <p
      style={{
        fontFamily: "var(--font-body)",
        fontSize: 13,
        color: "var(--danger-fg)",
        background: "var(--danger-bg)",
        border: "1px solid var(--danger-border)",
        borderRadius: "var(--radius-sm)",
        padding: "12px 14px",
        margin: 0,
        lineHeight: 1.55,
      }}
    >
      The {what} couldn&rsquo;t be loaded. Everything else on this page still
      works.
      <span style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: 11, marginTop: 6, opacity: 0.85 }}>
        {detail}
      </span>
    </p>
  );
}
