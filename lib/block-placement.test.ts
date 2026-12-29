import assert from "node:assert/strict";
import test from "node:test";
import type { EditorBlock } from "./problem-authoring-editor";
import { copyText, insertAfter, lineGaps, pastedBlock, placeBlock, removeFrom, stepTarget, targetsInOrder } from "./block-placement";
import { BOLD_CLOSE, BOLD_OPEN, emphasisRuns } from "./inline-emphasis";
import { KEEP_WITH_TEXT } from "./lone-equation";

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const text = (t: string, spans?: Extract<EditorBlock, { kind: "text" }>["spans"]): EditorBlock => ({ id: id(), kind: "text", spans: spans ?? [{ kind: "text", text: t }] });
const math = (latex: string): EditorBlock => ({ id: id(), kind: "math", latex });
const image = (alt: string): EditorBlock => ({ id: id(), kind: "image", mediaId: id(), alt, caption: "" });
const ids = (blocks: readonly EditorBlock[]) => blocks.map((b) => b.id);
const words = (block: EditorBlock) => (block.kind === "text" ? block.spans.map((s) => (s.kind === "text" ? s.text : `$${s.latex}$`)).join("") : block.kind === "math" ? `[${block.latex}]` : `<${block.alt}>`);
const fixed = (value: string) => () => value;

test("a block drops before any block or at the end, and dropping where it already is changes nothing", () => {
  const [q, c, e, p] = [text("Question"), text("Concepts"), math("E = mc^2"), image("Ramp")];
  const blocks = [q, c, e, p];
  assert.deepEqual(ids(placeBlock(blocks, { block: p.id }, { before: c.id })!.blocks), ids([q, p, c, e]));
  assert.deepEqual(ids(placeBlock(blocks, { block: p.id }, { before: q.id })!.blocks), ids([p, q, c, e]));
  assert.deepEqual(ids(placeBlock(blocks, { block: q.id }, { before: null })!.blocks), ids([c, e, p, q]));
  assert.equal(placeBlock(blocks, { block: p.id }, { before: null }), null, "already last");
  assert.equal(placeBlock(blocks, { block: c.id }, { before: c.id }), null, "before itself");
  assert.equal(placeBlock(blocks, { block: c.id }, { before: e.id }), null, "before the next block is where it is");
  assert.equal(placeBlock(blocks, { block: "missing" }, { before: null }), null);
  assert.equal(placeBlock(blocks, { block: p.id }, { before: "missing" }), null);
  assert.deepEqual(ids(blocks), ids([q, c, e, p]), "the input is not changed");
});

test("dropping between two lines of a text splits it there, and the top half keeps the text's id", () => {
  const q = text("", [{ kind: "text", text: "A block slides down a ramp of height " }, { kind: "math", latex: "h" }, { kind: "text", text: ".\n\nConcepts used\nEnergy is conserved." }]);
  const p = image("Ramp");
  assert.deepEqual(lineGaps(q), [0, 2], "after the first line and after Concepts used, never after the blank line or the last line");
  const placed = placeBlock([q, p], { block: p.id }, { inside: q.id, afterLine: 0 }, fixed("new-text"));
  assert.ok(placed);
  assert.equal(placed.moved, p.id);
  assert.deepEqual(placed.blocks.map(words), ["A block slides down a ramp of height $h$.", "<Ramp>", "Concepts used\nEnergy is conserved."]);
  assert.equal(placed.blocks[0].id, q.id);
  assert.equal(placed.blocks[2].id, "new-text");
  // Between the last two lines.
  const lower = placeBlock([q, p], { block: p.id }, { inside: q.id, afterLine: 2 })!;
  assert.deepEqual(lower.blocks.map(words), ["A block slides down a ramp of height $h$.\n\nConcepts used", "<Ramp>", "Energy is conserved."]);
  // A text dropped into its own lines is refused.
  assert.equal(placeBlock([q, p], { block: q.id }, { inside: q.id, afterLine: 0 }), null);
});

