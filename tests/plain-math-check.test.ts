import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CalculatorFeedback, calculationFeedback } from "../components/physics/plain-math-check";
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
