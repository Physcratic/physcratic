import assert from "node:assert/strict";
import test from "node:test";
import { nextShown, outOfMode, parseTourMode, previousShown, stepApplies, stepCounter, type ModeAware } from "./tour-steps";
import { tours } from "../components/tour/tours";

const steps: ModeAware[] = [
  { id: "pdf", modes: ["pdf"] },
  { id: "main", modes: ["steps"] },
  { id: "question" },
  { id: "picture", modes: ["steps"] },
  { id: "answer" },
  { id: "publish" },
];
const walk = (list: readonly ModeAware[], mode: "steps" | "pdf", gone?: ReadonlySet<string>) => {
  const ids: string[] = [];
  for (let i = nextShown(list, mode, -1, gone); i < list.length; i = nextShown(list, mode, i, gone)) ids.push(list[i].id);
  return ids;
};

test("a step outside the page's mode is skipped, both ways", () => {
  assert.deepEqual(walk(steps, "steps"), ["main", "question", "picture", "answer", "publish"]);
  assert.deepEqual(walk(steps, "pdf"), ["pdf", "question", "answer", "publish"]);
  assert.equal(previousShown(steps, "pdf", 4), 2);
  assert.equal(previousShown(steps, "pdf", 2), 0);
  assert.equal(previousShown(steps, "steps", 1), -1);
  assert.ok(outOfMode(steps[1], "pdf"));
  assert.ok(!outOfMode(steps[1], null), "a page that has not said its mode skips nothing yet");
  assert.ok(!stepApplies(steps[1], null), "and shows nothing that belongs to one mode");
});

test("a step whose target was not on the page is skipped and not counted", () => {
  // Mutation check: a step that points at nothing. Removing the skip makes "nowhere" show up in the walk.
  const withMissing: ModeAware[] = [...steps.slice(0, 3), { id: "nowhere" }, ...steps.slice(3)];
  const gone = new Set(["nowhere"]);
  assert.deepEqual(walk(withMissing, "pdf", gone), ["pdf", "question", "answer", "publish"]);
  assert.deepEqual(stepCounter(withMissing, "pdf", 5, gone), { position: 3, total: 4 });
  assert.equal(previousShown(withMissing, "pdf", 5, gone), 2);
});

test("the counter counts only the steps shown", () => {
  assert.deepEqual(stepCounter(steps, "pdf", 0), { position: 1, total: 4 });
  assert.deepEqual(stepCounter(steps, "pdf", 5), { position: 4, total: 4 });
  assert.deepEqual(stepCounter(steps, "steps", 1), { position: 1, total: 5 });
  assert.deepEqual(stepCounter(steps, "steps", 5), { position: 5, total: 5 });
});

test("only known modes are read", () => {
  assert.equal(parseTourMode("pdf"), "pdf");
  assert.equal(parseTourMode("steps"), "steps");
  assert.equal(parseTourMode("advanced"), null);
  assert.equal(parseTourMode(null), null);
});

test("the Studio tour in each mode, and its last card", () => {
  const studio = tours.studio.steps;
  assert.deepEqual(walk(studio, "steps"), ["main", "question", "equation", "typing", "picture", "move", "answer", "try", "solution", "source", "difficulty", "more", "publish"]);
  assert.deepEqual(walk(studio, "pdf"), ["pdf", "question", "equation", "typing", "answer", "try", "source", "difficulty", "more", "publish"]);
  assert.deepEqual(stepCounter(studio, "pdf", studio.length - 1), { position: 10, total: 10 });
  assert.deepEqual(stepCounter(studio, "steps", studio.length - 1), { position: 13, total: 13 });
  const publish = studio.at(-1)!;
  assert.equal(publish.text, "The bar at the bottom lists anything still missing. Press an item to fix it, then press Publish.");
  assert.equal(publish.modeText?.pdf, "Tick the rights box above, then press Publish.");
  assert.equal(studio.find((s) => s.id === "equation")!.text, "Press Equation, or type [[$]], to drop a formula into your text, and click a formula to change it. Press Backspace right after an automatic change, such as $ or a Greek letter, to undo it.");
  // The Welcome tour has no modes, so nothing in it is skipped for a mode.
  assert.ok(tours.welcome.steps.every((s) => !s.modes));
});
