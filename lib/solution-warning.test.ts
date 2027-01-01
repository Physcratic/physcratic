import { test } from "node:test";
import assert from "node:assert/strict";
import { solutionWarningCopy, warnBeforeSolution, type SolutionWarningState } from "./solution-warning";
import { awardPoints } from "./practice-points";

const earning: SolutionWarningState = { signedIn: true, pointsEnabled: true, solvedForPoints: false, available: 120, openedBefore: false };

test("warns only a signed-in student with points on, before a solve and before any opening", () => {
  assert.equal(warnBeforeSolution(earning), true);
  assert.equal(warnBeforeSolution({ ...earning, signedIn: false }), false, "guests");
  assert.equal(warnBeforeSolution({ ...earning, pointsEnabled: false }), false, "flag off");
  assert.equal(warnBeforeSolution({ ...earning, solvedForPoints: true }), false, "already solved");
  assert.equal(warnBeforeSolution({ ...earning, openedBefore: true }), false, "second opening");
  assert.equal(warnBeforeSolution({ ...earning, available: 0 }), false, "opened on an earlier visit");
  assert.equal(warnBeforeSolution({ ...earning, available: null }), false, "cannot earn points");
});

test("the copy is plain and keeps the copy rules", () => {
  assert.deepEqual(Object.values(solutionWarningCopy), [
    "Open the solution?",
    "You won't earn practice points for this problem if you open the solution before solving it.",
    "Keep trying",
    "Open solution",
  ]);
  for (const text of Object.values(solutionWarningCopy)) assert.doesNotMatch(text, /[\u2013\u2014;\u00b7\u2022]/);
});

test("keeping the solution closed keeps the points, and opening it makes the solve pay 0", () => {
  const solve = (solutionOpened: boolean) => awardPoints({ rating: 1000, level: null, parts: [{ wrongAnswers: 0, solutionOpened }] });
  assert.equal(solve(false), 100);
  assert.equal(solve(true), 0);
});
