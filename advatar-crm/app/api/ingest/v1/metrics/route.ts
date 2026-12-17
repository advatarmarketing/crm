import { postMetrics } from "@/lib/builder/ingest-api";

export const dynamic = "force-dynamic";

/** Client apps send their daily business numbers here (see lib/builder/ingest-api.ts). */
export async function POST(req: Request) {
  return postMetrics(req);
}
