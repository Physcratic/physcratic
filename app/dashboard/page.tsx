import { redirect } from "next/navigation";
import Dashboard from "@/components/kokonutui/dashboard";
import { dashboardMetadata, dashboardViewRedirect, parseDashboardTopic, type DashboardParams } from "@/lib/dashboard-route";

type Props = { searchParams: Promise<DashboardParams> };

export const metadata = dashboardMetadata;

export default async function DashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  // Temporary (307), so nothing is cached for good while the navigation is still changing.
  const target = dashboardViewRedirect(params);
  if (target) redirect(target);
  return <Dashboard topic={parseDashboardTopic(params)} />;
}
