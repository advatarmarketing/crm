import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Where to email a client: the contact email on their record, then the
 * email of each of their logins (the one they chose for notifications
 * first, else the address they sign in with). Lower-cased, checked and
 * without repeats.
 *
 * Call this only once the signed-in person is known to be able to see
 * the client: login addresses live on auth.users, which only the admin
 * client can read.
 */

export const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function clientEmails(clientId: string, contactEmail: string | null | undefined): Promise<{ to: string[]; hasLogin: boolean }> {
  const to: string[] = [];
  const add = (e: string | null | undefined) => {
    const clean = e?.trim().toLowerCase();
    if (clean && EMAIL_SHAPE.test(clean) && !to.includes(clean)) to.push(clean);
  };
  add(contactEmail);

  let hasLogin = false;
  try {
    const admin = createAdminClient();
    const { data: logins } = await admin.from("profiles").select("id, notify_email").eq("role", "client").eq("client_id", clientId);
    const rows = (logins ?? []) as { id: string; notify_email: string | null }[];
    hasLogin = rows.length > 0;
    for (const r of rows) {
      if (r.notify_email?.trim()) add(r.notify_email);
      else {
        const { data } = await admin.auth.admin.getUserById(r.id);
        add(data.user?.email);
      }
    }
  } catch {
    // No service key here: the contact email on the client is enough.
  }
  return { to, hasLogin };
}

/** "a@b.com, c@d.com" as typed, checked. An error message, or the list. */
export function parseRecipients(input: string): string[] | string {
  const to = [
    ...new Set(
      input
        .split(/[,;\s]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  if (to.length === 0) return "Add the client’s email address.";
  if (to.length > 5) return "That’s more than 5 addresses. Send it to 5 or fewer.";
  const bad = to.find((e) => !EMAIL_SHAPE.test(e) || e.length > 200);
  if (bad) return `“${bad}” doesn’t look like an email address.`;
  return to;
}
