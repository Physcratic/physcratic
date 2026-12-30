"use client";
import React, { createContext, useContext, type ReactNode } from "react";
import { Award, Check } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { badgeProgressText, practiceBadgeDefinitions, topicTarget } from "@/lib/practice-badges";
import { physicsTopics } from "@/lib/physics-taxonomy";
import { usePracticeBadges } from "@/hooks/use-practice-points";
import { Button } from "@/components/ui/button";
import { LoadingLines } from "@/components/loading-lines";
import { SectionHeader, settingsCard } from "@/components/account/settings-section";

/** Set by the Settings page from PRACTICE_POINTS_ENABLED. Off everywhere else, so nothing shows or loads. */
const PracticeBadgesFlag = createContext(false);
export function PracticeBadgesProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <PracticeBadgesFlag.Provider value={enabled}>{children}</PracticeBadgesFlag.Provider>;
}

/** Private practice badges in Settings, for the signed-in student only. */
export function PracticeBadgesSlot() {
  const enabled = useContext(PracticeBadgesFlag);
  const { data } = authClient.useSession();
  const account = data?.user?.id;
  return enabled && account ? <PracticeBadgesCard key={account} account={account} /> : null;
}

const topicLabel = (id: string) => physicsTopics.find(topic => topic.id === id)!.label;

export function PracticeBadgesCard({ account }: { account: string }) {
  const { data, error, isLoading, mutate } = usePracticeBadges(account);
  return <section id="practice-badges" aria-labelledby="practice-badges-heading" className={settingsCard}>
    <SectionHeader id="practice-badges-heading" icon={Award} tone="achievement" title="Practice badges"
      description="Only you can see these. They come from your practice points and streak. Problems where you opened the solution first don’t count." />
    {isLoading ? <LoadingLines label="Loading practice badges…" />
      : error || !data ? <div className="space-y-4">
        <p role="alert" className="text-sm">Practice badges could not be loaded.</p>
        <Button variant="outline" onClick={() => mutate()}>Retry practice badges</Button>
      </div>
      : <>
        <ul className="grid gap-4 sm:grid-cols-2" aria-label="Practice badges">
          {data.badges.map(state => {
            const badge = practiceBadgeDefinitions.find(item => item.id === state.id)!;
            return <li key={state.id} className={`min-w-0 space-y-2 rounded-xl border p-4 ${state.earned ? "border-amber/60 bg-amber-tint/40" : ""}`}>
              <p className="flex items-center gap-2 text-sm font-medium">
                {state.earned ? <Check aria-hidden="true" className="size-4 shrink-0 text-amber-ink" /> : <Award aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                {badge.name}
              </p>
              <p className="text-xs leading-5 text-muted-foreground">{badge.description}</p>
              <p className="text-sm">{state.earned ? "Earned" : <>Progress: {badgeProgressText(state)}</>}{badge.family === "topics" && !state.earned && " topics"}</p>
              {badge.family === "topics" && !state.earned && <ul className="space-y-1 text-xs leading-5 text-muted-foreground" aria-label="Solves in each topic">
                {data.topics.map(topic => <li key={topic.id}>{topicLabel(topic.id)}: {Math.min(topic.solved, topicTarget)} of {topicTarget}</li>)}
              </ul>}
            </li>;
          })}
        </ul>
        <p className="text-sm leading-6 text-muted-foreground">Practice badges are private for now. They can’t be shown on your public profile.</p>
      </>}
  </section>;
}
