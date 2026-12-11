import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { archiveAnswer, ImportedProblemReader } from "../components/physics/imported-problem-reader";
import { NotationLine } from "../components/physics/archive-answer-panel";
import { catalogProblems } from "../lib/corpus-catalog";
import { hasOlympiadAnswerFields } from "../lib/olympiad/catalog";
import type { ImportedProblem } from "../lib/imported-corpus-schema";
import pdfRecord from "../public/corpus/english-problems/apho-2018-t1.json";

globalThis.React = React;
// A PDF only document under a catalogue id with no key yet. Its boxes turn on once a key file has its id, which the build
// writes into answer-field-ids.json. Only the id decides that, so a key file can key any one problem without breaking this.
const id = catalogProblems.find(p => !hasOlympiadAnswerFields(p.id))!.id;
const keyedIds = [id];

test("a keyed PDF only problem shows the answer check, and the same problem without a key shows none", () => {
  assert.equal((pdfRecord as ImportedProblem).statement.format, "pdf");
  const keyed = renderToStaticMarkup(createElement(() => archiveAnswer({ problemId: id, checkedFields: hasOlympiadAnswerFields(id, keyedIds) })));
  assert.equal((keyed.match(/aria-label="Check your answer"/g) ?? []).length, 1);
  assert.match(keyed, /Loading answer fields/);
  assert.equal(archiveAnswer({ problemId: id, checkedFields: hasOlympiadAnswerFields(id) }), null);
  const problem = { ...catalogProblems.find(p => p.id === "apho-2018-t1")!, id };
  const page = renderToStaticMarkup(createElement(ImportedProblemReader, { asPage: true, problem, initialData: pdfRecord as ImportedProblem }));
  assert.doesNotMatch(page, /aria-label="Check your answer"/);
  assert.match(page, /Answers to this problem are not checked automatically\./);
});

test("the notation line is one plain line, and nothing at all without one", () => {
  const line = renderToStaticMarkup(createElement(NotationLine, { text: "The boxes use m for the mass and g for gravity." }));
  assert.equal(line, '<p class="text-sm leading-relaxed text-muted-foreground">The boxes use m for the mass and g for gravity.</p>');
  assert.doesNotMatch(line, /mono/);
  assert.equal(renderToStaticMarkup(createElement(NotationLine, {})), "");
  assert.equal(renderToStaticMarkup(createElement(NotationLine, { text: "" })), "");
});
