// A community equation alone on its line is centred in display style in every reader place, and the Studio preview shows it the
// same way. An equation in a sentence stays inline. Old content renders as before, with a lone equation now centred.
import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthoredBlocks } from "../components/authored/authored-blocks";
import { PublicSolutionView } from "../components/authored/public-solution-panel";
import { PublicHints } from "../components/authored/public-hints";
import { PublicStatement } from "../components/authored/student-workspace";
import { EquationPlacement, MathTextBlock, ReaderBlocks } from "../components/authoring/editor-fields";
import { publicAuthoredRevision, type AuthoredDocument } from "../lib/problem-authoring";
import type { PublicSolution } from "../lib/authored-public-solution-contracts";
import { publicSolutionPolicy } from "../lib/authored-solution-policy";

(globalThis as { React?: unknown }).React = React;
const id = () => crypto.randomUUID();
type Spans = Extract<AuthoredDocument["context"][number], { kind: "text" }>["spans"];
const block = (spans: Spans) => ({ id: id(), kind: "text" as const, spans });
const t = (text: string) => ({ kind: "text" as const, text });
const m = (latex: string) => ({ kind: "math" as const, latex });

// A worked solution written the way community authors write it today: sentences, then an equation on its own line.
const lone = block([t("Taking moments about the pivot,\n"), m("Mg\\frac{L}{6}=mgx"), t("\nso the distance follows.")]);
const sentence = block([t("A particle moves with "), m("E=\\frac12 mv^2"), t(" along the track.")]);

