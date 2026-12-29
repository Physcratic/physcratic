/**
 * The Next problem after a solve. Pure, so it can be tested without the catalogue.
 * The choice uses only the rating of the problem just solved, and the student's own solved problems to skip them.
 * It never uses the hidden level.
 */
export type RatedProblem = { id: string; rating: number };

/** Nearest rating first, then the higher rating, then catalogue order. Null when every candidate is skipped. */
export function nextByRating(candidates: readonly RatedProblem[], rating: number, skip: ReadonlySet<string>): RatedProblem | null {
  let best: RatedProblem | null = null;
  for (const candidate of candidates) {
    if (skip.has(candidate.id)) continue;
    if (!best) { best = candidate; continue; }
    const distance = Math.abs(candidate.rating - rating), bestDistance = Math.abs(best.rating - rating);
    if (distance < bestDistance || (distance === bestDistance && candidate.rating > best.rating)) best = candidate;
  }
  return best;
}

/**
 * The rating a community problem shows, read the way `authoredRatingSql` reads it: commas and spaces dropped,
 * one leading "~" allowed, then one to four digits up to 4000. Anything else has no rating.
 */
export function shownRating(label: string | null | undefined) {
  const text = (label ?? "").replace(/[,\s]/g, "").replace(/^~/, "");
  if (!/^[0-9]{1,4}$/.test(text)) return null;
  const value = Number(text);
  return value <= 4000 ? value : null;
}
