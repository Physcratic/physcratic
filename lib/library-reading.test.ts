import assert from "node:assert/strict";
import { test } from "node:test";
import { corpusProblems } from "./corpus-pilot";
import { firstValueParams, guidedProblemOpen } from "./library-reading";

const known = corpusProblems[0].id;

test("a known guided exercise in the guided collection is open", () => {
  assert.equal(guidedProblemOpen(new URLSearchParams({ collection: "pilot", exercise: known })), true);
});

test("an unknown exercise, another collection or no exercise is not open", () => {
  assert.equal(guidedProblemOpen(new URLSearchParams({ collection: "pilot", exercise: "no-such-problem" })), false);
  assert.equal(guidedProblemOpen(new URLSearchParams({ collection: "arena", exercise: known })), false);
  assert.equal(guidedProblemOpen(new URLSearchParams({ collection: "pilot" })), false);
  assert.equal(guidedProblemOpen(new URLSearchParams()), false);
});

test("server search params read like URLSearchParams, first value of a repeated key", () => {
  assert.equal(guidedProblemOpen(firstValueParams({ view: "problems", collection: "pilot", exercise: known })), true);
  assert.equal(guidedProblemOpen(firstValueParams({ collection: ["pilot", "arena"], exercise: [known, "x"] })), true);
  assert.equal(guidedProblemOpen(firstValueParams({ collection: ["arena", "pilot"], exercise: known })), false);
  assert.equal(firstValueParams({}).get("exercise"), null);
  assert.equal(new URLSearchParams("collection=pilot&collection=arena").get("collection"), "pilot");
});
