"use client";

import { FestiveSnowman } from "@/components/festive";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { viewTitles, type Problem, type View } from "@/lib/physics";
import dynamic from "next/dynamic";
import { Rankings, RANKINGS_COMING_SOON } from "@/components/physics/rankings";
import { RANKINGS_SEARCH_MAX_LENGTH } from "@/lib/rankings";

// Each view is its own chunk, so a page downloads only the view it shows. The server still renders the view into the HTML,
// so the first paint is unchanged. The home page imports this file for signed-in visitors only, and without this split a
// signed-out visitor downloaded the Lobby, the library, Contests and the guide too.
const Overview = dynamic(() => import("@/components/physics/overview").then((m) => m.Overview));
const ProblemLibrary = dynamic(() => import("@/components/physics/problem-library").then((m) => m.ProblemLibrary));
const LearningGuide = dynamic(() => import("@/components/physics/learning-guide").then((m) => m.LearningGuide));
const Contests = dynamic(() => import("@/components/physics/contests").then((m) => m.Contests));

const subtitles: Partial<Record<View, string>> = {
  contests: "Upcoming and past contests.",
  guide: "How Physcratic works.",
};

export default function Content({
  view,
  topic,
  query,
  discovery,
  initialReading = false,
  completionsEnabled = false,
  favouritesEnabled = false,
  pointsEnabled = false,
}: {
  view: View;
  topic?: string;
  query?: string;
  discovery?: ReactNode;
  initialReading?: boolean;
  completionsEnabled?: boolean;
  favouritesEnabled?: boolean;
  pointsEnabled?: boolean;
}) {
  const router = useRouter();
  const [rankingSearch, setRankingSearch] = useState("");
  // A guided problem open in the library is the page, so its title is the h1 and this heading steps aside.
  // The server already knows from the URL, so the server HTML never has two h1 elements while the library chunk loads.
  const [reading, setReading] = useState(initialReading);
  const PageTitle = reading ? "p" : "h1";
  function openProblem(problem: Problem) {
    router.push(`/dashboard/problems/${problem.id}`);
  }

  return (
    <div className="workspace-enter flex flex-col gap-7">
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        {view === "overview" && <FestiveSnowman className="-top-3 right-0 h-14 w-[51px] md:-bottom-9 md:right-6 md:top-auto md:h-28 md:w-[102px]" />}
        <div className="flex flex-col gap-2">
          <PageTitle data-festive-title="" className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">
            {topic || viewTitles[view]}
          </PageTitle>
          {discovery ?? (subtitles[view] && <p className="text-sm leading-relaxed text-muted-foreground">
            {subtitles[view]}
          </p>)}
        </div>
        {view === "rankings" && !RANKINGS_COMING_SOON && (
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
        <Overview onOpen={openProblem} favouritesEnabled={favouritesEnabled} pointsEnabled={pointsEnabled} />
      )}
      {view === "problems" && (
        <ProblemLibrary topic={topic} query={query} onOpen={openProblem} onReadingChange={setReading} completionsEnabled={completionsEnabled} favouritesEnabled={favouritesEnabled} />
      )}
      {view === "contests" && <Contests />}
      {view === "rankings" && (
        <Rankings search={rankingSearch} onSearchChange={setRankingSearch} />
      )}
      {view === "guide" && <LearningGuide />}
    </div>
  );
}
