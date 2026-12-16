import { TRACKER_JS } from "@/lib/builder/tracker";

/** The visitor tracker that client sites load (see lib/builder/tracker.ts). */
export async function GET() {
  return new Response(TRACKER_JS, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "access-control-allow-origin": "*",
    },
  });
}
