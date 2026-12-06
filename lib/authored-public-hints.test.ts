import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { groupHints, parsePublicSolution, partsWithHints } from "./authored-public-hints";
import { publicSolutionPath, publicSolutionSchema } from "./authored-public-solution-contracts";
import { publicSolutionPolicy } from "./authored-solution-policy";

const problemId = randomUUID(), revisionId = randomUUID(), imageId = randomUUID();
const text = (s: string) => ({ id: randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: s }] });
const math = (latex: string) => ({ id: randomUUID(), kind: "math" as const, latex });
const image = (mediaId = imageId) => ({ id: randomUUID(), kind: "image" as const, mediaId, alt: "Bob's sketch", caption: "" });
const solution = [text("Use conservation of momentum."), math("p=mv")];
function reply(parts: Record<string, unknown>[], media: unknown[] = []) {
  return { problemId, revisionId, policy: publicSolutionPolicy, parts, media };
}
const part = (extra: Record<string, unknown>, label = "a") => ({ partId: randomUUID(), label, solution, ...extra });
const served = { id: imageId, purpose: "solution-image", mediaType: "image/png", url: publicSolutionPath(problemId, revisionId, imageId) };

test("a reply with hints keeps them and still matches the server's strict reply", () => {
  const raw = reply([part({ hints: [text("Think about Jeff on the cart."), math("F=ma")] })]);
  const parsed = parsePublicSolution(raw);
  assert.equal(parsed.parts[0].hints.length, 2);
  assert.deepEqual(publicSolutionSchema.parse(parsed), parsed);
});

test("a reply with no hints field, from an older deploy or cache, keeps the worked solution", () => {
  const parsed = parsePublicSolution(reply([part({})]));
  assert.deepEqual(parsed.parts[0].hints, []);
  assert.deepEqual(parsed.parts[0].solution, solution);
});

test("malformed hints never hide the worked solution", () => {
  for (const hints of [null, "a hint", 7, [{ kind: "text" }], [{ ...text("x"), extra: true }], Array.from({ length: 101 }, () => text("x"))]) {
    const parsed = parsePublicSolution(reply([part({ hints }), part({ hints: [text("Good hint")] }, "b")]));
    assert.deepEqual(parsed.parts[0].hints, [], JSON.stringify(hints)?.slice(0, 40));
    assert.deepEqual(parsed.parts[0].solution, solution);
    assert.equal(parsed.parts[1].hints.length, 1, "other parts keep theirs");
  }
});

test("a hint picture the reply does not serve drops that part's hints", () => {
  assert.deepEqual(parsePublicSolution(reply([part({ hints: [text("See"), image(randomUUID())] })], [served])).parts[0].hints, []);
  assert.equal(parsePublicSolution(reply([part({ hints: [text("See"), image()] })], [served])).parts[0].hints.length, 2);
});

test("a bad worked solution still fails the parse", () => {
  assert.throws(() => parsePublicSolution(reply([part({ hints: [], solution: "nope" })])));
  assert.throws(() => parsePublicSolution({ ...reply([part({ hints: [] })]), policy: "other" }));
  assert.throws(() => parsePublicSolution({ ...reply([part({ hints: [] })]), key: { value: 1 } }), "unknown fields are still refused");
  assert.throws(() => parsePublicSolution(reply([part({ hints: [], absTol: 0.1 })])), "a tolerance on a part is refused");
});

test("each text block starts a hint and the equations and pictures after it join that hint", () => {
  const a = text("First"), b = math("x=1"), c = text("Second"), d = image(), e = math("y");
  assert.deepEqual(groupHints([a, b, c, d, e]), [[a, b], [c, d, e]]);
  assert.deepEqual(groupHints([b, a]), [[b], [a]], "a leading equation is its own hint");
  assert.deepEqual(groupHints([text("  "), math(" "), a]), [[a]], "blank blocks are skipped");
  assert.deepEqual(groupHints([]), []);
});

test("only parts with real hints are listed, with the label students read", () => {
  const sol = parsePublicSolution(reply([part({ hints: [] }, "(a)"), part({ hints: [text("  ")] }, "b"), part({ hints: [text("Go"), math("v=at")] }, "(c)"), part({ hints: [text("Last")] }, "")]));
  assert.deepEqual(partsWithHints(sol).map(p => [p.label, p.hints.length, p.hints[0].length]), [["c", 1, 2], ["4", 1, 1]]);
  assert.deepEqual(partsWithHints(parsePublicSolution(reply([part({})]))), [], "no hints means nothing to show");
});
