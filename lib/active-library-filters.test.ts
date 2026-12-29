import test from "node:test";
import assert from "node:assert/strict";
import { activeFilterChips } from "./active-library-filters";
import { ratingBands } from "./rating-bands";

test("no filters on gives no chips", () => {
  assert.deepEqual(activeFilterChips({ topic: "all", competition: "", difficulty: "all", catalog: true }), []);
});

test("each filter that is on gives one chip that clears only itself", () => {
  const band = ratingBands[1];
  const chips = activeFilterChips({ topic: "Waves", competition: " IPhO 2025 ", difficulty: band.id, catalog: true });
  assert.deepEqual(chips, [
    { key: "tag", label: "Waves", clear: { tag: "all" } },
    { key: "competition", label: "IPhO 2025", clear: { competition: "" } },
    { key: "difficulty", label: band.name, clear: { difficulty: "all" } },
  ]);
});

test("competition is ignored outside the archive tab, and unrated has its own label", () => {
  assert.deepEqual(activeFilterChips({ topic: "all", competition: "IPhO", difficulty: "unrated", catalog: false }), [
    { key: "difficulty", label: "Unrated", clear: { difficulty: "all" } },
  ]);
  assert.deepEqual(activeFilterChips({ topic: "all", competition: "   ", difficulty: "all", catalog: true }), []);
});

