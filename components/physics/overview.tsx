"use client";

import type { Problem } from "@/lib/physics";
import dynamic from "next/dynamic";
import { CoachingCard } from "./coaching-card";
import { DashboardHighlights } from "./dashboard-highlights";
import { ProblemHistory } from "./problem-history";
import { RatingCard } from "./rating-card";
import { cn } from "@/lib/utils";

const FavouriteHistory = dynamic(() => import("./favourite-history").then(m => m.FavouriteHistory));
const PracticeCard = dynamic(() => import("@/components/practice-points/practice-card").then(m => m.PracticeCard));

export function Overview({ onOpen, favouritesEnabled = false, pointsEnabled = false }: { onOpen: (problem: Problem) => void; favouritesEnabled?: boolean; pointsEnabled?: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <div className={cn("flex min-w-0 flex-col", pointsEnabled ? "gap-8" : "gap-5")}>
        <DashboardHighlights />
        {pointsEnabled && <PracticeCard />}
        <RatingCard horizontal />
        <CoachingCard />
      </div>
      <ProblemHistory onOpen={onOpen} />
      {favouritesEnabled && <FavouriteHistory />}
    </div>
  );
}
