"use client";

import { createContext, Suspense, useContext, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

// /coaching is prerendered, so ?goal= is read in the browser. The reader renders nothing and sits in its own empty
// Suspense boundary, so the prerendered hero is hydrated as it is and only updates once the goal is known.
const GoalContext = createContext("");

function GoalFromUrl({ onGoal }: { onGoal: (goal: string) => void }) {
  const goal = useSearchParams().get("goal") ?? "";
  useEffect(() => onGoal(goal), [goal, onGoal]);
  return null;
}

export function CoachingGoalProvider({ children }: { children: React.ReactNode }) {
  const [goal, setGoal] = useState("");
  return (
    <GoalContext.Provider value={goal}>
      <Suspense fallback={null}><GoalFromUrl onGoal={setGoal} /></Suspense>
      {children}
    </GoalContext.Provider>
  );
}

export const useCoachingGoal = () => useContext(GoalContext);
