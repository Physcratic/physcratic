"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useDashboard } from "@/hooks/use-dashboard";
import { groupPublishedContests } from "@/lib/contest-discovery";
import { requestFailureMessage } from "@/lib/request-failure";
import { Button } from "@/components/ui/button";
import { ContestAccountBoundary } from "@/components/contests/contest-account-boundary";
import { CollectionState } from "@/components/system/collection-state";
import { Panel } from "@/components/system/panel";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import type { PublishedContest } from "@/lib/dashboard-data";
import { PublishedContestCard } from "./published-contest-card";

export function LocalContests() {
  return <ContestAccountBoundary><ContestList /></ContestAccountBoundary>;
}

function ContestList() {
  const { data, error, isLoading, mutate } = useDashboard();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const contests = (data?.contests ?? []).filter(contest => contest.interactive);
  if (isLoading || now === null) return <CollectionState state="loading" message="Loading contests…" />;
  if (error) return <CollectionState state="error"
    message={requestFailureMessage(error, { lead: "Couldn't load contests." })}
    action={<Button variant="outline" onClick={() => mutate()}>Retry contests</Button>} />;
  return <ContestDiscovery contests={contests} now={now} />;
}

const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function ContestDiscovery({ contests, now }: { contests: readonly PublishedContest[]; now: number }) {
  const { live, upcoming, past } = groupPublishedContests(contests, now);
  const open = upcoming.filter(contest => contest.registrationOpen).length;
  return <div className={ds.layout.mainAndAside}>
    <div className={ds.layout.sections}>
      <Panel title="Community updates">
        <p className={`${typography.body} ${ds.text.secondary}`}>
          {live.length > 0 && (live.length === 1 ? "1 contest is live. " : `${live.length} contests are live. `)}
          {open > 0 ? `Registration is open for ${open} upcoming ${open === 1 ? "contest" : "contests"}.`
            : upcoming.length > 0 ? "Upcoming contests are scheduled. Registration is closed."
            : live.length > 0 ? "No further contests are scheduled." : "New contests will appear here when they are announced."}
        </p>
      </Panel>
      {live.length > 0 && <section aria-labelledby="contests-live" className={ds.layout.related}>
        <h2 id="contests-live" className={typography.sectionTitle}>Live now</h2>
        {live.map(contest => <PublishedContestCard key={contest.id} contest={contest} compact />)}
      </section>}
      <section aria-labelledby="contests-upcoming" className={ds.layout.related}>
        <h2 id="contests-upcoming" className={typography.sectionTitle}>Upcoming contests</h2>
        {upcoming.length ? upcoming.map(contest => <PublishedContestCard key={contest.id} contest={contest} compact />)
          : <p className={`${typography.body} ${ds.text.secondary}`}>No upcoming contests scheduled.</p>}
      </section>
    </div>
    <aside aria-labelledby="contests-past" className={ds.layout.related}>
      <h2 id="contests-past" className={typography.sectionTitle}>Past contests</h2>
      {past.length ? <ul>
        {past.map(contest => <li key={contest.id}>
          <Link className={ds.layout.rowLink} href={`/dashboard/contests/${encodeURIComponent(contest.id)}`}>
            <span className={typography.label}>{contest.name}</span>
            <span className={`${typography.meta} ${ds.text.secondary}`}>
              <time dateTime={contest.startsAt}>{dateFormatter.format(new Date(contest.startsAt))}</time>
              {contest.registered && ", review your result"}
            </span>
          </Link>
        </li>)}
      </ul> : <p className={`${typography.body} ${ds.text.secondary}`}>No past contests yet.</p>}
    </aside>
  </div>;
}
