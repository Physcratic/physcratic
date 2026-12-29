import type { PracticeProblem, PracticeSummary } from "./practice-points-contracts";

/** What a page has seen so far. Undefined until the first read arrives. */
export type MomentState = { award?: boolean; today?: boolean };

/**
 * Only a change seen during this visit counts: the award going from none to stored, and today going from nothing
 * solved to solved. Loading a page that is already solved shows nothing.
 */
export function solveEvents(before: MomentState, after: MomentState) {
  return { solved: before.award === false && after.award === true, firstPartToday: before.today === false && after.today === true };
}

export function todaySolved(summary: PracticeSummary) {
  return summary.week.find(day => day.day === summary.today.day)?.state === "solved";
}

const points = (value: number) => `${value.toLocaleString("en-US")} ${value === 1 ? "point" : "points"}`;

/** The large number and the line under it. */
export function awardWords(award: NonNullable<PracticeProblem["award"]>) {
  if (award.points === 0) {
    return { points: null, detail: award.solutionOpened ? "No points, because the solution was opened first." : "No points this time." };
  }
  const help = [
    award.hintsOpened > 0 && (award.hintsOpened === 1 ? "one hint used" : `${award.hintsOpened} hints used`),
    award.solutionOpened && "the solution opened for some parts",
  ].filter(Boolean).join(" and ");
  const detail = help ? `With ${help}.` : "No hints used.";
  return { points: points(award.points), detail: award.authorLimited ? `${detail} Points are lower after five problems by the same author in a day.` : detail };
}

export function milestoneTitle(count: number) {
  return count === 1 ? "First streak day" : `${count} day streak`;
}

export function goalWords({ today }: PracticeSummary) {
  return today.points >= today.goal
    ? { title: "Goal reached", detail: `${today.goal.toLocaleString("en-US")} point daily goal` }
    : { title: "Daily goal", detail: `${today.points.toLocaleString("en-US")} of ${today.goal.toLocaleString("en-US")} points today` };
}
