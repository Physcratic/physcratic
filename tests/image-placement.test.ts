import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { authoredDraftSchema } from "../lib/problem-authoring";
import { draftPayload, editorDraftSchema, newProblem, type EditorBlock, type EditorDraft } from "../lib/problem-authoring-editor";
import { blockName, ensureSimpleShape, movedMessage, pictureOf, placeInStatement, blocksSpans, setQuestionBlocks, allParts } from "../components/authoring/simple-model";
import { BlockOrder } from "../components/authoring/block-order";
import { PublicStatement } from "../components/authored/public-statement";

(globalThis as { React?: unknown }).React = React;
createRequire(import.meta.url)("./server-only-register.cjs");

const uuid = () => crypto.randomUUID();
const text = (t: string): EditorBlock => ({ id: uuid(), kind: "text", spans: [{ kind: "text", text: t }] });
const math = (latex: string): EditorBlock => ({ id: uuid(), kind: "math", latex });
const image = (alt: string, caption = ""): EditorBlock => ({ id: uuid(), kind: "image", mediaId: uuid(), alt, caption });
const ids = (blocks: readonly EditorBlock[]) => blocks.map((b) => b.id);
/** Moves the block at `from` so it ends up at `to`, as a drop or Move up and Move down does. */
function moveBlockTo(blocks: readonly EditorBlock[], from: number, to: number): EditorBlock[] | null {
  if (!blocks[from] || to < 0 || to >= blocks.length || from === to) return null;
  const before = to < from ? blocks[to].id : blocks[to + 1]?.id ?? null;
  return placeInStatement(blocks, { block: blocks[from].id }, { before })?.blocks ?? null;
}
const wordsOf = (b: EditorBlock) => (b.kind === "text" ? b.spans.map((s) => (s.kind === "text" ? s.text : `$${s.latex}$`)).join("") : b.kind === "image" ? `<${b.alt}>` : `[${b.latex}]`);
const canMoveBlockTo = (blocks: readonly EditorBlock[], from: number, to: number) => moveBlockTo(blocks, from, to) !== null;

/** The author's case: the question, a heading of concepts, and the picture that the old editor always put last. */
function authorsProblem() {
  const question = text("A block slides down a ramp. Find its speed at the bottom.");
  const concepts = text("Concepts and results used in this problem");
  const energy = math("mgh = \\tfrac{1}{2}mv^2");
  const picture = image("A block on a ramp of height h");
  return { question, concepts, energy, picture, blocks: [question, concepts, energy, picture] };
}

function draftWith(blocks: EditorBlock[], context: EditorBlock[] = []): EditorDraft {
  const d: EditorDraft = { problemId: uuid(), version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) };
  d.content.title = "Block on a Ramp";
  d.content.context = context;
  d.content.sections = [{ id: uuid(), title: "", blocks: [], parts: [{ id: uuid(), label: "a", answerMode: "manual", blocks }] }];
  d.privateParts = [{ partId: d.content.sections[0].parts[0].id, key: { kind: "manual" }, hints: [], solution: [text("Use energy.")] }];
  d.content.attachments = [...context, ...blocks].flatMap((b) => (b.kind === "image" ? [{ id: b.mediaId, purpose: "statement-image" as const }] : []));
  return d;
}

const REVISION = "22222222-2222-4222-8222-222222222222";
const revisionOf = (d: EditorDraft) => ({ id: REVISION, content: structuredClone(d.content) }) as never;
const render = (d: EditorDraft) => renderToStaticMarkup(createElement(PublicStatement, { revision: revisionOf(d), problemId: d.problemId }));
/** Where each marker first shows in the published statement. */
const order = (out: string, markers: string[]) => markers.map((m) => { const i = out.indexOf(m); assert.ok(i >= 0, `${m} is on the page`); return i; });
const ascending = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1] < x);

