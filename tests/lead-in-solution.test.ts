// The student side of a lead-in next to a problem level solution PDF: the PDF button shows, the lead-in has no empty
// solution heading, and the answer form has no box for the lead-in.
import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicSolutionView } from "../components/authored/public-solution-panel";
import { answerableParts } from "../lib/authored-answer-form";
import type { PublicSolution } from "../lib/authored-public-solution-contracts";
import { publicSolutionPolicy } from "../lib/authored-solution-policy";

(globalThis as { React?: unknown }).React = React;
const id = () => crypto.randomUUID();
const text = (t: string) => ({ id: id(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });

test("a lead-in on a problem with a solution PDF: the PDF button shows, and the lead-in has no heading and no box", () => {
  const problemId = id(), revisionId = id(), pdf = id();
  const parts = [
    { id: id(), label: "a", answerMode: "manual" as const },
    { id: id(), label: "a(i)", answerMode: "numeric" as const },
    { id: id(), label: "a(ii)", answerMode: "expression" as const },
  ];
  const solution: PublicSolution = {
    problemId, revisionId, policy: publicSolutionPolicy,
    parts: parts.map((p, i) => ({ partId: p.id, label: p.label, hints: [], solution: i === 1 ? [text("Use Hooke's law.")] : [] })),
    media: [{ id: pdf, purpose: "solution-pdf", mediaType: "application/pdf", url: `/api/authored-problems/${problemId}/public-solution/media/${pdf}?revisionId=${revisionId}` }],
  };
  const html = renderToStaticMarkup(createElement(PublicSolutionView, { solution }));
  assert.match(html, /Open the official solution \(PDF\)/, "the PDF button shows");
  assert.match(html, /id="public-solution-[^"]*"/);
  assert.equal(html.includes(`public-solution-${parts[0].id}`), false, "no empty heading for the lead-in");
  assert.equal(html.includes(`public-solution-${parts[1].id}`), true, "a sub-part's worked solution shows");
  assert.deepEqual(answerableParts([{ parts }]).map((p) => p.label), ["a(i)", "a(ii)"], "no answer box for the lead-in");
});
