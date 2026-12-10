import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig } from "swr";
import { archiveAnswer, ImportedProblemReader } from "../components/physics/imported-problem-reader";
import { SubmissionsEmpty } from "../components/physics/submission-history";
import { SHOW_WRITTEN_SOLUTION } from "../lib/written-solution-visibility";
import { catalogProblems } from "../lib/corpus-catalog";
import { hasOlympiadAnswerFields } from "../lib/olympiad/catalog";
import type { ImportedProblem } from "../lib/imported-corpus-schema";
import imported from "../public/corpus/english-problems/ipho-2026-t1.json";
import checkedKey from "../public/corpus/grading/eupho-2018-t1.json";

// Some components use the classic JSX transform, which needs React in scope under the test runner.
globalThis.React = React;

const document = catalogProblems.find((p) => p.id === "ipho-2026-t1")!;
// The same document under a catalogue id that has no key yet, and under a checked id. Only the id decides whether the
// archive has automatic checks, so the parallel key files can key any one problem without breaking these fixtures.
const unchecked = { ...document, id: catalogProblems.find((p) => !hasOlympiadAnswerFields(p.id))!.id };
const checked = { ...document, id: "eupho-2018-t1" };
const page = (problem: typeof unchecked) => renderToStaticMarkup(createElement(ImportedProblemReader, { asPage: true, problem, initialData: imported as ImportedProblem }));
// Every visible trace of the written solution form and its archive wrapper.
// The tab labels in order, with any step number they carry.
const tabs = (html: string) => [...html.matchAll(/role="tab"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
const FORM = [/Save full working or attachments/, /Write your solution below/, /Checking your account/, /aria-label="Your solution"/];
// The Arena's answer column has the calculator, so a checked archive problem has it too (tests/archive-arena-parity.test.ts).
// A problem without checks has no column, so no calculator.
const CALCULATOR = /Equation calculator/;

test("the fixtures cover one problem with automatic checks and one without", () => {
  assert.equal(hasOlympiadAnswerFields(unchecked.id), false);
  assert.equal(hasOlympiadAnswerFields(checked.id), true);
});

test("the archive hides the written solution for now", () => {
  assert.equal(SHOW_WRITTEN_SOLUTION, false);
  assert.match(readFileSync(new URL("../lib/written-solution-visibility.ts", import.meta.url), "utf8"), /export const SHOW_WRITTEN_SOLUTION = false as boolean;/);
});

test("a problem with automatic checks keeps only its answer check, named Check your answer", () => {
  const html = page(checked);
  assert.match(html, /Problem statement/, "the reader rendered");
  assert.equal((html.match(/aria-label="Check your answer"/g) ?? []).length, 1);
  // The Arena column has no intro line above the panel, so the archive repeats none. The panel says checks are not saved.
  assert.doesNotMatch(html, /Check final answers using the displayed symbols and units\./);
  for (const pattern of FORM) assert.doesNotMatch(html, pattern);
});

test("a problem without automatic checks has no answer column and no replacement line", () => {
  const html = page(unchecked);
  assert.match(html, /Problem statement/, "the reader rendered");
  assert.doesNotMatch(html, /data-answer-workspace/);
  assert.doesNotMatch(html, /aria-label="Check your answer"/);
  assert.doesNotMatch(html, /xl:grid-cols-\[minmax\(0,1fr\)_23rem\]/, "the document takes the full width");
  for (const pattern of [...FORM, CALCULATOR]) assert.doesNotMatch(html, pattern);
});

// The answer column with its key already loaded, so the panel draws its boxes and its calculator instead of a loading line.
const loaded = (column: React.ReactNode) => renderToStaticMarkup(createElement(SWRConfig, { value: { fallback: { [`/corpus/grading/${checked.id}.json`]: checkedKey } } }, createElement("div", null, column)));
const calculators = (html: string) => (html.match(/Equation calculator/g) ?? []).length;

test("a checked problem shows exactly one calculator, with the written solution on or off", () => {
  const withForm = loaded(archiveAnswer({ problemId: checked.id, checkedFields: true, showWrittenSolution: true }));
  const withoutForm = loaded(archiveAnswer({ problemId: checked.id, checkedFields: true, showWrittenSolution: false }));
  assert.match(withForm, />Check answer</, "the panel rendered its boxes");
  assert.match(withoutForm, />Check answer</, "the panel rendered its boxes");
  assert.equal(calculators(withForm), 1, "the written solution form brings its own calculator, so the panel leaves its one out");
  assert.equal(calculators(withoutForm), 1, "without the form the panel shows the calculator");
});

test("mutation: turning the constant on brings the form back unchanged", () => {
  const on = (checkedFields: boolean) => loaded(archiveAnswer({ problemId: checked.id, checkedFields, showWrittenSolution: true }));
  const withChecks = on(true), withoutChecks = on(false);
  for (const html of [withChecks, withoutChecks]) {
    assert.match(html, /aria-label="Your solution"/);
    assert.match(html, /Equation calculator/);
  }
  assert.equal((withChecks.match(/Equation calculator/g) ?? []).length, 1);
  assert.match(withChecks, /Save full working or attachments/);
  assert.match(withoutChecks, /Write your solution below\. This problem has no automatic check\./);
  // And off again, each state matches the page.
  const off = (checkedFields: boolean) => renderToStaticMarkup(createElement("div", null, archiveAnswer({ problemId: checked.id, checkedFields, showWrittenSolution: false })));
  assert.equal(archiveAnswer({ problemId: checked.id, checkedFields: false, showWrittenSolution: false }), null);
  assert.match(off(true), /aria-label="Check your answer"/);
  for (const pattern of FORM) assert.doesNotMatch(off(true), pattern);
});

test("tabs carry step numbers only beside an answer column", () => {
  assert.deepEqual(tabs(page(checked)), ["1 Problem statement", "4 Worked solution"]);
  assert.deepEqual(tabs(page(unchecked)), ["Problem statement", "Worked solution"], "no 1 then 4 without an answer column");
});

const OLD_EMPTY = [/Your first solution starts here\./, /select Your solution/];

test("the saved solutions page does not point to the hidden form", () => {
  const html = renderToStaticMarkup(createElement(SubmissionsEmpty));
  for (const pattern of OLD_EMPTY) assert.doesNotMatch(html, pattern);
  assert.match(html, /No saved solutions/);
  assert.match(html, /Written solutions saved to your account are listed here\./);
  assert.match(html, /href="\/dashboard\?view=problems"/, "the way back to the library stays");
});

test("mutation: turning the constant on brings the old empty state back", () => {
  const on = renderToStaticMarkup(createElement(SubmissionsEmpty, { showWrittenSolution: true }));
  for (const pattern of OLD_EMPTY) assert.match(on, pattern);
  assert.doesNotMatch(on, /No saved solutions/);
});
