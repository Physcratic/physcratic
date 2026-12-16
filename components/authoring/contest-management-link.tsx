"use client";

import Link from "next/link";
import useSWR from "swr";
import { fetchJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

export function ContestManagementLink() {
  const { data } = useSWR<{ canManage: boolean }>("/api/contests/access", fetchJson);
  if (data?.canManage !== true) return null;
  return <Button asChild variant="outline" className="self-start">
    <Link href="/dashboard/contests/manage">Manage contests</Link>
  </Button>;
}
