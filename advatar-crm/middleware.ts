import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  HOME_BY_ROLE,
  VIEW_AS_COOKIE,
  VIEW_AS_HEADER,
  VIEW_AS_PARAM,
  openViewAs,
  withViewAs,
} from "@/lib/view-as";
import type { ProfileRole } from "@/lib/supabase/types";

// HOME_BY_ROLE — each role's home route — now lives in lib/view-as.ts,
// because the preview window has to open on the same page the person
// would land on themselves, and two copies of that map would drift.

// Route prefixes each role may access under /app/*. ceo and staff
// share the full CRM; videographer and client are scoped. Extend
// this in later phases as /app/payments, /app/my-payments, etc. are
// added — do not widen ceo/staff's "/app" catch-all casually once
// finance routes exist, since that's a UI convenience, not a
// substitute for RLS.
// Phase 19: every role gets /app/settings/password, and Phase 23
// /app/settings/profile — a client and a videographer both need
// somewhere to fix their own name, phone and photo. Logins are handed
// over with a temporary password, so a videographer or client with no
// way to reach this page would be stuck with theirs permanently. It's
// the only path under /app/settings that isn't management-only, and
// the page itself only ever changes the caller's own password.
const ALLOWED_PREFIXES: Record<ProfileRole, string[]> = {
  ceo: ["/app"],
  operations_manager: ["/app"],
  staff: ["/app"],
  videographer: [
    "/app/my-dashboard",
    "/app/calendar",
    "/app/todo",
    "/app/notes",
    "/app/schedule",
    "/app/my-calendar",
    "/app/my-work",
    "/app/uploads",
    "/app/my-clients",
    "/app/tools",
    "/app/journey",
    // 0088: the stages, read-only for them (the handbook).
    "/app/system",
    "/app/guidelines",
    "/app/my-portfolio",
    "/app/messages",
    "/app/my-payments",
    "/app/settings/password",
    "/app/settings/profile",
    // A notification's "Watch it": only redirects to their own page
    // for the video (app/app/videos/open, 0065).
    "/app/videos/open",
    // The shoot pack and the editor pack (0093).
    "/app/packs",
    // Asking the CEO for a decision (0097).
    "/app/ask",
    // Phone alerts (0092): the settings, and where tapping one goes.
    "/app/settings/notifications",
    "/app/open",
  ],
  // Phase 24: a client's Calendar and To-do live under /app/portal, in
  // the portal's own tab row, rather than on the shared /app/calendar
  // and /app/todo pages the team uses — so the prefix list is
  // unchanged and there is one way in rather than two.
  // Uploads lives at /app/portal/uploads, inside the prefix they
  // already have, so nothing is added here — one way in rather than
  // two, same reasoning as Calendar and To-do in Phase 24.
  client: ["/app/portal", "/app/settings/password", "/app/settings/profile", "/app/settings/notifications", "/app/videos/open", "/app/open"],
};

function isAllowed(role: ProfileRole, pathname: string) {
  return ALLOWED_PREFIXES[role].some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );
}

