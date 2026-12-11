"use client";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import useSWR from "swr";
import { ContestAccountBoundary } from "@/components/contests/contest-account-boundary";
import { Button } from "@/components/ui/button";
import { fetchJson } from "@/lib/api-client";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { ContestSheet } from "./contest-sheet";

const OrganizerWorkspace = dynamic(() => import("@/components/contests/contest-admin").then(m => m.ContestAdminWorkspace), {
  loading: () => <p role="status">Loading contest management…</p>,
});

export function StudioOrganizerTools() {
  const { data, error, isLoading, mutate } = useSWR<{ canManage: boolean }>("/api/contests/access", fetchJson);
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  if (error) return <div role="alert" className={ds.layout.section}>Online contest access could not be checked.
    <Button variant="outline" onClick={() => void mutate()}>Retry access check</Button></div>;
  if (isLoading || !data) return <p role="status">Checking online contest access…</p>;
  if (!data.canManage) return <p className={typography.body}>You can share a contest sheet. Hosting an online contest requires organizer access.</p>;
  return <section className={ds.layout.section} aria-labelledby="online-contests">
    <h2 id="online-contests" className={typography.sectionTitle}>Online contests</h2>
    <p className={typography.body}>Create a draft, choose problems, set a start time and review it before publishing.</p>
    <div className={ds.layout.inline}><Button aria-expanded={open} aria-controls="online-workspace" onClick={() => { setVisited(true); setOpen(!open); }}>
      {open ? "Hide online contests" : "Create or manage online contests"}</Button></div>
    <div id="online-workspace" hidden={!open}>{visited && <OrganizerWorkspace embedded />}</div>
  </section>;
}


export function StudioContestTools({ userId }: { userId: string }) {
  return <main id="author-main" tabIndex={-1} className={ds.layout.page}>
    <div className={ds.layout.section}><div><Button asChild variant="outline"><Link href="/dashboard/author">Back to Studio</Link></Button></div>
      <h1 className={typography.pageTitle}>Create a contest</h1></div>
    <ContestAccountBoundary expectedUserId={userId}>
      <StudioOrganizerTools />
      <ContestSheet userId={userId} />
    </ContestAccountBoundary>
  </main>;
}
