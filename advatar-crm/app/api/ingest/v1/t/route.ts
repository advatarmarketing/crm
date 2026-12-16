import { trackerHit, trackerOptions } from "@/lib/builder/tracker";

export const dynamic = "force-dynamic";

/** Beacons from the visitor tracker (/t.js). */
export async function POST(req: Request) {
  return trackerHit(req);
}

export async function OPTIONS() {
  return trackerOptions();
}
