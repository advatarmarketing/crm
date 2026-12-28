import { plain } from "@/lib/plain-error";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

/** Call a database function; a plain message back when it says no. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  try {
    // The generated types don't know 0091 yet.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createClient() as any).rpc(fn, args);
    return { data: data ?? null, error: error ? plainError(error.message) : null };
  } catch {
    return { data: null, error: "No connection. Check your internet and try again." };
  }
}
export async function saveRow(table: string, id: string, patch: Record<string, unknown>): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createClient() as any).from(table).update(table === "system_settings" ? patch : { ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("id");
    return error ? plainError(error.message) : data?.length ? null : "Only the CEO can change this.";
  } catch {
    return "No connection. Check your internet and try again.";
  }
}
