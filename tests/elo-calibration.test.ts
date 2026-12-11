import assert from "node:assert/strict";
import test from "node:test";
import { update, season } from "../scripts/elo-calibration";
import { calculateArenaElo } from "../lib/arena-elo";
const scores = (marks: number[]) => [3,5,6].map((maxMarks,i) => ({maxMarks, difficulty: [900,1200,1500][i], marks: marks[i]}));
test("current model uses the application formula and both variants distinguish zero marks from absence", () => {
  const zero = scores([0,0,0]);
  for (const m of ["current","weighted"] as const) {
    assert.equal(update(m,1200,null),1200);
    assert.ok(update(m,1200,zero)<1200);
    assert.ok(update(m,1200,scores([3,5,6]))>1200);
  }
  assert.equal(update("current",1200,zero),calculateArenaElo(1200,zero).rating);
});
test("identical prior rating and equal total marks give identical weighted updates", () => {
  const a = scores([2,5,0]), b = scores([1,2,4]); // Sample-09 and Sample-04.
  assert.equal(update("current",1200,a),1204);
  assert.equal(update("current",1200,b),1198);
  assert.equal(update("weighted",1200,a),update("weighted",1200,b));
  assert.equal(update("weighted",1200,a),1205);
});
test("paired simulation is repeatable and includes solo fields, no-shows and held-out rounds", () => {
  const run = season(421,"scaled");
  assert.deepEqual(run,season(421,"scaled"));
  assert.ok(run.solo>0 && run.noShows>0 && run.heldOutPlayerRounds>0);
  assert.ok(run.current.problemRMSE>0 && run.weighted.contestRMSE>0);
});
