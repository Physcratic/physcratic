"use client";

import Link from "next/link";
import useSWR from "swr";
import { fetchJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { solveTokens } from "./solve-ui";

export function Contests() {
  const { data: access } = useSWR<{ canManage: boolean }>("/api/contests/access", fetchJson);
  return (
    <div className={`flex flex-col gap-7 ${solveTokens}`}>
      <section className="flex flex-col gap-4" aria-labelledby="published-contests-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="published-contests-title" className="text-lg font-medium tracking-tight">Published contests</h2>
          {access?.canManage && <Button asChild variant="outline"><Link href="/dashboard/contests/manage">Manage contests</Link></Button>}
        </div>
        <Card className="shadow-none">
          <CardContent className="p-0">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Coming soon</EmptyTitle>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
