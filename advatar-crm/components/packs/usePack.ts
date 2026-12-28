"use client";

import { plain } from "@/lib/plain-error";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Saves one part of a pack, then refreshes the page. */
export function usePack() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function save(go: (db: any) => PromiseLike<{ error: { message: string } | null; data?: unknown }>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await go(createClient() as any);
      if (e) {
        setError(/row-level security/i.test(e.message) ? "You can't change this one." : /camera_people_child/.test(e.message) ? "For anyone under 18, write their parent or guardian's name." : /camera_people_one/.test(e.message) ? "They're on the list already." : /footage_url/.test(e.message) ? "That link should start with https://" : plain(e));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("That didn't save. Check your internet and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, error, setError };
}
