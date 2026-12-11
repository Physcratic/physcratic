import assert from "node:assert/strict";
import test from "node:test";
import { checkSweepResults, fixedSample, fullRunPaths, maxShards, planSweep, problemsPerShard, selectKeyedProblems, sessions, shardCount, shardIds, shardKeyedProblems } from "./native-olympiad-selection.mjs";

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

// Sharding. Ids stand in for keyed problems, numbered so every count from 1 to past the cap is covered.
const keyed = (n: number) => Array.from({ length: n }, (_, i) => "p" + String(i).padStart(3, "0"));
const passing = (plan: ReturnType<typeof planSweep>) =>
  plan.shards.flatMap(s => sessions.map(session => ({ shard: s.shard, session, ids: s.ids, checks: 9 })));

test("every selected problem lands in exactly one shard, in list order, with shard sizes at most one apart", () => {
  for (let n = 1; n <= problemsPerShard * maxShards + 40; n++) {
    const ids = keyed(n);
    const shards = shardKeyedProblems(ids);
    assert.equal(shards.length, shardCount(n));
    const flat = shards.flat();
    assert.equal(flat.length, n);
    assert.deepEqual([...flat].sort(), ids);
    for (const s of shards) assert.deepEqual(s, [...s].sort(), "a shard keeps list order");
    const sizes = shards.map(s => s.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, String(n));
    assert.ok(sizes.every(size => size > 0), String(n));
  }
});
test("shard count grows with the selection and stops at the cap", () => {
  assert.equal(shardCount(1), 1);
  assert.equal(shardCount(fixedSample.length + 3), 1, "a sample run stays in one job");
  assert.equal(shardCount(problemsPerShard), 1);
  assert.equal(shardCount(problemsPerShard + 1), 2);
  assert.equal(shardCount(127), 4);
  assert.equal(shardCount(143), 4, "127 keys plus the 16 coming");
  assert.equal(shardCount(problemsPerShard * maxShards), maxShards);
  assert.equal(shardCount(5000), maxShards);
  assert.throws(() => shardCount(0));
  assert.throws(() => shardKeyedProblems(["a", "a"]));
});
test("shards deal the list round robin by index", () => {
  assert.deepEqual(shardKeyedProblems(keyed(10), 4), [["p000", "p004", "p008"], ["p001", "p005", "p009"], ["p002", "p006"], ["p003", "p007"]]);
});
test("the plan names each shard by number and keeps the selection and its reason", () => {
  const ids = keyed(127);
  const plan = planSweep(ids, "why");
  assert.equal(plan.reason, "why");
  assert.deepEqual(plan.ids, ids);
  assert.deepEqual(plan.shards.map(s => s.shard), [1, 2, 3, 4]);
  assert.deepEqual(shardIds(plan, 2), plan.shards[1].ids);
  assert.throws(() => shardIds(plan, 0));
  assert.throws(() => shardIds(plan, 5));
  assert.throws(() => shardIds(null, 1));
});
test("the final check passes only when every shard ran its own problems in both sessions", () => {
  const plan = planSweep(keyed(127), "why");
  assert.deepEqual(checkSweepResults(plan, passing(plan)), []);
  const missingShard = passing(plan).filter(r => r.shard !== 3);
  assert.deepEqual(checkSweepResults(plan, missingShard), ["shard 3 has no passing verified result", "verified never ran " + plan.shards[2].ids.join(" "),
    "shard 3 has no passing guest result", "guest never ran " + plan.shards[2].ids.join(" ")]);
  const missingGuest = passing(plan).filter(r => !(r.shard === 1 && r.session === "guest"));
  assert.ok(checkSweepResults(plan, missingGuest).includes("shard 1 has no passing guest result"));
  const duplicated = [...passing(plan), passing(plan)[0]];
  assert.ok(checkSweepResults(plan, duplicated).includes("shard 1 reported verified 2 times"));
  const swapped = passing(plan).map(r => r.shard === 2 ? { ...r, ids: r.ids.slice(1) } : r);
  assert.ok(checkSweepResults(plan, swapped).includes("shard 2 ran different verified problems than planned"));
  const noChecks = passing(plan).map(r => r.shard === 4 ? { ...r, checks: 0 } : r);
  assert.ok(checkSweepResults(plan, noChecks).includes("shard 4 reported no guest checks"));
  const stranger = [...passing(plan), { shard: 5, session: "verified", ids: [], checks: 1 }];
  assert.ok(checkSweepResults(plan, stranger).includes("1 results name a shard or session outside the plan"));
  assert.ok(checkSweepResults({ ...plan, total: 5 }, passing(plan)).includes("the plan has 4 shards, expected 5"));
  const overlap = { ...plan, shards: plan.shards.map(s => s.shard === 1 ? { ...s, ids: [...s.ids, plan.shards[1].ids[0]] } : s) };
  assert.ok(checkSweepResults(overlap, passing(overlap)).includes("the plan lists a problem in two shards"));
  assert.ok(checkSweepResults(plan, []).length > 0);
});
test("sharding leaves selection unchanged: the planned ids are the selected ids in the same order", () => {
  for (const files of [[], ["public/corpus/grading/eupho-2019-t1.json"], ["lib/answer-reader.ts"], null]) {
    const selected = pick(files);
    const plan = planSweep(selected, "why");
    assert.deepEqual(plan.ids, selected);
    assert.deepEqual(plan.shards.flatMap(s => s.ids).sort(), [...selected].sort());
  }
});
