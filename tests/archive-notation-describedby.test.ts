import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig } from "swr";
import { ArchiveAnswerPanel } from "../components/physics/archive-answer-panel";
import type { ArchiveMetadata } from "../lib/archive-grading-contracts";

globalThis.React = React;
const notation = "The boxes use m for the mass, g for gravity and k for the drag constant.";
const metadata = (problemId: string, referenceNotation?: string): ArchiveMetadata => ({
  problemId, version: "a".repeat(64),
  parts: [
    { id: "a", sourcePart: "A", label: "Speed", kind: "numeric", unit: "m/s", symbols: [], symbolConditions: [], help: "Enter the speed in m/s." },
    { id: "b", sourcePart: "B", label: "Terminal speed", kind: "expression", unit: "", symbols: ["m", "g", "k"], symbolConditions: [], help: "Use m, g and k." },
  ],
  ...(referenceNotation ? { referenceNotation } : {}),
});
const render = (...panels: ArchiveMetadata[]) => renderToStaticMarkup(createElement(SWRConfig, {
  value: { fallback: Object.fromEntries(panels.map(m => [`/corpus/grading/${m.problemId}.json`, m])) },
}, ...panels.map(m => createElement(ArchiveAnswerPanel, { key: m.problemId, problemId: m.problemId, saveProgress: false }))));
const describedBy = (html: string) => [...html.matchAll(/aria-describedby="([^"]*)"/g)].map(m => m[1].split(" "));

test("every answer box points at its panel's notation line, and the line reads the same", () => {
  const html = render(metadata("apho-2018-t1", notation), metadata("apho-2018-t2", notation));
  const ids = [...html.matchAll(/<p id="([^"]+)" class="text-sm leading-relaxed text-muted-foreground">([^<]*)<\/p>/g)];
  assert.equal(ids.length, 2, html.slice(0, 400));
  assert.ok(ids.every(m => m[2] === notation), "visible text unchanged");
  assert.notEqual(ids[0][1], ids[1][1], "one id per panel");
  const [first, second] = html.split(ids[1][0]);
  const firstBoxes = describedBy(first).filter(list => list.some(id => id.endsWith("-result")));
  const secondBoxes = describedBy(second).filter(list => list.some(id => id.endsWith("-result")));
  assert.ok(firstBoxes.length >= 1 && secondBoxes.length >= 1, "boxes rendered");
  assert.ok(firstBoxes.every(list => list.includes(ids[0][1]) && !list.includes(ids[1][1])));
  assert.ok(secondBoxes.every(list => list.includes(ids[1][1]) && !list.includes(ids[0][1])));
});
test("without a notation line the boxes are described as before", () => {
  const html = render(metadata("apho-2018-t1"));
  assert.doesNotMatch(html, /-notation/);
  assert.ok(describedBy(html).some(list => list.some(id => id.endsWith("-result"))));
});