test("splitting a line keeps each half's bold and italic", () => {
  const stored = `First ${BOLD_OPEN}bold line${BOLD_CLOSE}\n${BOLD_OPEN}still bold${BOLD_CLOSE} then plain`;
  const q = text(stored);
  const p = image("Pulley");
  const placed = placeBlock([q, p], { block: p.id }, { inside: q.id, afterLine: 0 })!;
  const runs = placed.blocks.map((b) => (b.kind === "text" ? b.spans.flatMap((s) => (s.kind === "text" ? emphasisRuns(s.text) : [])) : []));
  assert.deepEqual(runs, [
    [{ text: "First ", bold: false, italic: false }, { text: "bold line", bold: true, italic: false }],
    [],
    [{ text: "still bold", bold: true, italic: false }, { text: " then plain", bold: false, italic: false }],
  ]);
});

test("an equation inside a line comes out as its own block, and its line goes when nothing is left on it", () => {
  const q = text("", [{ kind: "text", text: "Use " }, { kind: "math", latex: "F = ma" }, { kind: "text", text: " here.\nThen\n" }, { kind: "math", latex: `${KEEP_WITH_TEXT}v^2` }, { kind: "text", text: "\nand stop." }]);
  const p = image("Cart");
  // Out of the middle of a sentence, to the end.
  const out = placeBlock([q, p], { block: q.id, math: 1 }, { before: null }, fixed("eq"))!;
  assert.deepEqual(out.blocks.map(words), ["Use  here.\nThen\n$\\textstyle v^2$\nand stop.", "<Cart>", "[F = ma]"]);
  assert.equal(out.moved, "eq");
  assert.equal(out.blocks[0].id, q.id, "the text keeps its id");
  // A lone equation leaves no empty line behind, and loses the keep with the text mark it no longer needs.
  const lone = placeBlock([q, p], { block: q.id, math: 3 }, { before: p.id }, fixed("eq2"))!;
  assert.deepEqual(lone.blocks.map(words), ["Use $F = ma$ here.\nThen\nand stop.", "[v^2]", "<Cart>"]);
  // Into the lines of the same text: after "Then", which moves up a line once the equation's own line has gone.
  const same = placeBlock([q, p], { block: q.id, math: 3 }, { inside: q.id, afterLine: 2 })!;
  assert.deepEqual(same.blocks.map(words), ["Use $F = ma$ here.\nThen", "[v^2]", "and stop.", "<Cart>"]);
  // A span that is not an equation cannot be dragged out.
  assert.equal(placeBlock([q, p], { block: q.id, math: 0 }, { before: null }), null);
});

test("a text left with nothing after its only equation goes, unless it is the first text", () => {
  const q = text("Question");
  const only = text("", [{ kind: "math", latex: "x" }]);
  const p = image("P");
  const out = placeBlock([q, only, p], { block: only.id, math: 0 }, { before: q.id }, fixed("eq"))!;
  assert.deepEqual(out.blocks.map(words), ["[x]", "Question", "<P>"]);
  const first = text("", [{ kind: "math", latex: "y" }]);
  const kept = placeBlock([first, p], { block: first.id, math: 0 }, { before: null }, fixed("eq"))!;
  assert.deepEqual(kept.blocks.map(words), ["", "<P>", "[y]"]);
  assert.equal(kept.blocks[0].id, first.id);
});