test("a picture moves up past text and equations, one step at a time, to sit before the concepts", () => {
  const { question, concepts, energy, picture, blocks } = authorsProblem();
  const once = moveBlockTo(blocks, 3, 2);
  assert.ok(once);
  assert.deepEqual(ids(once), ids([question, concepts, picture, energy]));
  const twice = moveBlockTo(once, 2, 1);
  assert.ok(twice);
  assert.deepEqual(ids(twice), ids([question, picture, concepts, energy]));
  // The input list is not changed.
  assert.deepEqual(ids(blocks), ids([question, concepts, energy, picture]));
  // Even above the question text: the question field still edits the same text.
  const top = moveBlockTo(twice, 1, 0);
  assert.ok(top);
  assert.deepEqual(ids(top), ids([picture, question, concepts, energy]));
});

test("a drag moves a block any distance in one go, both ways", () => {
  const { question, concepts, energy, picture, blocks } = authorsProblem();
  assert.deepEqual(ids(moveBlockTo(blocks, 3, 1)!), ids([question, picture, concepts, energy]));
  assert.deepEqual(ids(moveBlockTo(moveBlockTo(blocks, 3, 1)!, 1, 3)!), ids(blocks));
});

test("a move that would change which text or picture the question fields edit is refused", () => {
  const { blocks } = authorsProblem();
  // The concepts text going above the question text would become the question.
  assert.equal(moveBlockTo(blocks, 1, 0), null);
  assert.equal(canMoveBlockTo(blocks, 1, 0), false);
  // A second picture passing the first would swap which one the picture box edits.
  const two = [text("Q"), image("First"), image("Second")];
  assert.equal(moveBlockTo(two, 2, 1), null);
  // Out of range and no-op moves.
  assert.equal(moveBlockTo(blocks, 0, 0), null);
  assert.equal(moveBlockTo(blocks, 0, 9), null);
  assert.equal(moveBlockTo(blocks, -1, 0), null);
  // The question field and picture box keep their blocks after an allowed move.
  const moved = moveBlockTo(blocks, 3, 1)!;
  assert.deepEqual(blocksSpans(moved), blocksSpans(blocks));
  assert.deepEqual(pictureOf(moved), pictureOf(blocks));
});

test("each move is announced with the new position and its neighbour", () => {
  const { blocks } = authorsProblem();
  const moved = moveBlockTo(blocks, 3, 1)!;
  assert.equal(movedMessage(moved, 1), "Image moved to position 2 of 4, before Text, Concepts and results used in this problem.");
  const last = moveBlockTo(moved, 1, 3)!;
  assert.equal(movedMessage(last, 3), "Image moved to position 4 of 4, after Equation, mgh = \\tfrac{1}{2}mv^2.");
  assert.equal(blockName(image("", "")), "Image");
  assert.equal(blockName(text("   ")), "Empty text");
  assert.match(blockName(text("x".repeat(80))), /^Text, x{47}…$/);
});

test("the published statement shows the picture exactly where the author put it", () => {
  const { blocks } = authorsProblem();
  const d = draftWith(blocks);
  const part = allParts(d)[0].part;
  const markers = ["A block slides down", "Concepts and results", "A block on a ramp of height h"];
  // As saved by the old editor: the picture last.
  const [q0, c0, p0] = order(render(d), markers);
  assert.ok(q0 < c0 && c0 < p0, "old order: question, concepts, picture");
  // Moved before the concepts.
  setQuestionBlocks(d, part.id, moveBlockTo(part.blocks, 3, 1)!);
  const saved = editorDraftSchema.parse(JSON.parse(JSON.stringify({ ...authoredDraftSchema.parse({ problemId: d.problemId, version: 1, ...draftPayload(d) }), state: "draft", slug: "block-on-a-ramp" })));
  const [q1, c1, p1] = order(render(saved), markers);
  assert.ok(q1 < p1 && p1 < c1, "new order survives save: question, picture, concepts");
});

