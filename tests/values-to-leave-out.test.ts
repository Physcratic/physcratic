import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerPanel, EXCLUSION_EXAMPLE } from "../components/authoring/answer-panel";

const require = createRequire(import.meta.url);
require("./server-only-register.cjs");
Object.assign(globalThis, { React });
const { evaluateExpressionAnswer } = require("../lib/authored-symbolic-grading") as typeof import("../lib/authored-symbolic-grading");

// x is only ever 0 here, so whether the line leaves x = 0 out decides the result: with it nothing is left to test.
const key = (exclusions: string[]) => ({ kind: "expression", expected: "x", variables: [{ name: "x", domain: "real", assumptions: [], min: 0, max: 0 }], angleUnit: "radians", exclusions });
const grade = (exclusions: string[]) => evaluateExpressionAnswer({ kind: "expression", expression: "x+1" }, key(exclusions), "values-to-leave-out").status;

test("the example under Values to leave out is a line the checker reads, and it leaves that value out", () => {
  assert.equal(grade([]), "incorrect", "without it, x = 0 is tested and x+1 is wrong");
  assert.equal(grade([EXCLUSION_EXAMPLE]), "needs-review", "with it, x = 0 is never tested");
  // A line the checker cannot read also ends in review, so the two cases are told apart with a value that is allowed.
  const open = { ...key([EXCLUSION_EXAMPLE]), variables: [{ name: "x", domain: "real", assumptions: [], min: 1, max: 2 }] };
  assert.equal(evaluateExpressionAnswer({ kind: "expression", expression: "x" }, open, "values-to-leave-out").status, "correct", "a read line still checks the rest");
  for (const unread of ["x = 0", "x <> 0", "y != 0", "x != zero"]) {
    const bad = { ...open, exclusions: [unread] };
    assert.equal(evaluateExpressionAnswer({ kind: "expression", expression: "x" }, bad, "values-to-leave-out").status, "needs-review", `${unread} is not read`);
  }
});

test("the field is called Values to leave out, with the example under it", () => {
  const html = renderToStaticMarkup(React.createElement(AnswerPanel, {
    entry: { partId: "p", key: { kind: "expression", expected: "x", variables: [], angleUnit: "radians", exclusions: [] }, hints: [], solution: [] },
    mode: "expression",
    onChange: () => {},
    onMode: () => {},
    hintsElsewhere: true,
    solutionElsewhere: true,
  } as React.ComponentProps<typeof AnswerPanel>));
  assert.match(html, /<label[^>]*>Values to leave out<\/label>/);
  assert.match(html, /<textarea[^>]*aria-describedby="([^"]+)-help"/);
  assert.match(html, /<p id="[^"]+-help"[^>]*>One per line, for example x != 0<\/p>/);
  assert.equal(html.includes("Domain exclusions"), false, "the old label is gone");
});
