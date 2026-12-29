"use client";

import type { Problem } from "@/lib/physics";
import dynamic from "next/dynamic";
import { CoachingCard } from "./coaching-card";
import { DashboardHighlights } from "./dashboard-highlights";
import { ProblemHistory } from "./problem-history";
import { RatingCard } from "./rating-card";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { LobbyStart } from "./lobby-start";

const FavouriteHistory = dynamic(() => import("./favourite-history").then(m => m.FavouriteHistory));
const PracticeCard = dynamic(() => import("@/components/practice-points/practice-card").then(m => m.PracticeCard));

export function Overview({ onOpen, favouritesEnabled = false, pointsEnabled = false }: { onOpen: (problem: Problem) => void; favouritesEnabled?: boolean; pointsEnabled?: boolean }) {
  // The start comes first for everyone, so nothing moves when the session arrives. A guest gets it in place of the empty
  // rating and history boxes. Until the session is known, and when it cannot be read, the account boxes stay, so their
  // loading and retry states still show.
  const session = authClient.useSession();
  const guest = !session.isPending && !session.error && !session.data?.user;
  return (
    <div className="flex flex-col gap-8">
      <div className={cn("flex min-w-0 flex-col", pointsEnabled ? "gap-8" : "gap-5")}>
        <LobbyStart guest={guest} />
        <DashboardHighlights />
        {pointsEnabled && <PracticeCard />}
        {!guest && <RatingCard horizontal />}
        <CoachingCard />
      </div>
      {!guest && <ProblemHistory onOpen={onOpen} />}
      {favouritesEnabled && <FavouriteHistory />}
    </div>
  );
}