test("keyboard moves step through every place a drop can use, the lines of a text included", () => {
  const q = text("Line one\nLine two\nLine three");
  const p = image("Ramp");
  const e = math("a = g");
  let blocks: EditorBlock[] = [q, e, p];
  assert.deepEqual(targetsInOrder(blocks).length, 4 + 2, "before each block, two line gaps and the end");
  const seen: string[][] = [];
  for (let step = stepTarget(blocks, { block: p.id }, -1); step; step = stepTarget(blocks, { block: p.id }, -1)) {
    blocks = step.blocks;
    seen.push(blocks.map(words));
  }
  assert.deepEqual(seen, [
    ["Line one\nLine two\nLine three", "<Ramp>", "[a = g]"],
    ["Line one\nLine two", "<Ramp>", "Line three", "[a = g]"],
    ["Line one", "<Ramp>", "Line two", "Line three", "[a = g]"],
    ["<Ramp>", "Line one", "Line two", "Line three", "[a = g]"],
  ]);
  assert.equal(stepTarget(blocks, { block: p.id }, -1), null, "at the top");
  // And back down, one place at a time.
  const down = stepTarget(blocks, { block: p.id }, 1)!;
  assert.deepEqual(down.blocks.map(words), ["Line one", "<Ramp>", "Line two", "Line three", "[a = g]"]);
  // A refused result is skipped, as Simple refuses one that changes which text the question box edits.
  const firstText = (bs: EditorBlock[]) => bs.find((b) => b.kind === "text")?.id;
  const skip = stepTarget([q, e], { block: e.id }, -1, (next) => firstText(next) === q.id)!;
  assert.deepEqual(skip.blocks.map(words), ["Line one\nLine two", "[a = g]", "Line three"]);
});

test("an equation in a line moves up above its line or down below it by keyboard", () => {
  const q = text("", [{ kind: "text", text: "First line\nUse " }, { kind: "math", latex: "p = mv" }, { kind: "text", text: " now\nLast line" }]);
  const up = stepTarget([q], { block: q.id, math: 1 }, -1, undefined, fixed("eq"))!;
  assert.deepEqual(up.blocks.map(words), ["First line", "[p = mv]", "Use  now\nLast line"]);
  assert.equal(up.moved, "eq");
  const down = stepTarget([q], { block: q.id, math: 1 }, 1, undefined, fixed("eq"))!;
  assert.deepEqual(down.blocks.map(words), ["First line\nUse  now", "[p = mv]", "Last line"]);
});

test("copy gives the LaTeX between dollar signs and paste makes the same equation again", () => {
  const e = math(`${KEEP_WITH_TEXT}\\frac{1}{2}mv^2`);
  assert.equal(copyText(e), "$\\frac{1}{2}mv^2$");
  const q = text("", [{ kind: "text", text: `So ${BOLD_OPEN}energy${BOLD_CLOSE} is ` }, { kind: "math", latex: "mgh" }]);
  assert.equal(copyText(q, 1), "$mgh$");
  assert.equal(copyText(q), "So energy is $mgh$");
  assert.equal(copyText(image("P")), "");
  const pasted = pastedBlock(copyText(e), fixed("p1"))!;
  assert.deepEqual(pasted, { id: "p1", kind: "math", latex: "\\frac{1}{2}mv^2" });
  assert.deepEqual(pastedBlock("So energy is $mgh$", fixed("p2")), { id: "p2", kind: "text", spans: [{ kind: "text", text: "So energy is " }, { kind: "math", latex: "mgh" }] });
  assert.equal(pastedBlock("   "), null);
  const placed = insertAfter([q], q.id, pasted)!;
  assert.deepEqual(placed.map(words), ["So \uE000energy\uE001 is $mgh$", "[\\frac{1}{2}mv^2]"]);
  assert.equal(insertAfter(Array.from({ length: 100 }, () => math("x")), null, pasted), null, "never past 100 blocks");
});

test("delete removes a block, or one equation from its text", () => {
  const q = text("", [{ kind: "text", text: "Start\n" }, { kind: "math", latex: "x" }, { kind: "text", text: "\nEnd" }]);
  const p = image("P");
  assert.deepEqual(removeFrom([q, p], { block: p.id })!.map(words), ["Start\n$x$\nEnd"]);
  assert.deepEqual(removeFrom([q, p], { block: q.id, math: 1 })!.map(words), ["Start\nEnd", "<P>"]);
  assert.equal(removeFrom([q, p], { block: q.id, math: 0 }), null);
});

test("no move passes 100 blocks", () => {
  const q = text("a\nb");
  const rest = Array.from({ length: 99 }, () => math("y"));
  assert.equal(placeBlock([q, ...rest], { block: rest[98].id }, { inside: q.id, afterLine: 0 }), null);
});
