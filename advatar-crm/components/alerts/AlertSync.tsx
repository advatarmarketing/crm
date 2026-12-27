"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentSub, deviceOn, openedHere, tidy } from "@/lib/alerts/browser";

/** Say this after marking notifications as read, so other devices hear about it. */
export const OPENED = "alerts:opened";

/**
 * Nothing to see. Keeps this device in step with the bell: old cards go away, the number
 * on the app's icon is right, and the last person's alerts stop if someone else signs in.
 */
export function AlertSync({ userId }: { userId: string }) {
  const supabase = useRef(createClient()).current;
  useEffect(() => {
    let on = false;
    let gone = false;
    const check = async () => {
      if (!on || document.hidden) return;
      const { data } = await supabase.from("notifications").select("id, kind").eq("read", false).order("created_at", { ascending: false }).limit(200);
      if (data && !gone) await tidy(data as { id: string; kind: string }[]).catch(() => {});
    };
    (async () => {
      const sub = await currentSub();
      if (!sub || gone) return;
      on = await deviceOn(sub);
      await check();
    })().catch(() => {});
    const opened = () => {
      void check();
      // Several opened together is one message to the other devices.
      window.clearTimeout(timer);
      timer = window.setTimeout(openedHere, 1500);
    };
    let timer = 0;
    document.addEventListener("visibilitychange", check);
    window.addEventListener(OPENED, opened);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener(OPENED, opened);
    };
  }, [supabase, userId]);
  return null;
}
