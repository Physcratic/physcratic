import { redirect } from "next/navigation";
import { dashboardRedirect, type DashboardParams } from "@/lib/dashboard-route";

/** The old start page. Temporary (307), so nothing is cached for good while the navigation is still changing. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<DashboardParams> }) {
  redirect(dashboardRedirect(await searchParams));
}
