import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig } from "swr";
import { ArchiveAnswerPanel } from "../components/physics/archive-answer-panel";
import { archiveAnswer } from "../components/physics/imported-problem-reader";
import type { ArchiveMetadata } from "../lib/archive-grading-contracts";

// The archive answer column is the Arena's: one card per part, the calculator, then Check as the last action.
globalThis.React = React;
const notation = "The boxes use m for the mass and g for gravity.";
const metadata: ArchiveMetadata = {
  problemId: "apho-2018-t1", version: "b".repeat(64), referenceNotation: notation,
  parts: [
    { id: "a", sourcePart: "A", label: "Speed", kind: "numeric", unit: "m/s", symbols: [], symbolConditions: [], help: "Enter the speed." },
    { id: "b", sourcePart: "B", label: "Terminal speed", kind: "expression", unit: "", symbols: ["m", "g"], symbolConditions: [], help: "Use m and g." },
    { id: "c", sourcePart: "C", label: "Sketch the path", kind: "self-review", unit: "", symbols: [], symbolConditions: [], help: "Draw it." },
  ],
};
const panel = () => renderToStaticMarkup(createElement(SWRConfig, { value: { fallback: { [`/corpus/grading/${metadata.problemId}.json`]: metadata } } },
  createElement(ArchiveAnswerPanel, { problemId: metadata.problemId, saveProgress: false })));
const at = (html: string, pattern: RegExp) => { const index = html.search(pattern); assert.ok(index >= 0, String(pattern)); return index; };

test("each part gets its own card with its letter, in order", () => {
  const html = panel();
  const cards = [...html.matchAll(/<div[^>]*class="[^"]*rounded-lg border bg-card p-4[^"]*"/g)];
  assert.equal(cards.length, 3, "one card per part, self-review included");
  const chips = [...html.matchAll(/bg-idle-tint[^"]*">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(chips, ["A", "B", "C"]);
  assert.match(html, /inputMode="decimal"|inputmode="decimal"/, "a number box opens the number keyboard");
  assert.match(html, /\(m\/s\)/, "the unit is named in the label");
  assert.match(html, /Your reasoning for C/, "a self-review part keeps its reasoning box");
});

test("the notation line sits above the boxes, then the calculator, then Check last", () => {
  const html = panel();
  const line = at(html, new RegExp(notation.replace(/\./g, "\\.")));
  const firstCard = at(html, /rounded-lg border bg-card p-4/);
  const calculator = at(html, /Equation calculator/);
  const check = at(html, />Check answer</);
  assert.ok(line < firstCard && firstCard < calculator && calculator < check);
  assert.equal((html.match(/Equation calculator/g) ?? []).length, 1);
  // Community pages pass showCheckIntro={false}. The Arena and archive panel keeps the intro under the Check step.
  assert.equal((html.match(/Only final answers are checked\./g) ?? []).length, 1);
  assert.ok(at(html, /Only final answers are checked\./) > calculator);
});

test("the one accent button is Check answer, and the calculator stays neutral", () => {
  const html = panel();
  const buttons = [...html.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)];
  const accent = buttons.filter((m) => /\bbg-primary\b/.test(m[1])).map((m) => m[2].replace(/<[^>]+>/g, "").trim());
  assert.deepEqual(accent, ["Check answer"]);
  const calculate = buttons.find((m) => m[2].includes("Calculate"));
  assert.ok(calculate && /\bmin-h-11\b/.test(calculate[1]) && !/\bbg-primary\b/.test(calculate[1]));
  // Only the calculator's own markup: the Math Pad's problem symbol keys in an expression box use the accent on purpose.
  const calculator = html.slice(at(html, /<details class="group\/calculator/), at(html, />Check answer</));
  assert.match(calculator, /Equation calculator/);
  assert.doesNotMatch(calculator, /bg-accent text-accent-foreground/, "the calculator icon tile stays neutral");
});

test("the archive column carries the Arena's document links and no outer card", () => {
  const html = renderToStaticMarkup(createElement("div", null, archiveAnswer({ problemId: "eupho-2018-t1", checkedFields: true, showWrittenSolution: false, onShow: () => {} })));
  assert.match(html, /<section aria-label="Check your answer" class="min-w-0">/, "no border or padding around the part cards");
  assert.match(html, /<nav aria-label="Problem documents"/);
  assert.match(html, /href="#archive-document"[^>]*>Back to statement</);
  assert.match(html, /href="#archive-document"[^>]*>View worked solution</);
  const arena = readFileSync("components/physics/arena-problem-reader.tsx", "utf8");
  assert.match(arena, /<DocumentNav href="#arena-document"/, "both readers share the same links");
  assert.doesNotMatch(arena, /<Card className="min-w-0 shadow-none"><CardContent className="pt-6"><ArchiveAnswerPanel/, "the Arena has no outer card either");
});
