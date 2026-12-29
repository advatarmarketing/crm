import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadProfileFieldMany } from "@/lib/profile-fields";
import { CreateLoginForm, type ClientOption } from "./create-login-form";
import { LoginsList, type LoginRow } from "./logins-list";
import type { ProfileRole } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

/** Mirrors CREATABLE_BY in actions.ts — the actions are the boundary. */
const CREATABLE_BY: Record<string, ProfileRole[]> = {
  ceo: ["ceo", "operations_manager", "staff", "videographer", "client"],
  operations_manager: ["staff", "videographer", "client"],
};

/**
 * Creating and managing every login in one place, so nobody has to
 * touch Supabase's dashboard to add a person.
 *
 * CEO and operations manager only. The operations manager can create
 * and reset the people it manages (staff, videographers, clients) but
 * not another manager or the CEO — enforced in actions.ts, and
 * reflected here so the buttons that would fail aren't rendered.
 */
export default async function LoginsPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const callerRole = (profile as { role?: string } | null)?.role as ProfileRole | undefined;

  if (!callerRole || !CREATABLE_BY[callerRole]) {
    redirect("/app/dashboard");
  }

  const creatableRoles = CREATABLE_BY[callerRole];

  // Emails and sign-in history live on auth.users, which only the
  // service-role client can read. Safe here: the role check above has
  // already established the caller manages logins.
  const admin = createAdminClient();

  const [{ data: profileRows }, { data: clientRows }, { data: authUsers }, { data: opens }] = await Promise.all([
    admin.from("profiles").select("id, full_name, role, client_id"),
    admin.from("clients").select("id, name").order("name"),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    // Not the sign-in date: "See their CRM" signs in behind the scenes, which moves it.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (admin as any).from("app_opens").select("user_id, opened_at"),
  ]);

  // Fetched separately from the query above, and allowed to come back
  // empty: this page is how logins get fixed, so it has to load on a
  // database that is behind the code. One unknown column in the query
  // above would have failed the whole thing. See lib/profile-fields.ts.
  const notifyEmailById = await loadProfileFieldMany(
    admin,
    ((profileRows ?? []) as { id: string }[]).map((p) => p.id),
    "notify_email"
  );

  const authById = new Map(
    (authUsers?.users ?? []).map((u) => [u.id, { email: u.email ?? null, signedIn: Boolean(u.last_sign_in_at) }])
  );

  const openedById = new Map(((opens ?? []) as { user_id: string; opened_at: string }[]).map((o) => [o.user_id, o.opened_at]));

  const clients: ClientOption[] = ((clientRows ?? []) as { id: string; name: string }[]).map((c) => ({
    id: c.id,
    name: c.name,
  }));
  const clientNameById = new Map(clients.map((c) => [c.id, c.name]));

  const ROLE_ORDER = ["ceo", "operations_manager", "staff", "videographer", "client"];

  const logins: LoginRow[] = (
    (profileRows ?? []) as { id: string; full_name: string | null; role: string; client_id: string | null }[]
  )
    .map((p) => {
      const auth = authById.get(p.id);
      return {
        id: p.id,
        fullName: p.full_name,
        role: p.role,
        email: auth?.email ?? null,
        clientName: p.client_id ? clientNameById.get(p.client_id) ?? null : null,
        notifyEmail: notifyEmailById.get(p.id) ?? null,
        lastOpenedAt: openedById.get(p.id) ?? null,
        signedIn: auth?.signedIn ?? false,
        manageable: creatableRoles.includes(p.role as ProfileRole),
        // CEO only, and not your own row — looking at your own CRM
        // through a window is just your CRM.
        previewable: callerRole === "ceo" && p.id !== user.id,
      };
    })
    .sort((a, b) => {
      const roleDiff = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
      if (roleDiff !== 0) return roleDiff;
      return (a.fullName ?? "zzz").localeCompare(b.fullName ?? "zzz");
    });

  const unnamed = logins.filter((l) => !l.fullName).length;

  return (
    <main className="page page-xs">
      <div className="page-head">
        <h1 className="page-title page-title-accent">Logins</h1>
      </div>
      <p style={{ fontFamily: "var(--font-body)", fontSize: 13.5, color: "var(--text-2)", margin: "0 0 32px", lineHeight: 1.6 }}>
        Create and manage every login here — staff, videographers and client
        portal accounts. Nothing needs doing in Supabase. You can also set
        where each person&rsquo;s notification emails go, which is worth doing
        for clients who will never open their own settings.
      </p>

      <section style={{ marginBottom: 44 }}>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: 22, margin: "0 0 4px" }}>Create a login</h2>
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-2)", margin: "0 0 18px", lineHeight: 1.6 }}>
          You'll get a temporary password to pass on. They change it themselves
          after signing in.
        </p>
        <CreateLoginForm creatableRoles={creatableRoles} clients={clients} />
      </section>

      <section style={{ marginBottom: 40, paddingTop: 24, borderTop: "1px solid var(--border)" }}>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: 22, margin: "0 0 4px" }}>
          Existing logins
        </h2>
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-2)", margin: "0 0 18px", lineHeight: 1.6 }}>
          {unnamed > 0
            ? `${logins.length} in total. ${unnamed} ${unnamed === 1 ? "has" : "have"} no name set, which is why they show as "Name not set" on client pages — fill them in below.`
            : `${logins.length} in total.`}
        </p>
        {/* Said once, here, rather than on every row. People arrive at
            this page looking for a password column, and an unexplained
            absence reads as something missing rather than as something
            that cannot exist. */}
        <p style={{ fontFamily: "var(--font-body)", fontSize: 13, color: "var(--text-3)", margin: "0 0 18px", lineHeight: 1.6 }}>
          Existing passwords can&rsquo;t be shown to anyone — they aren&rsquo;t
          stored, only a scrambled version that can be checked against but never
          read. To know somebody&rsquo;s password, use <strong>Set password</strong> and
          choose it yourself. <strong>Reset password</strong> generates one instead, for
          when they should be the only one who knows it.
        </p>
        <LoginsList logins={logins} />
      </section>

      <div style={{ paddingTop: 20, borderTop: "1px solid var(--border)" }}>
        <Link href="/app/settings/templates" className="btn" style={{ textDecoration: "none" }}>
          Task templates →
        </Link>
        <p style={{ fontFamily: "var(--font-body)", fontSize: 12.5, color: "var(--text-3)", margin: "10px 0 0" }}>
          Repeatable sets of tasks your team can apply to a client in one click.
        </p>
      </div>
    </main>
  );
}
