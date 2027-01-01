import assert from "node:assert/strict";
import test from "node:test";
import { nextByRating, shownRating } from "./practice-points-next";

const catalogue = [
  { id: "a", rating: 1200 }, { id: "b", rating: 1500 }, { id: "c", rating: 1650 }, { id: "d", rating: 1350 }, { id: "e", rating: 1650 },
];

test("the nearest rating wins", () => {
  assert.equal(nextByRating(catalogue, 1480, new Set())?.id, "b");
  assert.equal(nextByRating(catalogue, 1210, new Set())?.id, "a");
});

test("a tie goes to the higher rating, then to catalogue order", () => {
  assert.equal(nextByRating(catalogue, 1425, new Set())?.id, "b");
  assert.equal(nextByRating(catalogue, 1650, new Set(["b"]))?.id, "c");
  assert.equal(nextByRating(catalogue, 1700, new Set())?.id, "c");
});

test("the problem just solved and the student's solved problems are skipped", () => {
  assert.equal(nextByRating(catalogue, 1500, new Set(["b"]))?.id, "c");
  assert.equal(nextByRating(catalogue, 1500, new Set(["b", "c"]))?.id, "e");
  assert.equal(nextByRating(catalogue, 1500, new Set(["b", "c", "e"]))?.id, "d");
  assert.equal(nextByRating(catalogue, 1500, new Set(catalogue.map(item => item.id))), null);
  assert.equal(nextByRating([], 1500, new Set()), null);
});

test("a shown community rating is read like the library reads it", () => {
  assert.equal(shownRating("1450"), 1450);
  assert.equal(shownRating("1,450"), 1450);
  assert.equal(shownRating(" ~1 450 "), 1450);
  assert.equal(shownRating("4000"), 4000);
  for (const label of [null, undefined, "", "4001", "12345", "~~1200", "about 1200", "1200+", "-5", "1.5"]) assert.equal(shownRating(label), null, String(label));
});
