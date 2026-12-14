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
import { PublicStatement } from "../components/authored/public-statement";
import { BlocksEditor, EquationPlacement, MathTextBlock, ReaderBlocks } from "../components/authoring/editor-fields";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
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

/** Each button in some markup, with its own opening tag and its text, so a check on one button never reads another. */
function buttons(html: string) {
  return [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ tag: m[1], inner: m[2], text: m[2].replace(/<[^>]+>/g, "").trim() }));
}
function button(html: string, name: string) {
  const found = buttons(html).filter((b) => b.text === name);
  assert.equal(found.length, 1, `one button named ${name}`);
  return found[0].tag;
}

test("the placement control has two named buttons with an announced pressed state", () => {
  const centred = renderToStaticMarkup(createElement(EquationPlacement, { centred: true, onChoose: () => {} }));
  assert.match(centred, /role="group" aria-label="Equation position"/);
  assert.match(button(centred, "Centre this equation"), /aria-pressed="true"/);
  assert.match(button(centred, "Keep with the text"), /aria-pressed="false"/);
  for (const name of ["Centre this equation", "Keep with the text"]) {
    assert.match(button(centred, name), /min-h-11/, "44px tap target");
    assert.doesNotMatch(button(centred, name), / disabled=""/, `${name} is enabled`);
  }
  const kept = renderToStaticMarkup(createElement(EquationPlacement, { centred: false, onChoose: () => {} }));
  assert.match(button(kept, "Centre this equation"), /aria-pressed="false"/);
  assert.match(button(kept, "Keep with the text"), /aria-pressed="true"/);
  // The chosen button is ticked as well as tinted, so the state is not shown by colour alone.
  assert.equal(kept.match(/lucide-check/g)?.length, 1);
  assert.match(buttons(kept).find((b) => b.text === "Keep with the text")!.inner, /lucide-check/, "the tick is on Keep with the text");
  assert.doesNotMatch(kept, /too long to keep/);
});

test("Keep with the text is disabled when the mark would not fit, and a visible line says why", () => {
  const html = renderToStaticMarkup(createElement(EquationPlacement, { centred: true, canKeep: false, onChoose: () => {} }));
  const keep = button(html, "Keep with the text");
  assert.match(keep, / disabled=""/, "Keep with the text is disabled");
  assert.doesNotMatch(button(html, "Centre this equation"), / disabled=""/, "Centre this equation stays enabled");
  const describedBy = /aria-describedby="([^"]+)"/.exec(keep)?.[1];
  assert.ok(describedBy, "the reason is tied to the button");
  const note = new RegExp(`<p id="${describedBy}"[^>]*>([^<]+)</p>`).exec(html)?.[1];
  assert.equal(note, "This equation is too long to keep with the text. Make it a little shorter first.");
});

test("a standalone equation block and an equation in a sentence keep a typed leading \\textstyle in the field and preview", () => {
  const block = { id: id(), kind: "math" as const, latex: "\\textstyle F=ma" };
  const inSentence = { id: id(), kind: "text" as const, spans: [t("The force is "), m("\\textstyle G=mg"), t(" here.")] };
  const html = renderToStaticMarkup(createElement(ConfirmProvider, null, createElement(BlocksEditor, { blocks: [block, inSentence], onChange: () => {}, label: "Hints", scope: "solution" })));
  const areas = [...html.matchAll(/<textarea[^>]*>([^<]*)<\/textarea>/g)].map((m) => m[1]);
  assert.ok(areas.includes("\\textstyle F=ma"), "the equation block field shows the mark as typed");
  assert.ok(areas.includes("\\textstyle G=mg"), "the in-sentence equation field shows the mark as typed");
  assert.equal(html.includes("Equation position"), false, "no placement control for either");
  // The block preview is a display equation, as readers show it.
  assert.match(html, /aria-label="Hints equation 1 preview"><span data-math-preview="block"/);
});

test("a lone equation in the block editor hides the mark in its field and offers the choice", () => {
  const lone = { id: id(), kind: "text" as const, spans: [t("So\n"), m("\\textstyle x=1")] };
  const html = renderToStaticMarkup(createElement(ConfirmProvider, null, createElement(BlocksEditor, { blocks: [lone], onChange: () => {}, label: "Hints", scope: "solution" })));
  const areas = [...html.matchAll(/<textarea[^>]*>([^<]*)<\/textarea>/g)].map((m) => m[1]);
  assert.ok(areas.includes("x=1"), "the field shows the equation without the mark");
  assert.match(button(html, "Keep with the text"), /aria-pressed="true"/);
});

test("a lone equation has the same 24px gap between blocks as inside one block", () => {
  // The equation box adds 8px above and below (py-2). Inside a block the lines are 16px apart (gap-4), and blocks are 16px
  // apart too (space-y-4), so the gap to the text is 24px either way. Blocks were 20px apart, which made it 28.
  const html = renderToStaticMarkup(createElement(AuthoredBlocks, { blocks: [lone, block([m("F=ma")]), { id: id(), kind: "math", latex: "p=mv" }, sentence], problemId: id(), revisionId: id() }));
  const root = html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
  assert.match(root, /(^| )space-y-4( |$)/, "16px between blocks");
  assert.doesNotMatch(root, /space-y-5/);
  assert.match(html, /data-text-block="" class="flex min-w-0 flex-col gap-4"/, "16px between the lines of one block");
  assert.equal(html.match(/class="math-formula community-display block max-w-full overflow-x-auto py-2 /g)?.length, 3, "each display equation box has 8px above and below");
});