export async function middleware(request: NextRequest) {
  // The headers forwarded to the app. The view-as header is deleted
  // first and unconditionally: it is the one thing that changes whose
  // data renders, so a request must never be able to arrive already
  // carrying it. Nothing below re-adds it except the verified branch.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(VIEW_AS_HEADER);

  // Staying signed in. Supabase keeps a session in two cookies-worth
  // of tokens: a short-lived access token and a refresh token that is
  // swapped for a new pair (and then retired) whenever the access token
  // runs out. Two things must hold on every request or the person is
  // quietly signed out a little later:
  //
  //   1. the new pair reaches the browser on EVERY response, redirects
  //      included. A redirect that dropped it left the browser holding
  //      the retired refresh token, which Supabase then refuses.
  //   2. the page rendering this same request reads the new pair, not
  //      the old one. Otherwise its own client tries to refresh again
  //      with the token that was just retired.
  //
  // So refreshed cookies are written onto the forwarded request as
  // well as collected for the response.
  const pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];

  const withCookies = (response: NextResponse) => {
    for (const c of pendingCookies) {
      response.cookies.set({ name: c.name, value: c.value, ...c.options });
    }
    return response;
  };

  const redirectTo = (path: string) => withCookies(NextResponse.redirect(new URL(path, request.url)));

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list: { name: string; value: string; options: CookieOptions }[]) {
          for (const { name, value, options } of list) {
            pendingCookies.push({ name, value, options });
            if (value) request.cookies.set(name, value);
            else request.cookies.delete(name);
          }
          requestHeaders.set("cookie", request.cookies.toString());
        },
      },
    }
  );

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAppRoute = pathname.startsWith("/app");
  // The front door. Someone already signed in on this device goes
  // straight to their own home instead of being shown the sign-in
  // form again.
  const isFrontDoor = pathname === "/" || pathname === "/login";

  if (!isAppRoute && !isFrontDoor) {
    return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  // Couldn't ask who this is (the database or the sign-in service is
  // having a moment). That isn't the same as being signed out, so say
  // so and try again, rather than sending them to the sign-in page.
  const cantAsk = !user && userError && (userError.name === "AuthRetryableFetchError" || (userError.status ?? 0) >= 500);
  if (cantAsk && isAppRoute) return withCookies(cantReachUs(request));

  if (!user) {
    if (isFrontDoor) return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
    return redirectTo("/login");
  }

  // maybeSingle: "there's no such login" is an answer, an error is not.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError && isAppRoute) return withCookies(cantReachUs(request));

  const role = profile?.role as ProfileRole | undefined;

  if (!role) {
    // No profile row somehow — treat as unauthenticated rather than
    // guessing a role. On the sign-in page itself, just show it.
    if (isFrontDoor) return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
    return redirectTo("/login");
  }

  if (isFrontDoor) return redirectTo(HOME_BY_ROLE[role]);

  // ---------------------------------------------------------------
  // "View their CRM"
  // ---------------------------------------------------------------
  // Only requests that ask for it get it, so the CEO's ordinary tabs
  // are untouched by the cookie sitting in the same browser.
  if (request.nextUrl.searchParams.get(VIEW_AS_PARAM) === "1") {
    const preview = await openViewAs(request.cookies.get(VIEW_AS_COOKIE)?.value);

    // Every reason to refuse ends the same way: drop the marker and
    // show the viewer their own CRM. A preview that cannot be proven
    // valid must never fall through to somebody else's data.
    const ownView = () => {
      const url = request.nextUrl.clone();
      url.searchParams.delete(VIEW_AS_PARAM);
      return withCookies(NextResponse.redirect(url));
    };

    // Re-checked here rather than trusted from the cookie, so ending
    // somebody's CEO or operations access ends their open previews too.
    // Operations managers may only look at a client's CRM (the client's
    // page offers it for clients they can see); the CEO at anyone's.
    if (!preview || preview.viewer !== user.id) return ownView();
    if (role !== "ceo" && !(role === "operations_manager" && preview.role === "client")) return ownView();

    // What makes this a viewing tool rather than an impersonation one.
    // Server actions are POSTs to the page's own URL, so refusing
    // anything that isn't a read stops every form, button and action
    // in the app at once, without having to find them one by one.
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse("This is a read-only preview.", { status: 403 });
    }

    // Route by the role being viewed, not the viewer's: a client's CRM
    // lives under /app/portal, and the CEO's own "/app" allowance
    // would otherwise let the preview sit on a page that person could
    // never reach.
    if (!isAllowed(preview.role, pathname)) {
      return redirectTo(withViewAs(HOME_BY_ROLE[preview.role]));
    }

    requestHeaders.set(VIEW_AS_HEADER, preview.token);
    return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  if (!isAllowed(role, pathname)) {
    return redirectTo(HOME_BY_ROLE[role]);
  }

  return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
}

/** Shown for the few seconds the CRM can't be reached. Tries again by itself, and nobody is signed out. */
function cantReachUs(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("We can't reach the CRM right now. Try again in a minute.", { status: 503 });
  }
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="8"><title>One moment | Advatar</title><style>:root{color-scheme:light dark}body{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f3f8;color:#14141c}main{max-width:34ch;padding:24px;text-align:center}h1{font-size:22px;margin:0 0 8px}a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:10px;background:#14141c;color:#fff;text-decoration:none}@media(prefers-color-scheme:dark){body{background:#0a0a10;color:#f4f4f8}a{background:#f4f4f8;color:#0a0a10}}</style></head><body><main><h1>One moment</h1><p>We can&rsquo;t reach the CRM right now. You&rsquo;re still signed in and nothing is lost. This page tries again by itself.</p><a href="">Try now</a></main></body></html>`;
  return new NextResponse(html, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "8" } });
}

export const config = {
  // "/" and "/login" too, so a saved session skips the sign-in form.
  matcher: ["/", "/login", "/app/:path*"],
};