/** The display equations in some markup, and the inline ones. */
const displays = (html: string) => html.match(/data-math-preview="block"[^>]*class="math-formula community-display/g)?.length ?? 0;
const inlines = (html: string) => html.match(/data-math-preview="inline"/g)?.length ?? 0;

function assertReaderShape(html: string, where: string) {
  assert.equal(displays(html), 1, `${where}: the lone equation is a display equation`);
  assert.equal(inlines(html), 1, `${where}: the equation in a sentence stays inline`);
  assert.match(html, /katex-display/, `${where}: KaTeX display style, centred like the originals`);
  assert.match(html, /<math[^>]*display="block"/, `${where}: MathML stays for screen readers`);
  assert.match(html, /Taking moments about the pivot,<\/span><\/p>/, `${where}: the text before is its own paragraph`);
  assert.match(html, /<p[^>]*><span>so the distance follows\.<\/span><\/p>/, `${where}: the text after is its own paragraph`);
}

test("the statement, a section and a part all centre a lone equation", () => {
  const partId = id();
  const doc: AuthoredDocument = {
    title: "Lever", topicTags: [], methodTags: [], estimatedDifficulty: "1200",
    context: [lone, sentence],
    sections: [{ id: id(), title: "", blocks: [], parts: [{ id: partId, label: "a", answerMode: "numeric", blocks: [block([m("x=\\frac L6")])] }] }],
    provenance: { kind: "original", source: "", rightsDeclaration: "Mine." }, attachments: [],
  };
  const revision = publicAuthoredRevision({ id: id(), problemId: id(), number: 1, schemaVersion: 1, content: doc, publishedAt: new Date().toISOString() });
  const html = renderToStaticMarkup(createElement(PublicStatement, { revision, problemId: revision.problemId }));
  assert.equal(displays(html), 2, "the context's lone equation and the part's lone equation");
  assert.equal(inlines(html), 1);
  const part = html.slice(html.indexOf(`part-${partId}`));
  assert.equal(displays(part), 1, "the part text centres its lone equation");
});

const solution = (blocks: AuthoredDocument["context"], hints: AuthoredDocument["context"] = []): PublicSolution => {
  const problemId = id(), revisionId = id();
  return { problemId, revisionId, policy: publicSolutionPolicy, parts: [{ partId: id(), label: "a", hints, solution: blocks }], media: [] };
};

test("the public worked solution centres a lone equation", () => {
  assertReaderShape(renderToStaticMarkup(createElement(PublicSolutionView, { solution: solution([lone, sentence]) })), "worked solution");
});

test("an open hint centres a lone equation", () => {
  // Each text block starts a hint, so these are two hints, both opened.
  const s = solution([], [lone, sentence]);
  const html = renderToStaticMarkup(createElement(PublicHints, { solution: s, shown: { [s.parts[0].partId]: 2 }, onShownChange: () => {} }));
  assertReaderShape(html, "hint");
});

test("the Studio student preview shows exactly what the reader shows for text", () => {
  const preview = renderToStaticMarkup(createElement(ReaderBlocks, { blocks: [lone, sentence] }));
  const reader = renderToStaticMarkup(createElement(AuthoredBlocks, { blocks: [lone, sentence], problemId: id(), revisionId: id() }));
  assertReaderShape(preview, "preview");
  // The same structure. Only the reader's line height and its keyboard scroll stop for wide maths differ.
  const shape = (html: string) => html.replace(/ (class|tabindex|role|aria-label)="[^"]*"/g, "");
  assert.equal(shape(preview), shape(reader));
});

test("the legacy approved worked solution uses the same text rule", () => {
  const source = readFileSync("components/authored/worked-solution.tsx", "utf8");
  assert.match(source, /<MathTextBlock key=\{b\.id\} spans=\{b\.spans\}/);
});

test("a block with no lone equation is the same single paragraph as before", () => {
  const html = renderToStaticMarkup(createElement(MathTextBlock, { spans: sentence.spans, className: "leading-8" }));
  assert.ok(html.startsWith('<p class="leading-8"><span>A particle moves with </span>'));
  assert.equal(html.includes("data-text-block"), false);
  assert.equal(displays(html), 0);
});

test("a lone equation the author keeps with the text stays inline and left aligned", () => {
  const html = renderToStaticMarkup(createElement(MathTextBlock, { spans: [t("So\n"), m("\\textstyle x=1"), t("\nthen")], className: "" }));
  assert.equal(displays(html), 0);
  assert.equal(inlines(html), 1);
});

test("a very long lone equation scrolls inside its own box", () => {
  const long = Array(40).fill("x^2+v^2").join("+");
  const html = renderToStaticMarkup(createElement(MathTextBlock, { spans: [m(long)], className: "", keyboardScrollable: true }));
  assert.match(html, /class="math-formula community-display block max-w-full overflow-x-auto/);
  assert.match(html, /tabindex="0" role="group" aria-label="Mathematical expression"/, "a keyboard stop, so it can be scrolled without a mouse");
});

test("existing sample content with a lone equation still renders, with the equation now centred", () => {
  // The shape of content saved before this change: a whole text block that is one equation, next to the existing equation block.
  const old = [block([m("\\frac{d^2 x}{dt^2}+\\omega^2x=0")]), { id: id(), kind: "math" as const, latex: "F=-kx" }, block([t("Study the motion below.")])];
  const html = renderToStaticMarkup(createElement(AuthoredBlocks, { blocks: old, problemId: id(), revisionId: id() }));
  assert.equal(displays(html), 2, "the lone equation and the equation block look the same");
  assert.match(html, /Study the motion below\./);
  assert.equal(html.includes("Equation preview unavailable"), false);
});

test("the placement control has two named buttons with an announced pressed state", () => {
  const centred = renderToStaticMarkup(createElement(EquationPlacement, { centred: true, onChoose: () => {} }));
  assert.match(centred, /role="group" aria-label="Equation position"/);
  assert.match(centred, /aria-pressed="true"[^>]*>.*Centre this equation/);
  assert.match(centred, /aria-pressed="false"[^>]*>.*Keep with the text/);
  assert.match(centred, /min-h-11/, "44px tap target");
  const kept = renderToStaticMarkup(createElement(EquationPlacement, { centred: false, onChoose: () => {} }));
  assert.match(kept, /aria-pressed="false"[^>]*>.*Centre this equation/);
  assert.match(kept, /aria-pressed="true"[^>]*>.*Keep with the text/);
  // The chosen button is ticked as well as tinted, so the state is not shown by colour alone.
  assert.equal(kept.match(/lucide-check/g)?.length, 1);
  const tooLong = renderToStaticMarkup(createElement(EquationPlacement, { centred: true, canKeep: false, onChoose: () => {} }));
  assert.match(tooLong, /disabled=""[^>]*>.*Keep with the text/);
});
