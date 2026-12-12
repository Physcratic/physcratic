"use client";
import Link from "next/link";
import { ContestAccountBoundary } from "@/components/contests/contest-account-boundary";
import { Button } from "@/components/ui/button";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { ContestSheet } from "./contest-sheet";

export function StudioContestTools({ userId }: { userId: string }) {
  return <main id="author-main" tabIndex={-1} className={ds.layout.page}>
    <div className={ds.layout.section}><div><Button asChild variant="outline"><Link href="/dashboard/author">Back to Problem Studio</Link></Button></div>
      <h1 className={typography.pageTitle}>Create a contest sheet</h1></div>
    <ContestAccountBoundary expectedUserId={userId}>
      <ContestSheet userId={userId} />
    </ContestAccountBoundary>
  </main>;
}
