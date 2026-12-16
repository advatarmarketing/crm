import { postHeartbeat } from "@/lib/builder/ingest-api";

export const dynamic = "force-dynamic";

/** Client sites and CRMs say they're alive here (see lib/builder/ingest-api.ts). */
export async function POST(req: Request) {
  return postHeartbeat(req);
}
