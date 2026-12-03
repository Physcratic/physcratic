import assert from "node:assert/strict";
import test from "node:test";
import { SPOKEN_MAX, spokenEquation } from "./equation-spoken";

const cases: [string, string][] = [
  ["a=\\frac{1}{2}", "a equals one half"],
  ["a=\\frac12", "a equals one half"],
  ["x^23", "x squared 3"],
  ["\\frac{3}{4}", "three quarters"],
  ["\\frac{a+b}{c}", "fraction a plus b over c end fraction"],
  ["x^2+y^3", "x squared plus y cubed"],
  ["e^{-x}", "e to the power minus x end power"],
  ["x^{n+1}", "x to the power n plus 1 end power"],
  ["\\sqrt{x}", "square root of x"],
  ["\\sqrt{a^2+b^2}", "square root of a squared plus b squared end root"],
  ["\\sqrt[3]{8}", "cube root of 8"],
  ["x_1+x_{12}", "x sub 1 plus x sub 12"],
  ["\\mu", "mu"],
  ["F=\\mu N", "F equals mu N"],
  ["\\Delta\\theta-\\omega", "Delta theta minus omega"],
  ["\\sum_{i=1}^{n}x_i", "sum from i equals 1 to n of x sub i"],
  ["\\int_0^\\infty f", "integral from 0 to infinity of f"],
  ["a\\pm b", "a plus or minus b"],
  ["v=\\frac{\\Delta x}{\\Delta t}", "v equals fraction Delta x over Delta t end fraction"],
  ["\\left(a+b\\right)^2", "open paren a plus b close paren squared"],
  ["", ""],
];
for (const [latex, spoken] of cases) test(`speaks ${JSON.stringify(latex)}`, () => assert.equal(spokenEquation(latex), spoken));

test("the numerator is spoken before the denominator", () => {
  const s = spokenEquation("\\frac{p}{q}");
  assert.ok(s.indexOf("p") < s.indexOf("q"), s);
});

test("a long equation is cut at a word under the cap", () => {
  const s = spokenEquation(Array.from({ length: 80 }, (_, i) => `x_${i}`).join("+"));
  assert.ok(s.length <= SPOKEN_MAX, String(s.length));
  assert.ok(s.endsWith("and so on"));
});
