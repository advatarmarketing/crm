import Link from "next/link";
import { HoursCard, type ToTime } from "./HoursCard";

/** Shoots and videos this person has finished with no hours on them yet, and the way to ask the CEO (0097). Nothing before it's run. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function HoursServer({ supabase }: { supabase: any }) {
  const [{ data, error }, { data: ceo }] = await Promise.all([supabase.rpc("hours_to_add"), supabase.rpc("is_ceo_role")]);
  if (error) return null;
  return (
    <>
      {!ceo && (
        <p className="bz-asklink">
          Need a decision? <Link href="/app/ask">Ask the CEO</Link>
        </p>
      )}
      <HoursCard rows={((data ?? []) as (ToTime & { hint: string | number | null })[]).map((r) => ({ ...r, hint: r.hint === null ? null : Number(r.hint) }))} />
    </>
  );
}
