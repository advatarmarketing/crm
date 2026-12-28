"use client";

import { plain } from "@/lib/plain-error";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

/** Calls one of the System's database functions, then refreshes the page. */
export function useSystem() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(fn: string, args: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      // The generated types don't know 0088 yet.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await (createClient() as any).rpc(fn, args);
      if (e) {
        setError(plainError(e.message));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("No connection. Check your internet and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { call, busy, error, setError };
}
