"use client";

import { plain } from "@/lib/plain-error";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { plainError } from "@/lib/system-format";

/** Saves one thing, then refreshes the page. Says so in plain words when it can't. */
export function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function save(go: (db: any) => PromiseLike<{ error: { message: string } | null; data?: any }>, refresh = true): Promise<any> {
    setBusy(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e, data } = await go(createClient() as any);
      if (e) {
        setError(/row-level security/i.test(e.message) ? "You can't change this one." : /duplicate key/i.test(e.message) ? "That one's there already." : plainError(e.message));
        return false;
      }
      if (refresh) router.refresh();
      return data ?? true;
    } catch {
      setError("That didn't save. Check your internet and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, error, setError };
}
