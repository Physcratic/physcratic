import { ratingBands } from "./rating-bands";

/** The filter values that the Filters sheet holds. Search is not here: its box stays on the page. */
export type ActiveFilterInput = { topic: string; competition: string; difficulty: string; catalog: boolean };

/** One removable chip under the Filters button, with the URL change that removes it. */
export type ActiveFilterChip = { key: "tag" | "competition" | "difficulty"; label: string; clear: { tag: "all" } | { competition: "" } | { difficulty: "all" } };

/** The filters that are on, in the order the sheet lists them. Competition only counts on the archive tab, where it applies. */
export function activeFilterChips({ topic, competition, difficulty, catalog }: ActiveFilterInput): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  if (topic !== "all") chips.push({ key: "tag", label: topic, clear: { tag: "all" } });
  const trimmed = competition.trim();
  if (catalog && trimmed) chips.push({ key: "competition", label: trimmed, clear: { competition: "" } });
  if (difficulty !== "all") {
    const label = difficulty === "unrated" ? "Unrated" : ratingBands.find((band) => band.id === difficulty)?.name ?? "Rating band";
    chips.push({ key: "difficulty", label, clear: { difficulty: "all" } });
  }
  return chips;
}

