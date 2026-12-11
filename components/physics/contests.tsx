"use client";

import dynamic from "next/dynamic";
import { isLocalCompetitionPreviewEnabled } from "@/lib/local-competition-preview";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { solveTokens } from "./solve-ui";

const LocalContests = dynamic(() => import("./local-contests").then(module => module.LocalContests));

export function Contests({ enabled = isLocalCompetitionPreviewEnabled() }: { enabled?: boolean } = {}) {
  if (enabled) return <LocalContests />;
  return (
    <div className={`flex flex-col gap-7 ${solveTokens}`}>
      <section className="flex flex-col gap-4" aria-labelledby="published-contests-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="published-contests-title" className="text-lg font-medium tracking-tight">Published contests</h2>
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
