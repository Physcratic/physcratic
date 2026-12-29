import assert from "node:assert/strict";
import test from "node:test";
import { streakMilestone } from "./practice-points";
import { awardWords, goalWords, milestoneTitle, solveEvents, todaySolved } from "./practice-points-moment";
import type { PracticeSummary } from "./practice-points-contracts";

const award = { points: 150, hintsOpened: 0, solutionOpened: false, authorLimited: false };

test("only a change seen on this visit is a moment", () => {
  assert.deepEqual(solveEvents({ award: false, today: false }, { award: true, today: true }), { solved: true, firstPartToday: true });
  assert.deepEqual(solveEvents({ award: false, today: true }, { award: true, today: true }), { solved: true, firstPartToday: false });
  assert.deepEqual(solveEvents({ award: false, today: false }, { award: false, today: true }), { solved: false, firstPartToday: true });
  // Already solved, or not read yet, on load.
  assert.deepEqual(solveEvents({}, { award: true, today: true }), { solved: false, firstPartToday: false });
  assert.deepEqual(solveEvents({ award: true, today: true }, { award: true, today: true }), { solved: false, firstPartToday: false });
});

test("milestones are 1, 3, 7, 14 and 30 days", () => {
  assert.deepEqual([0, 1, 2, 3, 6, 7, 8, 14, 29, 30, 31, 60].map(streakMilestone), [null, 1, null, 3, null, 7, null, 14, null, 30, null, null]);
  assert.equal(milestoneTitle(1), "First streak day");
  assert.equal(milestoneTitle(7), "7 day streak");
});

test("award words name the help used and never blame", () => {
  assert.deepEqual(awardWords(award), { points: "150 points", detail: "No hints used." });
  assert.deepEqual(awardWords({ ...award, points: 1, hintsOpened: 1 }), { points: "1 point", detail: "With one hint used." });
  assert.equal(awardWords({ ...award, hintsOpened: 2, solutionOpened: true }).detail, "With 2 hints used and the solution opened for some parts.");
  assert.equal(awardWords({ ...award, authorLimited: true }).detail, "No hints used. Points are lower after five problems by the same author in a day.");
  assert.deepEqual(awardWords({ ...award, points: 0, solutionOpened: true }), { points: null, detail: "No points, because the solution was opened first." });
  assert.deepEqual(awardWords({ ...award, points: 0 }), { points: null, detail: "No points this time." });
});

test("today and the goal read from the summary", () => {
  const week = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]
    .map(day => ({ day, points: 0, state: day === "2026-12-29" ? "solved" as const : "next" as const }));
  const summary = (points: number, day = "2026-12-29"): PracticeSummary => ({
    total: points, streak: 1, freezeUsed: false, today: { day, points, goal: 60 }, nextGoal: null, week, timeZone: "UTC", zoneMayChange: false,
  });
  assert.equal(todaySolved(summary(0)), true);
  assert.equal(todaySolved(summary(0, "2026-12-30")), false);
  assert.deepEqual(goalWords(summary(1250)), { title: "Goal reached", detail: "60 point daily goal" });
  assert.deepEqual(goalWords(summary(40)), { title: "Daily goal", detail: "40 of 60 points today" });
});
