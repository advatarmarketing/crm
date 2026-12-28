"use client";

import { plain } from "@/lib/plain-error";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

/** Saves one thing on The Business page, then refreshes it (0097). */
export function useBiz() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The generated types don't know 0097 yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function run(make: (db: any) => PromiseLike<{ error: { message: string } | null }>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await make(createClient());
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
  return { run, busy, error, setError };
}
