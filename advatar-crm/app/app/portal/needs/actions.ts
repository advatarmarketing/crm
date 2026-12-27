"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentKeyId, encryptSecret } from "@/lib/credentials";

/**
 * A client saving one of their own logins from the "what we need" page. It's
 * locked before it's stored, in the same place the team keeps passwords.
 * Clients can't write that table themselves, so this checks who they are and
 * writes only to their own business.
 */
export async function saveMyLoginAction(input: { platform: string; username: string; password: string }): Promise<{ error: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You've been signed out. Sign in and try again." };
  const { data: me } = await supabase.from("profiles").select("role, client_id").eq("id", user.id).maybeSingle();
  const p = me as { role?: string; client_id?: string | null } | null;
  if (p?.role !== "client" || !p.client_id) return { error: "Only the client can use this. The team saves logins on the Passwords tab." };

  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const platform = text(input?.platform, 40);
  const username = text(input?.username, 200);
  const password = typeof input?.password === "string" ? input.password : "";
  if (!platform) return { error: "Pick which one it's for." };
  if (!username) return { error: "Add the username or email you sign in with." };
  if (!password) return { error: "Add the password." };
  if (password.length > 500) return { error: "That password is too long." };
  const locked = encryptSecret(password, p.client_id);
  if (!locked.ok) return { error: "Passwords can't be saved just now. We'll sort this one on a call instead." };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: have, error: readError } = await db.from("client_credentials").select("id, platform, username").eq("client_id", p.client_id);
  if (readError) return { error: "That didn't save. Try again in a moment." };
  const same = ((have ?? []) as { id: string; platform: string; username: string | null }[]).find((r) => r.platform.toLowerCase() === platform.toLowerCase() && (r.username ?? "").toLowerCase() === username.toLowerCase());
  if (!same && (have ?? []).length >= 40) return { error: "That's a lot of logins. Message us and we'll help." };
  const secret = { secret_cipher: locked.cipher, key_id: currentKeyId(), updated_by: user.id };
  const { error } = same
    ? await db.from("client_credentials").update({ ...secret, updated_at: new Date().toISOString() }).eq("id", same.id).eq("client_id", p.client_id)
    : await db.from("client_credentials").insert({ client_id: p.client_id, platform, username, label: "Added by the client", ...secret });
  if (error) return { error: "That didn't save. Try again in a moment." };
  revalidatePath("/app/portal", "layout");
  return { error: null };
}
