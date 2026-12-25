import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArenaProblemReader } from "../components/physics/arena-problem-reader";
import { ArenaDocument } from "../components/physics/arena-document";
import { ImportedProblemReader } from "../components/physics/imported-problem-reader";
import arena from "../lib/arena/index.json";
import type { ArenaCatalogEntry } from "../lib/arena-schema";
import { catalogProblems } from "../lib/corpus-catalog";
import { hasOlympiadAnswerFields } from "../lib/olympiad/catalog";
import { arenaStatementText, findProblemPage } from "../lib/seo/problem-pages";

globalThis.React = React;

const entries = arena.problems as ArenaCatalogEntry[];
const withHints = entries.find((entry) => entry.hints && Object.keys(entry.hints).length)!;
const withoutHints = entries.find((entry) => !entry.hints)!;

test("the Arena entry keeps hint text out of the props sent to the browser and passes only the part letters", () => {
  const element = ArenaProblemReader({ problem: withHints }) as ReactElement<{ problem: Record<string, unknown>; hintParts: string[] }>;
  assert.equal("hints" in element.props.problem, false);
  assert.deepEqual(element.props.hintParts, Object.keys(withHints.hints!).sort());
  assert.equal(JSON.stringify(element.props).includes(Object.values(withHints.hints!)[0][0]), false);
});

test("the server HTML of an Arena problem has the Answer and Hints headings but no hint text", () => {
  const render = (entry: ArenaCatalogEntry) => renderToStaticMarkup(createElement(ArenaProblemReader, {
    problem: entry,
    statement: createElement(ArenaDocument, { content: arenaStatementText(entry.id)!, staticFigures: true }),
  }));
  const html = render(withHints);
  assert.match(html, /<h2[^>]*id="step-answer-title"[\s\S]*?Answer<\/span><\/h2>/);
  assert.match(html, /<h2>Hints<\/h2>/);
  for (const part of Object.keys(withHints.hints!)) assert.match(html, new RegExp(`Part \\(${part}\\)`));
  for (const hint of Object.values(withHints.hints!).flat()) assert.equal(html.includes(hint.slice(0, 40)), false);
  assert.doesNotMatch(render(withoutHints), /<h2>Hints<\/h2>/, "a problem with no hints has no Hints heading");
});

test("an archive problem with checked answers has the answer heading in the server HTML while the statement loads", () => {
  const problem = catalogProblems.find((item) => item.id === "ipho-2025-t1")!;
  assert.ok(hasOlympiadAnswerFields(problem.id));
  const html = renderToStaticMarkup(createElement(ImportedProblemReader, { asPage: true, problem }));
  assert.match(html, /aria-label="Check your answer"/);
  assert.match(html, /id="step-answer-title"/);
  assert.match(html, /Loading imported statement and solution/);
});

test("titles and descriptions name what people search for", () => {
  const archive = findProblemPage("ipho-2025-t1")!;
  assert.equal(archive.metaTitle, "Hydrogen and galaxies, IPhO 2025 Problem 1");
  assert.match(archive.description, /^IPhO 2025 Problem 1 on modern physics, with an answer checker\. This problem aims/);
  assert.equal(findProblemPage("arena-mind-the-gap")!.metaTitle, "Mind the Gap, optics problem");
  for (const id of ["eupho-2017-t2", "apho-2026-t2", "apho-2023-t2"]) {
    const { description } = findProblemPage(id)!;
    assert.doesNotMatch(description, /\\|Note 1|denoted by|[\u0300-\u036f\u20d0-\u20ff]/, `${id}: ${description}`);
  }
});
