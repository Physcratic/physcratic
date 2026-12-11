import test from "node:test";
import assert from "node:assert/strict";
import {
  canKeepWithText,
  equationAloneAt,
  keepsWithText,
  loneEquation,
  splitLines,
  textBlockPieces,
  withKeepMark,
  withoutKeepMark,
  type InlineSpan,
} from "./lone-equation";

const t = (text: string): InlineSpan => ({ kind: "text", text });
const m = (latex: string): InlineSpan => ({ kind: "math", latex });

test("one equation alone in a block is centred", () => {
  assert.deepEqual(textBlockPieces([m("Mg\\frac L6 = mgx")]), [{ kind: "equation", latex: "Mg\\frac L6 = mgx" }]);
});

test("one equation alone with spaces around it is still alone", () => {
  assert.deepEqual(textBlockPieces([t("  "), m("x=1"), t(" \t")]), [{ kind: "equation", latex: "x=1" }]);
});

test("an equation alone on its line between sentences is centred and the sentences stay paragraphs", () => {
  const spans = [t("Taking moments about the pivot,\n"), m("\\frac L2-\\frac L3=\\frac L6"), t("\nso the lever arm is short.")];
  assert.deepEqual(textBlockPieces(spans), [
    { kind: "text", spans: [t("Taking moments about the pivot,")] },
    { kind: "equation", latex: "\\frac L2-\\frac L3=\\frac L6" },
    { kind: "text", spans: [t("so the lever arm is short.")] },
  ]);
});

test("blank lines next to a centred equation are left out", () => {
  const spans = [t("Before\n\n"), m("a=b"), t("\n\nAfter")];
  assert.deepEqual(textBlockPieces(spans), [
    { kind: "text", spans: [t("Before")] },
    { kind: "equation", latex: "a=b" },
    { kind: "text", spans: [t("After")] },
  ]);
});

test("an equation in a sentence stays inline and the block is unchanged", () => {
  const spans = [t("A particle moves with "), m("E=\\frac12 mv^2"), t(". Study the motion below.")];
  assert.deepEqual(textBlockPieces(spans), [{ kind: "text", spans }]);
  assert.equal(equationAloneAt(spans, 1), false);
});

test("two equations on one line stay inline", () => {
  const spans = [m("a=1"), t(" "), m("b=2")];
  assert.deepEqual(textBlockPieces(spans), [{ kind: "text", spans }]);
  assert.equal(equationAloneAt(spans, 0), false);
  assert.equal(equationAloneAt(spans, 2), false);
});

test("two equations on two lines are both centred", () => {
  assert.deepEqual(textBlockPieces([m("a=1"), t("\n"), m("b=2")]), [
    { kind: "equation", latex: "a=1" },
    { kind: "equation", latex: "b=2" },
  ]);
});

test("an equation with a written label beside it, such as (1), stays inline", () => {
  const spans = [m("F=ma"), t("   (1)")];
  assert.deepEqual(textBlockPieces(spans), [{ kind: "text", spans }]);
});

test("a lone equation with a LaTeX tag is shown in display style, where the tag works", () => {
  assert.deepEqual(textBlockPieces([m("F=ma \\tag{1}")]), [{ kind: "equation", latex: "F=ma \\tag{1}" }]);
});

test("empty text gives one empty paragraph, as before", () => {
  assert.deepEqual(textBlockPieces([]), [{ kind: "text", spans: [] }]);
  assert.deepEqual(textBlockPieces([t("")]), [{ kind: "text", spans: [t("")] }]);
  assert.deepEqual(splitLines([]), [[]]);
});

test("an empty equation alone is not centred, but the editor still offers the choice there", () => {
  assert.deepEqual(textBlockPieces([m(" ")]), [{ kind: "text", spans: [m(" ")] }]);
  assert.equal(equationAloneAt([m("")], 0), true);
});

test("a very long equation alone is centred, and its latex is untouched", () => {
  const long = Array(40).fill("x^2+v^2").join("+");
  assert.deepEqual(textBlockPieces([t("The sum is\n"), m(long)]), [
    { kind: "text", spans: [t("The sum is")] },
    { kind: "equation", latex: long },
  ]);
});

test("a lone equation the author keeps with the text stays inline", () => {
  const spans = [t("So\n"), m("\\textstyle x=1"), t("\nand more")];
  assert.deepEqual(textBlockPieces(spans), [{ kind: "text", spans }]);
  assert.equal(loneEquation([m("\\textstyle x=1")]), null);
  assert.equal(equationAloneAt(spans, 1), true);
});

test("the keep mark goes on and off without touching the equation", () => {
  assert.equal(withKeepMark("x=1", true), "\\textstyle x=1");
  assert.equal(withKeepMark("\\textstyle x=1", true), "\\textstyle x=1");
  assert.equal(withKeepMark("\\textstyle x=1", false), "x=1");
  assert.equal(withKeepMark("", true), "");
  assert.equal(withoutKeepMark("  \\textstyle   x"), "x");
  assert.equal(keepsWithText("\\textstyle{x}"), true);
  // A different command that only starts the same way is not the mark.
  assert.equal(keepsWithText("\\textstylish x"), false);
  assert.equal(withoutKeepMark("\\textstylish x"), "\\textstylish x");
  assert.equal(canKeepWithText("x"), true);
  assert.equal(canKeepWithText("x".repeat(1_995)), false);
});

test("the editor finds the line of an equation across text spans with line breaks", () => {
  const spans = [t("first line\nsecond "), m("a"), t("\n"), m("b"), t("\n third")];
  assert.equal(equationAloneAt(spans, 1), false);
  assert.equal(equationAloneAt(spans, 3), true);
  assert.equal(equationAloneAt(spans, 0), false);
});
