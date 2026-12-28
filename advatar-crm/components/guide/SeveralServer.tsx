import type { ClientMeterRow } from "@/lib/client-work";
import { loadSeveral } from "@/lib/guide/load";
import { SeveralPanel } from "./SeveralPanel";

/** The Monday check and load on a dashboard (0094). Nothing at all before 0094, or with no clients. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function SeveralServer({ supabase, me, meters, full = false }: { supabase: any; me: { id: string; role: string }; meters?: ClientMeterRow[]; full?: boolean }) {
  const data = await loadSeveral(supabase, me, meters).catch(() => null);
  if (!data) return null;
  return <SeveralPanel key={JSON.stringify([data.week, data.clients.map((c) => c.done), data.hours])} data={data} meId={me.id} base={me.role === "videographer" ? "/app/my-clients" : "/app/clients"} showLoad={me.role === "videographer"} full={full} />;
}
