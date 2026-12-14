import assert from "node:assert/strict";
import test from "node:test";
import { checkArchivePartExactly as checkArchivePart } from "./archive-exact-grading";
import { archiveDefinitions } from "./archive-grading/catalog";
import { expression, numeric } from "./archive-grading/definitions";

test("every canonical and curated symbolic form still passes the independent exact grader", () => {
  for (const definition of archiveDefinitions) {
    for (const part of definition.parts) {
      if (part.kind !== "expression") continue;
      for (const answer of [part.canonical, ...part.alternatives]) {
        assert.equal(checkArchivePart(part, answer).status, "correct", `${definition.problemId}/${part.id}: ${answer}`);
      }
    }
  }
});

test("main's declared symbol exclusions and ranges are retained by the exact capability", () => {
  const excluded = expression("r", "Result", "x+1", "x", "Real x other than one", { exclusions: ["x != 1"] });
  assert.equal(checkArchivePart(excluded, "(x^2-1)/(x-1)").status, "correct");
  const greek = expression("r", "Result", String.raw`\mu+1`, String.raw`\mu`, "Real mu other than one", { exclusions: [String.raw`\mu != 1`] });
  assert.equal(checkArchivePart(greek, String.raw`(\mu^2-1)/(\mu-1)`).status, "correct");
  const bounded = expression("r", "Result", "x", "x", "Two to three", { ranges: { x: [2, 3] } });
  assert.equal(checkArchivePart(bounded, String.raw`\sqrt{x^2}`).status, "correct");
});

test("LaTeX spacing commands preserve numeric and symbolic answer meaning", () => {
  const key = numeric("r", "Result", 4.9, "1");
  const polynomial = expression("p", "Polynomial", "x^2", "x", "All real x");
  for (const command of [",", ":", ";", "!", " ", "quad", "qquad", "enspace", "thinspace", "medspace", "thickspace"]) {
    const space = `\\${command} `;
    for (const value of [`${space}\\frac{49}{10}`, `\\frac{49}{10}${space}`, `\\frac{49${space}}{10}`, `4.9${space}`]) {
      assert.equal(checkArchivePart(key, value).status, "correct", value);
    }
    assert.equal(checkArchivePart(polynomial, `x${space}x`).status, "correct");
  }
});

test("LaTeX spacing cannot replace fraction, root, or exponent arguments", () => {
  const key = numeric("r", "Result", 4.9, "1");
  for (const command of [",", ":", ";", "!", "quad", "thinspace", "medspace", "thickspace"]) {
    for (const value of [`\\frac\\${command}{49}{10}`, `\\sqrt\\${command}{24.01}`]) {
      assert.equal(checkArchivePart(key, value).status, "invalid", value);
    }
  }
  const polynomial = expression("p", "Polynomial", "x^2", "x", "All real x");
  assert.equal(checkArchivePart(polynomial, String.raw`x^\!2`).status, "invalid");
});

test("dangling LaTeX escapes and bare punctuation are invalid", () => {
  const key = numeric("r", "Result", 4.9, "1");
  for (const value of ["4.9\\", "\\frac{49}{10}\\", "4.9\\\n", "4.9!", "4.9;", String.raw`4.9\\;`, String.raw`4.9\text{units}`, String.raw`4.9\newcommand{\x}{1}`]) {
    assert.equal(checkArchivePart(key, value).status, "invalid", value);
  }
});

test("the exact path never reads an inverse function as a shorter function times a letter", () => {
  // This path reads no inverse function at all, so asinh can never become asin times h here. Every spelling is refused as
  // invalid, which is never marked incorrect, even when every letter of the name is a declared symbol.
  const key = expression("r", "Result", "x", "x a s i n h c o t", "Real x");
  const refused = [
    String.raw`\operatorname{asinh}(x)`, String.raw`\operatorname{\mathrm{asinh}}\left(x\right)`, String.raw`\mathrm{arsinh}(x)`,
    String.raw`\operatorname{acosh}(x)`, String.raw`\operatorname{atanh}(x)`, String.raw`\sinh^{-1}(x)`, String.raw`\tanh^{-1}x`,
    String.raw`\operatorname{asin}(x)`, String.raw`\sin^{-1}(x)`, String.raw`\arcsin(x)`,
  ];
  for (const answer of refused) assert.equal(checkArchivePart(key, answer).status, "invalid", answer);
  // sinh itself is still a function of x, not s times i times n times h.
  const sinh = expression("s", "Result", String.raw`\sinh(x)`, "x s i n h", "Real x");
  assert.equal(checkArchivePart(sinh, String.raw`\sinh(x)`).status, "correct");
  assert.equal(checkArchivePart(sinh, String.raw`\operatorname{sinh}(x)`).status, "correct");
  assert.notEqual(checkArchivePart(sinh, "s i n h x").status, "correct");
});
