import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArenaDocument } from "../components/physics/arena-document";
import { SolutionCard, SolutionEmpty, SolutionLoading, SolutionRetry, SolutionUnavailable, solutionCopy } from "../components/physics/solution-frame";
import { PublicSolutionUnavailable, PublicSolutionView } from "../components/authored/public-solution-panel";

(globalThis as { React?: typeof React }).React = React;
const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const section = 'class="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-muted/40 p-4 text-foreground sm:p-6"';
const chip = (letter: string) => `<span aria-hidden="true">${letter}</span><span class="sr-only">Part ${letter}</span>`;
const problemId = "11111111-1111-4111-8111-111111111111", revisionId = "22222222-2222-4222-8222-222222222222";
const text = (id: string, value: string) => ({ id, kind: "text" as const, spans: [{ kind: "text" as const, text: value }] });
const solution = (parts: { partId: string; label: string; solution: ReturnType<typeof text>[] }[]) => ({ problemId, revisionId, parts, media: [] }) as never;

test("Arena and community solutions share the part chip and the bordered section", () => {
  const arena = html(createElement(ArenaDocument, { content: "## (a) Speed\n\nUse energy.\n\n## (b)\n\nUse time." }));
  const community = html(createElement(PublicSolutionView, { solution: solution([
    { partId: "33333333-3333-4333-8333-333333333333", label: "a", solution: [text("44444444-4444-4444-8444-444444444444", "Use energy.")] },
    { partId: "55555555-5555-4555-8555-555555555555", label: "(b)", solution: [text("66666666-6666-4666-8666-666666666666", "Use time.")] },
  ]) }));
  for (const out of [arena, community]) {
    assert.equal(out.split(section).length - 1, 2, "one bordered section per part");
    assert.match(out, new RegExp(chip("a").replace(/[()]/g, "\\$&")));
    assert.match(out, new RegExp(chip("b")));
  }
  assert.match(community, /<h2[^>]*>Worked solution<\/h2>/);
  assert.match(community, /Contains spoilers\./);
  // The old community look is gone: a plain "Part a" heading and its own padded card.
  assert.doesNotMatch(community, /<h3 class="font-semibold">Part /);
  assert.doesNotMatch(community, /aria-label="Public worked solution"/);
});

test("an empty community solution shows the shared empty notice", () => {
  const out = html(createElement(PublicSolutionView, { solution: solution([{ partId: "33333333-3333-4333-8333-333333333333", label: "a", solution: [] }]) }));
  assert.match(out, new RegExp(`<p role="status"[^>]*>${solutionCopy.empty}</p>`));
  assert.doesNotMatch(out, /for this revision/);
  assert.doesNotMatch(out, /Contains spoilers/, "nothing is shown, so no spoiler warning");
});

test("every state uses one wording inside the solution card", () => {
  const card = (child: React.ReactElement) => html(createElement(SolutionCard, { description: "D" } as never, child));
  assert.match(card(createElement(SolutionLoading)), /role="status"[\s\S]*Loading worked solution…/);
  const retry = card(createElement(SolutionRetry, { onRetry() {} }));
  assert.match(retry, /role="alert"/);
  assert.match(retry, /Could not load the worked solution/);
  assert.match(retry, /<button[^>]*min-h-11[^>]*>[\s\S]*Retry worked solution<\/button>/);
  assert.match(card(createElement(SolutionEmpty)), /No worked solution has been supplied for this problem\./);
  assert.match(card(createElement(SolutionUnavailable)), /role="status"[^>]*>The worked solution is temporarily unavailable\.</);
  const flagOff = html(createElement(PublicSolutionUnavailable));
  assert.match(flagOff, /<h2[^>]*>Worked solution<\/h2>/);
  assert.match(flagOff, /temporarily unavailable/);
  assert.doesNotMatch(flagOff, /Contains spoilers|as published/, "with the flag off nothing is published or shown");
  for (const old of ["Loading typeset problem", "The worked solution could not be loaded. Please retry.", "Imported page, no derivation supplied"]) {
    for (const out of [retry, flagOff, card(createElement(SolutionLoading))]) assert.doesNotMatch(out, new RegExp(old));
  }
});
