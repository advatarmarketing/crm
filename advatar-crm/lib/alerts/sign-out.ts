import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/** Signing out: this phone or computer stops getting alerts. */
export async function forgetDevice(userId: string): Promise<void> {
  const id = cookies().get("alert_device")?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (createAdminClient() as any).from("push_devices").delete().eq("id", id).eq("user_id", userId);
  cookies().delete("alert_device");
}
