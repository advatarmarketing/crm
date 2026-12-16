import { postLead } from "@/lib/builder/ingest-api";

export const dynamic = "force-dynamic";

/** Client sites and CRMs send each new lead here (see lib/builder/ingest-api.ts). */
export async function POST(req: Request) {
  return postLead(req);
}
