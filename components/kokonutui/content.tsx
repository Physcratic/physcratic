"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { viewTitles, type Problem, type View } from "@/lib/physics";
import { Overview } from "@/components/physics/overview";
import { ProblemLibrary } from "@/components/physics/problem-library";
import { LearningGuide } from "@/components/physics/learning-guide";
import { Contests } from "@/components/physics/contests";
import { Rankings } from "@/components/physics/rankings";
import { RANKINGS_SEARCH_MAX_LENGTH } from "@/lib/rankings";

const subtitles: Partial<Record<View, string>> = {
  contests: "Upcoming and past contests.",
  guide: "How Physcratic works.",
};

export default function Content({
  view,
  topic,
  query,
  discovery,
  contestsEnabled = false,
  rankingsEnabled = false,
  completionsEnabled = false,
  favouritesEnabled = false,
}: {
  view: View;
  topic?: string;
  query?: string;
  discovery?: ReactNode;
  contestsEnabled?: boolean;
  rankingsEnabled?: boolean;
  completionsEnabled?: boolean;
  favouritesEnabled?: boolean;
}) {
  const router = useRouter();
  const [rankingSearch, setRankingSearch] = useState("");
  // A guided problem open in the library is the page, so its title is the h1 and this heading steps aside.
  const [reading, setReading] = useState(false);
  const PageTitle = reading ? "p" : "h1";
  function openProblem(problem: Problem) {
    router.push(`/dashboard/problems/${problem.id}`);
  }

  return (
    <div className="workspace-enter flex flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <PageTitle className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">
            {topic || viewTitles[view]}
          </PageTitle>
          {discovery ?? (subtitles[view] && <p className="text-sm leading-relaxed text-muted-foreground">
            {subtitles[view]}
          </p>)}
        </div>
        {view === "rankings" && rankingsEnabled && (
          <Field className="w-full sm:w-72">
            <FieldLabel htmlFor="ranking-search" className="sr-only">
              Search contestants
            </FieldLabel>
            <Input
              id="ranking-search"
              type="search"
              maxLength={RANKINGS_SEARCH_MAX_LENGTH}
              value={rankingSearch}
              onChange={(event) => setRankingSearch(event.target.value)}
              placeholder="Search contestants…"
              aria-controls="rankings-table"
            />
          </Field>
        )}
      </div>
      {view === "overview" && (
        <Overview onOpen={openProblem} favouritesEnabled={favouritesEnabled} />
      )}
      {view === "problems" && (
        <ProblemLibrary topic={topic} query={query} onOpen={openProblem} onReadingChange={setReading} completionsEnabled={completionsEnabled} favouritesEnabled={favouritesEnabled} />
      )}
      {view === "contests" && <Contests enabled={contestsEnabled} />}
      {view === "rankings" && (
        <Rankings enabled={rankingsEnabled} search={rankingSearch} onSearchChange={setRankingSearch} />
      )}
      {view === "guide" && <LearningGuide />}
    </div>
  );
}