test("the main question picture moves among the shared setup text the same way", () => {
  const intro = text("Two blocks on a table.");
  const pic = image("Two blocks joined by a spring");
  const note = text("Concepts and results used in this problem");
  const context = [intro, note, pic];
  const moved = moveBlockTo(context, 2, 1)!;
  const d = draftWith([text("Find the period.")], moved);
  assert.ok(ascending(order(render(d), ["Two blocks on a table", "Two blocks joined by a spring", "Concepts and results"])));
});

test("an old problem renders unchanged: opening it moves nothing, and the order list shows blocks with one handle each", () => {
  const { blocks } = authorsProblem();
  const d = draftWith(blocks, [text("Setup"), image("Setup picture"), math("k = 1")]);
  const before = render(d);
  const content = structuredClone(d.content);
  ensureSimpleShape(d);
  // Rendering the order lists runs no change.
  let changes = 0;
  const list = (bs: EditorBlock[]) => renderToStaticMarkup(createElement(BlockOrder, { heading: "Order of the question", blocks: bs, onChange: () => void changes++ }));
  const out = list(allParts(d)[0].part.blocks) + list(d.content.context);
  assert.equal(changes, 0);
  assert.deepEqual(d.content, content, "the content is the same");
  assert.equal(render(d), before, "the published statement is the same markup");
  // Blocks in stored order, each with one 44px handle named after the block and its position.
  assert.ok(ascending(order(out, ["Actions for Text, A block slides down", "Actions for Text, Concepts and results", "Actions for Equation, mgh", "Actions for Image, A block on a ramp"])));
  assert.match(out, /aria-label="Actions for Image, A block on a ramp of height h, position 4 of 4"/);
  assert.equal((out.match(/size-11 cursor-grab/g) ?? []).length, 4 + 3, "one handle per block");
  // No Move up, Move down or Split buttons until a handle is opened.
  assert.doesNotMatch(out, /Move up|Move down|Split|data-act=/);
  // Fewer than two blocks: no list at all. Text and an equation now show one, since equations move too.
  assert.equal(list([image("Alone")]), "");
  assert.equal(list([text("Only text")]), "");
  assert.notEqual(list([text("Only text"), math("x")]), "");
});

test("a picture dropped between two lines of the question splits the text there", () => {
  const question: EditorBlock = { id: uuid(), kind: "text", spans: [{ kind: "text", text: "A block slides down a ramp of height " }, { kind: "math", latex: "h" }, { kind: "text", text: ".\n\nConcepts and results used in this problem\nEnergy is conserved." }] };
  const picture = image("A block on a ramp of height h");
  const placed = placeInStatement([question, picture], { block: picture.id }, { inside: question.id, afterLine: 0 })!.blocks;
  assert.equal(placed[0].id, question.id, "the first line keeps the block, so the question field still edits it");
  assert.deepEqual(blocksSpans(placed), [{ kind: "text", text: "A block slides down a ramp of height " }, { kind: "math", latex: "h" }, { kind: "text", text: "." }]);
  assert.deepEqual(placed.map(wordsOf), ["A block slides down a ramp of height $h$.", "<A block on a ramp of height h>", "Concepts and results used in this problem\nEnergy is conserved."]);
  // Published in that order.
  const d = draftWith(placed);
  assert.ok(ascending(order(render(d), ["A block slides down", "A block on a ramp of height h", "Concepts and results", "Energy is conserved"])));
  // A second text dropped between the question's lines is fine too, since the question keeps its first line.
  const note = text("A note");
  const between = placeInStatement([question, note], { block: note.id }, { inside: question.id, afterLine: 2 })!.blocks;
  assert.deepEqual(between.map(wordsOf), ["A block slides down a ramp of height $h$.\n\nConcepts and results used in this problem", "A note", "Energy is conserved."]);
  // But not above the question, where it would become the question.
  assert.equal(placeInStatement([question, note], { block: note.id }, { before: question.id }), null);
});
