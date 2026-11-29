import test from "node:test";
import assert from "node:assert/strict";
import { dollarInsertedAt, splitForEquation, textAfter, undoDollar, type DollarSpan } from "./studio-dollar";

const t = (text: string): DollarSpan => ({ kind: "text", text });
const m = (latex: string): DollarSpan => ({ kind: "math", latex });

test("$ at the start of a text puts the equation first and keeps the text after it", () => {
  assert.deepEqual(splitForEquation([t("force")], 0, 0), { spans: [m(""), t("force")], math: 0 });
});

test("$ in the middle keeps the text before and moves the text after the equation", () => {
  assert.deepEqual(splitForEquation([t("a mass  falls")], 0, 7), { spans: [t("a mass "), m(""), t(" falls")], math: 1 });
});

test("$ at the end ends the text with an equation and no empty text", () => {
  assert.deepEqual(splitForEquation([t("speed ")], 0, 6), { spans: [t("speed "), m("")], math: 1 });
});

test("a $ typed over a selection is not a $ press, so it stays a $", () => {
  // "b" selected in "abc", or "bc" in "abcd", replaced by $.
  assert.equal(dollarInsertedAt("abc", "a$c"), -1);
  assert.equal(dollarInsertedAt("abcd", "a$d"), -1);
  // The whole text selected.
  assert.equal(dollarInsertedAt("ab", "$"), -1);
  // One character after a selection of one: same length, never read as an insertion.
  assert.equal(dollarInsertedAt("a", "$"), -1);
});

test("$ next to an existing equation keeps that equation and adds a new one beside it", () => {
  const spans = [t("let "), m("x"), t(" be")];
  assert.deepEqual(splitForEquation(spans, 2, 0), { spans: [t("let "), m("x"), m(""), t(" be")], math: 2 });
  assert.deepEqual(splitForEquation([t("so "), m("v")], 0, 3), { spans: [t("so "), m(""), m("v")], math: 1 });
});

test("two quick $ presses open one equation, not two", () => {
  const first = splitForEquation([t("ab")], 0, 1);
  assert.deepEqual(first, { spans: [t("a"), m(""), t("b")], math: 1 });
  // The second press lands in the text right after the new, still empty equation.
  assert.deepEqual(splitForEquation(first.spans, 2, 0), first);
  // Or at the end of the text right before it.
  assert.deepEqual(splitForEquation(first.spans, 0, 1), first);
  const end = splitForEquation([t("ab")], 0, 2);
  assert.deepEqual(splitForEquation(end.spans, 0, 2), end);
});

test("a span that is not text is left alone", () => {
  assert.deepEqual(splitForEquation([m("x")], 0, 0), { spans: [m("x")], math: -1 });
});

test("Backspace in the new empty equation puts a real $ back at the caret", () => {
  const split = splitForEquation([t("costs 5 now")], 0, 6);
  assert.deepEqual(undoDollar(split.spans, split.math), { spans: [t("costs $5 now")], index: 0, caret: 7 });
  const start = splitForEquation([t("x")], 0, 0);
  assert.deepEqual(undoDollar(start.spans, start.math), { spans: [t("$x")], index: 0, caret: 1 });
  const end = splitForEquation([t("x")], 0, 1);
  assert.deepEqual(undoDollar(end.spans, end.math), { spans: [t("x$")], index: 0, caret: 2 });
  assert.deepEqual(undoDollar([m("")], 0), { spans: [t("$")], index: 0, caret: 1 });
});

test("an equation with something in it is not turned back into $", () => {
  assert.equal(undoDollar([t("a"), m("x"), t("b")], 1).index, -1);
});

test("leaving an equation goes to the text after it, made if there is none", () => {
  assert.deepEqual(textAfter([t("a"), m("x"), t("b")], 1), { spans: [t("a"), m("x"), t("b")], index: 2 });
  assert.deepEqual(textAfter([t("a"), m("x")], 1), { spans: [t("a"), m("x"), t("")], index: 2 });
  assert.deepEqual(textAfter([m("x"), m("y")], 0), { spans: [m("x"), t(""), m("y")], index: 1 });
});

test("a single $ typed into a text box is found, anything else is not", () => {
  assert.equal(dollarInsertedAt("ab", "a$b"), 1);
  assert.equal(dollarInsertedAt("", "$"), 0);
  assert.equal(dollarInsertedAt("ab", "ab$"), 2);
  assert.equal(dollarInsertedAt("a$b", "a$$b"), 2);
  assert.equal(dollarInsertedAt("ab", "axb"), -1);
  assert.equal(dollarInsertedAt("ab", "a$$b"), -1);
  assert.equal(dollarInsertedAt("ab", "a"), -1);
});
