import assert from "node:assert/strict";
import test from "node:test";
import { fixedSample, fullRunPaths, selectKeyedProblems } from "./native-olympiad-selection.mjs";

const ids = [...fixedSample, "eupho-2019-t1", "eupho-2020-t2", "apho-2018-t1", "ipho-2014-t1"];
const definitions = ids.map(problemId => ({ problemId }));
const nativeIds = new Set(ids.filter(id => !["apho-2018-t1", "ipho-2014-t1"].includes(id)));
const pick = (files: string[] | null, all = false) => selectKeyedProblems({ files, definitions, nativeIds, all }).selected.map((d: { problemId: string }) => d.problemId);

test("a change to grading code, the grade route or the answer UI opens every keyed problem", () => {
  for (const file of ["lib/archive-grading.ts", "lib/archive-grading/catalog.ts", "lib/archive-grading/definitions.ts", "lib/archive-grading-contracts.ts",
    "lib/archive-grading-request.ts", "lib/archive-grade-rate-limit.ts", "lib/answer-reader.ts", "lib/sampled-check.ts", "app/api/archive-grade/route.ts",
    "components/physics/archive-answer-panel.tsx", "components/physics/answer-check-form.tsx", "components/physics/imported-problem-reader.tsx",
    "tests/native-olympiad.browser.mjs", "tests/native-olympiad-harness.tsx", "tests/native-olympiad-selection.mjs"])
    assert.deepEqual(pick(["README.md", file]), ids, file);
  assert.equal(fullRunPaths.length, 14);
});
test("a key or definition change opens the fixed sample, the first key only problem and the changed problems", () => {
  assert.deepEqual(pick([]), [...fixedSample, "apho-2018-t1"]);
  assert.deepEqual(pick(["public/corpus/grading/eupho-2019-t1.json", "public/corpus/english-problems/ipho-2014-t1.json", "lib/olympiad/keys-ipho-2014-2019.ts"]),
    [...fixedSample, "eupho-2019-t1", "apho-2018-t1", "ipho-2014-t1"]);
  // Look alike paths do not trigger a full run.
  assert.deepEqual(pick(["lib/archive-grading-extra.ts", "components/physics/archive-answer-panel.test.tsx", "lib/answer-reader.test.ts"]), [...fixedSample, "apho-2018-t1"]);
});
test("an unreadable diff or an explicit request opens every keyed problem", () => {
  assert.deepEqual(pick(null), ids);
  assert.deepEqual(pick([], true), ids);
});
