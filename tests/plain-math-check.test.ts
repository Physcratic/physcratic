import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CalculatorFeedback, calculationFeedback, PlainMathCheck } from "../components/physics/plain-math-check";
import * as plainMath from "../lib/plain-math";

(globalThis as { React?: unknown }).React = React;

const shown = async (load: Parameters<typeof calculationFeedback>[0], expression: string) =>
  renderToStaticMarkup(React.createElement(CalculatorFeedback, { feedback: await calculationFeedback(load, expression, "") }));

test("a calculator that did not load says so and never blames the expression", async () => {
  const html = await shown(async () => { throw new TypeError("Failed to fetch dynamically imported module"); }, "2+2");
  assert.match(html, /Calculator didn(&#x27;|')t load/);
  assert.match(html, /Press Calculate to try again\./);
  assert.doesNotMatch(html, /Check the expression|Failed to fetch/);
});

test("an expression the calculator cannot read keeps Check the expression", async () => {
  const html = await shown(async () => plainMath, "2+*");
  assert.match(html, /Check the expression/);
  assert.doesNotMatch(html, /Calculator didn(&#x27;|')t load/);
});

test("a readable expression shows its result", async () => {
  const html = await shown(async () => plainMath, "2+2");
  assert.match(html, /Calculated result/);
  assert.match(html, /result = 4/);
});

test("archive calculators use the shorter copy while other calculators retain their existing help", () => {
  const archive = renderToStaticMarkup(React.createElement<NonNullable<Parameters<typeof PlainMathCheck>[0]>>(PlainMathCheck, { archiveCopy: true, neutral: true }));
  const ordinary = renderToStaticMarkup(React.createElement<NonNullable<Parameters<typeof PlainMathCheck>[0]>>(PlainMathCheck, { neutral: true }));
  assert.match(archive, /One value per line\. The angles are in radians/);
  assert.doesNotMatch(archive, /Optional, one value per line|Leave blank to preview|Keep units separate|Calculator only\.|Results do not check your physics|Parentheses control grouping/);
  assert.match(archive, /Supported notation/);
  assert.match(archive, /aria-describedby="[^"]+-values-help"/);
  assert.match(ordinary, /Optional, one value per line\. Leave blank to preview the notation\./);
  assert.match(ordinary, /Keep units separate/);
  assert.match(ordinary, /Calculator only\./);
  assert.match(ordinary, /Parentheses control grouping\./);
});
