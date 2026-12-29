// Bold and italic in the Studio block order list from #610: the names and announcements give only the words, and splitting a
// text by dropping a picture between its lines keeps each line's bold and italic.
import assert from "node:assert/strict";
import test from "node:test";
import { blockName, movedMessage, placeInStatement } from "../components/authoring/simple-model";
import { BOLD_CLOSE as b1, BOLD_OPEN as b0, ITALIC_CLOSE as i1, ITALIC_OPEN as i0, emphasisRuns, encodeEmphasis } from "../lib/inline-emphasis";
import type { EditorBlock } from "../lib/problem-authoring-editor";

const marks = /[\uE000-\uE003]/u;
const text = (id: string, t: string): EditorBlock => ({ id, kind: "text", spans: [{ kind: "text", text: t }] });
const image: EditorBlock = { id: "00000000-0000-4000-8000-000000000009", kind: "image", mediaId: "00000000-0000-4000-8000-00000000000a", alt: "A pulley", caption: "" };

test("the block order list names a bold and italic text by its words only", () => {
  const block = text("00000000-0000-4000-8000-000000000001", `Find the ${b0}tension${b1} in the ${i0}rope${i1}`);
  assert.equal(blockName(block), "Text, Find the tension in the rope");
  const message = movedMessage([image, block], 0);
  assert.equal(message, "Image moved to position 1 of 2, before Text, Find the tension in the rope.");
  assert.ok(!marks.test(message));
});

test("a long bold text is cut by its words, not its marks", () => {
  const words = "word ".repeat(20).trim();
  const name = blockName(text("00000000-0000-4000-8000-000000000002", encodeEmphasis([{ text: words, bold: true, italic: false }])));
  assert.equal(name, blockName(text("00000000-0000-4000-8000-000000000003", words)));
});

test("an older text is named exactly as before", () => {
  assert.equal(blockName(text("00000000-0000-4000-8000-000000000004", "Use a*b*c and **this**.")), "Text, Use a*b*c and **this**.");
});

test("splitting a text by a drop between its lines keeps each line's bold and italic", () => {
  const stored = encodeEmphasis([
    { text: "First ", bold: false, italic: false },
    { text: "bold line\nstill bold", bold: true, italic: false },
    { text: " then ", bold: false, italic: false },
    { text: "slanted", bold: false, italic: true },
  ]);
  const placed = placeInStatement([text("00000000-0000-4000-8000-000000000005", stored), image], { block: image.id }, { inside: "00000000-0000-4000-8000-000000000005", afterLine: 0 });
  assert.ok(placed);
  const pieces = placed.blocks.filter((b) => b.kind === "text");
  const runs = pieces.map((b) => (b.kind === "text" ? b.spans.flatMap((s) => (s.kind === "text" ? emphasisRuns(s.text) : [])) : []));
  assert.deepEqual(runs, [
    [{ text: "First ", bold: false, italic: false }, { text: "bold line", bold: true, italic: false }],
    [{ text: "still bold", bold: true, italic: false }, { text: " then ", bold: false, italic: false }, { text: "slanted", bold: false, italic: true }],
  ]);
});
