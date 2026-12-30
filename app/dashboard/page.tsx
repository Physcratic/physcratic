import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Dashboard from "@/components/kokonutui/dashboard";
import {
  dashboardMetadata,
  parseDashboardParams,
  problemListRedirect,
  type DashboardParams,
} from "@/lib/dashboard-route";

type Props = { searchParams: Promise<DashboardParams> };

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const params = await searchParams;
  // The home page (/) is the public front door. The dashboard is the signed-in app, so it is not indexed. Its links still work.
  return { ...dashboardMetadata(parseDashboardParams(params), params), robots: { index: false, follow: true } };
}

export default async function DashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  // Temporary (307), so nothing is cached for good while the navigation is still changing.
  const list = problemListRedirect(params);
  if (list) redirect(list);
  const { view, topic, query } = parseDashboardParams(params);
  return (
    <>
      <Dashboard view={view} topic={topic} query={query} />
    </>
  );
}
