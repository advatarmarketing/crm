"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";
import { ONLY_LOOKING, onlyLooking } from "@/lib/view-as";

/**
 * Inside "See their CRM" the browser is still signed in as the person
 * looking, so a button that writes from the page would save under their
 * name. Middleware can't see those, so they stop here.
 */
const guarded: typeof fetch = (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const url = input instanceof Request ? input.url : String(input);
  const reads = method === "GET" || method === "HEAD" || url.includes("/auth/v1/") || /\/storage\/v1\/object\/(sign|list)\//.test(url);
  if (reads || !onlyLooking()) return fetch(input, init);
  return Promise.resolve(new Response(JSON.stringify({ code: "LOOKING", message: ONLY_LOOKING }), { status: 403, headers: { "content-type": "application/json" } }));
};

/**
 * Browser-side Supabase client. Uses the public URL + anon key only —
 * safe to call from any client component. Row-level security on the
 * database is what actually enforces permissions; this client never
 * gets elevated access.
 */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: guarded } }
  );
}
