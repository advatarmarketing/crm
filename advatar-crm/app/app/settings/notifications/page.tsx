import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SectionTabs } from "@/components/SectionTabs";
import { SwitchOn } from "@/components/alerts/SwitchOn";
import { AlertSettings, TeamAlerts, type Health, type MyDevice } from "@/components/alerts/AlertSettings";
import { GROUPS, TIMES, wayFor } from "@/lib/alerts/kinds";
import { pushKeys } from "@/lib/alerts/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { VIEW_AS_HEADER } from "@/lib/view-as";
import type { ProfileRole } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

/** Notifications on your phone (0092), for every role. The CEO also sees whether it's working. */
export default async function NotificationsPage({ searchParams }: { searchParams: { tab?: string } }) {
  // The generated types don't know 0092 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!me?.role) redirect("/login");
  const role = me.role as ProfileRole;
  const isCeo = role === "ceo";
  const [settings, devices] = await Promise.all([supabase.from("alert_settings").select("ways, quiet, quiet_from, quiet_to").eq("user_id", user.id).maybeSingle(), supabase.from("push_devices").select("id, user_id, label, fails, last_error, last_ok_at, seen_at").order("created_at")]);
  const title = <h1 className="page-title page-title-accent">Notifications</h1>;
  if (settings.error || devices.error)
    return (
      <main className="page page-md">
        {title}
        <p className="access-note">{isCeo ? "Run database update 0092 in Supabase first, then come back here." : "Not available just yet. The bell works as normal."}</p>
      </main>
    );
  const s = settings.data;
  const all = (devices.data ?? []) as MyDevice[];
  const time = (t: string | undefined, or: string) => (TIMES.includes((t ?? "").slice(0, 5)) ? t!.slice(0, 5) : or);
  const mine = (
    <div className="tr">
      {headers().get(VIEW_AS_HEADER) ? <p className="access-note">You&rsquo;re looking at someone else&rsquo;s screen. They switch their own phone on.</p> : <SwitchOn client={role === "client"} />}
      <AlertSettings role={role} devices={all.filter((d) => d.user_id === user.id)} start={{ ways: Object.fromEntries(GROUPS[role].map((g) => [g.key, wayFor(role, g.key, s?.ways)])), quiet: s?.quiet ?? true, from: time(s?.quiet_from, "21:00"), to: time(s?.quiet_to, "08:00") }} />
    </div>
  );
  if (!isCeo)
    return (
      <main className="page page-md">
        {title}
        {mine}
      </main>
    );

  // Makes the keys the first time, so nobody ever has to copy one.
  await pushKeys(createAdminClient());
  const [people, health, sys] = await Promise.all([supabase.from("profiles").select("id, full_name, role").order("full_name"), supabase.rpc("alerts_health"), supabase.from("system_settings").select("enquiry_person, enquiry_backup, urgent_in_quiet").maybeSingle()]);
  const order = ["ceo", "operations_manager", "staff", "videographer", "client"];
  const list = ((people.data ?? []) as { id: string; full_name: string | null; role: string }[]).map((p) => ({ id: p.id, name: p.full_name?.trim() || "Name not set", role: p.role })).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  return (
    <main className="page page-md">
      {title}
      <SectionTabs
        start={searchParams.tab ?? null}
        tabs={[
          { key: "mine", label: "Yours", content: mine },
          { key: "team", label: "Everyone", content: <div className="tr"><TeamAlerts people={list} devices={all} health={(health.data ?? null) as Health | null} team={{ person: sys.data?.enquiry_person ?? null, backup: sys.data?.enquiry_backup ?? null, urgent: Boolean(sys.data?.urgent_in_quiet) }} now={Date.now()} /></div> },
        ]}
      />
    </main>
  );
}
