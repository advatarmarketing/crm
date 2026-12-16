import { postLeadEvent } from "@/lib/builder/ingest-api";

export const dynamic = "force-dynamic";

/** A lead's status changed or it became a sale (see lib/builder/ingest-api.ts). */
export async function POST(req: Request, { params }: { params: { externalId: string } }) {
  return postLeadEvent(req, params.externalId);
}
