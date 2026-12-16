import { postLeadsBatch } from "@/lib/builder/ingest-api";

export const dynamic = "force-dynamic";

/** Up to 100 leads at once, e.g. the nightly catch-up (see lib/builder/ingest-api.ts). */
export async function POST(req: Request) {
  return postLeadsBatch(req);
}
