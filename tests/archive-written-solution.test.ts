import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { archiveAnswer, ImportedProblemReader, SHOW_WRITTEN_SOLUTION } from "../components/physics/imported-problem-reader";
import { catalogProblems } from "../lib/corpus-catalog";
import { hasOlympiadAnswerFields } from "../lib/olympiad/catalog";
import type { ImportedProblem } from "../lib/imported-corpus-schema";
import imported from "../public/corpus/english-problems/ipho-2026-t1.json";

// Some components use the classic JSX transform, which needs React in scope under the test runner.
globalThis.React = React;

const unchecked = catalogProblems.find((p) => p.id === "ipho-2026-t1")!;
// The same document under a checked id. Only the id decides whether the archive has automatic checks.
const checked = { ...unchecked, id: "eupho-2018-t1" };
const page = (problem: typeof unchecked) => renderToStaticMarkup(createElement(ImportedProblemReader, { asPage: true, problem, initialData: imported as ImportedProblem }));
// Every visible trace of the written solution form and its archive wrapper.
const FORM = [/Equation calculator/, /Save full working or attachments/, /Write your solution below/, /Checking your account/, /aria-label="Your solution"/];

test("the fixtures cover one problem with automatic checks and one without", () => {
  assert.equal(hasOlympiadAnswerFields(unchecked.id), false);
  assert.equal(hasOlympiadAnswerFields(checked.id), true);
});

test("the archive hides the written solution for now", () => {
  assert.equal(SHOW_WRITTEN_SOLUTION, false);
  assert.match(readFileSync(new URL("../components/physics/imported-problem-reader.tsx", import.meta.url), "utf8"), /export const SHOW_WRITTEN_SOLUTION = false as boolean;/);
});

test("a problem with automatic checks keeps only its answer check, named Check your answer", () => {
  const html = page(checked);
  assert.match(html, /Problem statement/, "the reader rendered");
  assert.equal((html.match(/aria-label="Check your answer"/g) ?? []).length, 1);
  assert.match(html, /Check final answers using the displayed symbols and units\./);
  for (const pattern of FORM) assert.doesNotMatch(html, pattern);
});

test("a problem without automatic checks has no answer column and no replacement line", () => {
  const html = page(unchecked);
  assert.match(html, /Problem statement/, "the reader rendered");
  assert.doesNotMatch(html, /data-answer-workspace/);
  assert.doesNotMatch(html, /aria-label="Check your answer"/);
  assert.doesNotMatch(html, /xl:grid-cols-\[minmax\(0,1fr\)_23rem\]/, "the document takes the full width");
  for (const pattern of FORM) assert.doesNotMatch(html, pattern);
});

test("mutation: turning the constant on brings the form back unchanged", () => {
  const on = (checkedFields: boolean) => renderToStaticMarkup(createElement("div", null, archiveAnswer({ problemId: checked.id, checkedFields, showWrittenSolution: true })));
  const withChecks = on(true), withoutChecks = on(false);
  for (const html of [withChecks, withoutChecks]) {
    assert.match(html, /aria-label="Your solution"/);
    assert.match(html, /Equation calculator/);
  }
  assert.match(withChecks, /Save full working or attachments/);
  assert.match(withoutChecks, /Write your solution below\. This problem has no automatic check\./);
  // And off again, each state matches the page.
  const off = (checkedFields: boolean) => renderToStaticMarkup(createElement("div", null, archiveAnswer({ problemId: checked.id, checkedFields, showWrittenSolution: false })));
  assert.equal(archiveAnswer({ problemId: checked.id, checkedFields: false, showWrittenSolution: false }), null);
  assert.match(off(true), /aria-label="Check your answer"/);
  for (const pattern of FORM) assert.doesNotMatch(off(true), pattern);
});
