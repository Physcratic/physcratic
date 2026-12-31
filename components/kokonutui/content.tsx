"use client";

import { FestiveSnowman } from "@/components/festive";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { viewTitles, type Problem } from "@/lib/physics";
import dynamic from "next/dynamic";

// The Lobby is its own chunk. The home page imports this file for signed-in visitors only, and without this split a
// signed-out visitor downloaded the Lobby too. The server still renders it into the HTML, so the first paint is unchanged.
const Overview = dynamic(() => import("@/components/physics/overview").then((m) => m.Overview));

export default function Content({
  topic,
  discovery,
  favouritesEnabled = false,
  pointsEnabled = false,
}: {
  topic?: string;
  discovery?: ReactNode;
  favouritesEnabled?: boolean;
  pointsEnabled?: boolean;
}) {
  const router = useRouter();
  function openProblem(problem: Problem) {
    router.push(`/dashboard/problems/${problem.id}`);
  }

  return (
    <div className="workspace-enter flex flex-col gap-7">
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <FestiveSnowman className="-top-3 right-0 h-14 w-[51px] md:-bottom-9 md:right-6 md:top-auto md:h-28 md:w-[102px]" />
        <div className="flex flex-col gap-2">
          <h1 data-festive-title="" className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">
            {topic || viewTitles.overview}
          </h1>
          {discovery}
        </div>
      </div>
      <Overview onOpen={openProblem} favouritesEnabled={favouritesEnabled} pointsEnabled={pointsEnabled} />
    </div>
  );
}
