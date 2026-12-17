import { createClient } from "@/lib/supabase/server";
import { loadClientBoard } from "@/lib/portal-video-board";
import { ClientVideoBoard } from "./ClientVideoBoard";

/**
 * The client's video boxes, on their Videos page and in the Videos part
 * of their Content Plan: the team's coloured grid, read-only, where a
 * box opens that video in place. Loaded on the server as the client
 * (see lib/portal-video-board.ts).
 */
export async function ClientPlanGrid({ clientId }: { clientId: string }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const board = await loadClientBoard(supabase, clientId, user.id);
  return <ClientVideoBoard board={board} />;
}
