import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArenaProblemReader } from "../components/physics/arena-problem-reader";
import { ArenaDocument } from "../components/physics/arena-document";
import { UnifiedProblemCard } from "../components/physics/unified-arena-collection";
import { arenaProblemSchema, type ArenaCatalogEntry } from "../lib/arena-schema";
import { getEstimatedProblemElo } from "../lib/problem-archive";
import arena from "../lib/arena/index.json";

// Original problems, starting with the 15 of the beginner set F1, were written for Physcratic and have no source
// document. Their page says "Original Physcratic problem" and nothing on it, or on their library card, names or links
// a PDF. Older problems omit the transcription subtitle and must not be labelled original.
// The reader and its children are compiled with the classic JSX runtime under tsx, which looks for a global React.
(globalThis as { React?: typeof React }).React = React;
const entries = arena.problems as ArenaCatalogEntry[];
const originals = entries.filter((entry) => entry.original);
const older = entries.filter((entry) => !entry.original);
const full = (entry: ArenaCatalogEntry) => arenaProblemSchema.parse(JSON.parse(readFileSync(join(process.cwd(), "public", entry.path), "utf8")));
const page = (entry: ArenaCatalogEntry) =>
  renderToStaticMarkup(createElement(ArenaProblemReader, { problem: entry, statement: createElement(ArenaDocument, { content: full(entry).statement, staticFigures: true }) }));
const f1Ids = [
  "arena-cat-on-a-plank", "arena-a-lamp-under-a-raft", "arena-two-sleds-one-rope", "arena-ice-in-the-flask", "arena-the-loading-voltmeter",
  "arena-round-the-funnel", "arena-two-isotopes-one-sample", "arena-the-magnetic-slab", "arena-the-unknown-pipe", "arena-the-rectangular-cycle",
  "arena-two-colours-one-cathode", "arena-rough-ramp-smooth-ramp", "arena-walking-past-two-speakers", "arena-two-charges-head-on", "arena-hosing-the-wall",
];
const pdf = /\.pdf|_Problem|_Solution|application\/pdf/i;

test("the catalogue has original problems and older ones, and every problem is one or the other", () => {
  assert.ok(originals.length >= 15);
  assert.ok(older.length >= 18);
  assert.equal(originals.length + older.length, arena.count);
  // Every original carries the flag and a real calendar date. A new batch uses its own date.
  for (const entry of originals) {
    assert.equal(entry.original, true, entry.id);
    assert.match(entry.importedOn, /^\d{4}-\d{2}-\d{2}$/, entry.id);
    assert.equal(new Date(`${entry.importedOn}T00:00:00Z`).toISOString().slice(0, 10), entry.importedOn, entry.id);
  }
  // The 15 problems of the beginner set F1 keep their exact date.
  for (const id of f1Ids) {
    const entry = entries.find((candidate) => candidate.id === id);
    assert.ok(entry?.original, id);
    assert.equal(entry.importedOn, "2026-11-14", id);
  }
  assert.equal(entries.filter((entry) => entry.importedOn === "2026-11-14" && entry.original).length, f1Ids.length);
});

test("an original problem's page says so and has no PDF link or file name", () => {
  for (const entry of originals) {
    const html = page(entry);
    assert.match(html, />Original Physcratic problem</, entry.id);
    assert.doesNotMatch(html, /Transcribed/, entry.id);
    assert.doesNotMatch(html, pdf, entry.id);
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) assert.doesNotMatch(href, pdf, `${entry.id}: ${href}`);
    // Neither the catalogue entry nor the published document carries a file name that a page could link to.
    assert.doesNotMatch(JSON.stringify(entry), pdf, entry.id);
    const document = full(entry);
    assert.equal(document.statementFile, undefined, entry.id);
    assert.equal(document.solutionFile, undefined, entry.id);
    assert.doesNotMatch(JSON.stringify(document), pdf, entry.id);
  }
});

test("an original problem's library card has no PDF link", () => {
  for (const entry of originals) {
    const html = renderToStaticMarkup(createElement(UnifiedProblemCard, { problem: { key: `arena:${entry.id}`, kind: "arena", id: entry.id, title: entry.title, tags: [entry.topic, ...entry.tags], summary: entry.summary, elo: getEstimatedProblemElo(entry.id), estimatedDifficulty: null, author: null } }));
    assert.match(html, new RegExp(`href="/dashboard/problems/${entry.id}"`), entry.id);
    assert.doesNotMatch(html, pdf, entry.id);
  }
});

test("older Arena problems omit the transcription subtitle without claiming original authorship", () => {
  for (const entry of older) {
    const html = page(entry);
    assert.doesNotMatch(html, /Transcribed text and LaTeX, with original diagrams\./, entry.id);
    assert.match(html, /<h2>Problem statement<\/h2>/, entry.id);
    assert.match(html, /<article[^>]*class="arena-document/, entry.id);
    assert.doesNotMatch(html, /Original Physcratic problem/, entry.id);
  }
});
