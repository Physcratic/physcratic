"use client";

import Link from "next/link";
import useSWR from "swr";
import { fetchJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { solveTokens } from "./solve-ui";

export function Contests() {
  const { data: access } = useSWR<{ canManage: boolean }>("/api/contests/access", fetchJson);
  return (
    <div className={`flex flex-col gap-4 ${solveTokens}`}>
      {access?.canManage && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button asChild variant="outline"><Link href="/dashboard/contests/manage">Manage contests</Link></Button>
        </div>
      )}
      <p className="text-sm text-muted-foreground">Coming soon</p>
    </div>
  );
}
