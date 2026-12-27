"use server";

import { redirect } from "next/navigation";
import { forgetDevice } from "@/lib/alerts/sign-out";
import { createClient } from "@/lib/supabase/server";

export async function signOutAction() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // This phone or computer stops getting alerts. Never a reason to stay signed in.
  if (user) await forgetDevice(user.id).catch(() => {});
  await supabase.auth.signOut();
  redirect("/login");
}
