import assert from "node:assert/strict";
import test from "node:test";
import { archiveDefinitions } from "./archive-grading/catalog";
import { checkArchivePart, numericAlternatives } from "./archive-grading";
import { numeric, type ArchiveKeyPart } from "./archive-grading/definitions";
import { readNumber } from "./answer-reader";
import { olympiadDefinitions } from "./olympiad/keys";

type NumericPart = Extract<ArchiveKeyPart, { kind: "numeric" }>;
const status = (part: ArchiveKeyPart, answer: string) => checkArchivePart(part, answer, "fixture").status;
const allNumeric = [...archiveDefinitions, ...olympiadDefinitions].flatMap((definition) => definition.parts.filter((part): part is NumericPart => part.kind === "numeric"));

// An official solution that prints two variants, for example 10.8 pc and 2.7 pc. The default tolerance is 1% relative.
const twoVariants = numeric("distance", "Distance", 10.8, "pc", { alternatives: ["2.7"] });

test("a numeric part with an alternative accepts the target and the alternative", () => {
  for (const answer of ["10.8", "2.7", String.raw`\frac{27}{10}`, "2.7e0", String.raw`1.08\times10^1`]) assert.equal(status(twoVariants, answer), "correct", answer);
});

test("each value gets the part's own tolerance around itself", () => {
  // 1% of 10.8 is 0.108, 1% of 2.7 is 0.027.
  for (const answer of ["10.9", "10.7", "2.726", "2.674"]) assert.equal(status(twoVariants, answer), "correct", answer);
  for (const answer of ["10.91", "10.69", "2.728", "2.672"]) assert.equal(status(twoVariants, answer), "incorrect", answer);
  const loose = numeric("loose", "Loose", 10.8, "pc", { absTol: 0.5, relTol: 0, alternatives: ["2.7"] });
  for (const answer of ["3.2", "2.2", "11.3"]) assert.equal(status(loose, answer), "correct", answer);
  for (const answer of ["3.21", "2.19", "11.31"]) assert.equal(status(loose, answer), "incorrect", answer);
});

test("a value between the two, or a wrong value, is rejected", () => {
  for (const answer of ["6.75", "5", "8", "0", "27", "108", "1.08"]) assert.equal(status(twoVariants, answer), "incorrect", answer);
});

test("sign and units follow the same rules as the target", () => {
  assert.equal(status(twoVariants, "-2.7"), "incorrect");
  assert.equal(status(twoVariants, "-10.8"), "incorrect");
  // Units are fixed by the field. A typed unit is not read, and a value in another unit is just a different number.
  assert.equal(status(twoVariants, String.raw`2.7\mathrm{pc}`), "invalid");
  assert.equal(status(twoVariants, "2.7e-3"), "incorrect");
  const signed = numeric("signed", "Signed", -4, "m", { alternatives: ["4"] });
  assert.equal(status(signed, "-4"), "correct");
  assert.equal(status(signed, "4"), "correct");
  assert.equal(status(signed, "0"), "incorrect");
  const exact = numeric("exact", "Exact", 2, "1", { absTol: 0, relTol: 0, alternatives: ["-1"] });
  assert.equal(status(exact, "2"), "correct");
  assert.equal(status(exact, "-1"), "correct");
  assert.equal(status(exact, "-1.0001"), "incorrect");
  assert.equal(status(exact, "1"), "incorrect");
  for (const answer of ["", "  "]) assert.equal(status(twoVariants, answer), "unanswered");
  assert.equal(status(twoVariants, "x"), "invalid");
});

// The checker before alternatives were read, kept here word for word, so parts without alternatives are compared to it.
function before(part: NumericPart, answer: string) {
  let value: number;
  try { value = readNumber(answer); } catch { return "invalid"; }
  const exact = part.absTol === 0 && part.relTol === 0;
  const allowed = exact ? Math.max(1e-12, 1e-9 * Math.abs(part.target)) : Math.max(part.absTol, part.relTol * Math.abs(part.target));
  return Math.abs(value - part.target) <= allowed ? "correct" : "incorrect";
}

test("every numeric part without alternatives grades exactly as before", () => {
  const plain = allNumeric.filter((part) => part.alternatives.length === 0);
  assert.ok(plain.length > 100);
  for (const part of [...plain, numeric("bare", "Bare", 10.8, "pc") as NumericPart]) {
    const exact = part.absTol === 0 && part.relTol === 0;
    const allowed = exact ? Math.max(1e-12, 1e-9 * Math.abs(part.target)) : Math.max(part.absTol, part.relTol * Math.abs(part.target));
    const probes = [0, -part.target, part.target, part.target / 4, part.target * 2, part.target + allowed * 0.999, part.target - allowed * 0.999, part.target + allowed * 1.001, part.target - allowed * 1.001];
    for (const probe of probes.map((value) => String(value)).filter((text) => !/e[+-]?\d{3}/.test(text)).concat(["x", "1/"])) {
      const expected = before(part, probe);
      const actual = status(part, probe);
      assert.equal(actual, expected, `${part.id}: ${probe}`);
    }
  }
});

test("every numeric alternative in every key is readable and is accepted", () => {
  for (const part of allNumeric) {
    assert.equal(numericAlternatives(part).length, part.alternatives.length);
    for (const value of numericAlternatives(part)) assert.ok(Number.isFinite(value), `${part.id}: ${value}`);
    for (const answer of part.alternatives) assert.equal(status(part, answer), "correct", `${part.id}: ${answer}`);
  }
});
