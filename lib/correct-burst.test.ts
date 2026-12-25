import assert from "node:assert/strict";
import test from "node:test";
import { CorrectBurst } from "./correct-burst";

const result = (partId: string, status: string) => ({ partId, status });

test("a check the person asked for celebrates a newly correct part, once", () => {
  const burst = new CorrectBurst();
  burst.ask([]);
  assert.equal(burst.settle([result("a", "correct"), result("b", "incorrect")]), true);
  assert.equal(burst.settle([result("a", "correct"), result("b", "incorrect")]), false, "the same results arriving again");
});

test("results that load by themselves, wrong answers and an answer that was correct already never celebrate", () => {
  const burst = new CorrectBurst();
  assert.equal(burst.settle([result("a", "correct")]), false, "a saved attempt loads");
  burst.ask([]);
  assert.equal(burst.settle([result("a", "incorrect"), result("b", "self-review"), result("c", "blank")]), false);
  burst.ask(["a"]);
  assert.equal(burst.settle([result("a", "correct"), result("b", "incorrect")]), false);
  burst.ask(["a"]);
  assert.equal(burst.settle([result("a", "correct"), result("b", "correct")]), true, "a second part is new");
});

test("a failed check does not celebrate whatever loads later", () => {
  const burst = new CorrectBurst();
  burst.ask([]);
  burst.cancel();
  assert.equal(burst.settle([result("a", "correct")]), false);
});
