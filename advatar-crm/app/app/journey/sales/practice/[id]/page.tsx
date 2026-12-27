import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PracticeCall } from "@/components/training/PracticeCall";
import { RUN_COLUMNS } from "@/lib/training/load";
import type { PracticeRun } from "@/lib/training/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** One practice call. RLS: the person's own, or any for the CEO to read. */
export default async function PracticeCallPage({ params }: { params: { id: string } }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("practice_runs").select(`${RUN_COLUMNS}, training_items(title)`).eq("id", params.id).maybeSingle();
  if (!data) notFound();
  return (
    <main className="page page-md">
      <PracticeCall run={data as PracticeRun} testTitle={data.training_items?.title ?? null} mine={data.person_id === user.id} />
    </main>
  );
}
