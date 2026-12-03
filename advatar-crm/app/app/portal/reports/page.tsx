import { redirect } from "next/navigation";

/** Reports are listed on the Content Hub. */
export default function PortalReportsPage() {
  redirect("/app/portal/content#reports");
}
