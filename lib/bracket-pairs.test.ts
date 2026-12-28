import assert from "node:assert/strict";
import test from "node:test";
import { backspaceBracket, leftBracket, typeBracket, type TextEdit } from "./bracket-pairs";

/** Types `key` at the caret marked | in `text` (or over the selection marked [[ ]]) and shows the result the same way. */
function typed(text: string, key: string): string | null {
  const { value, start, end } = parse(text);
  return show(typeBracket(value, start, end, key));
}
function backspaced(text: string): string | null {
  const { value, start, end } = parse(text);
  return show(backspaceBracket(value, start, end));
}
function parse(text: string) {
  if (text.includes("[[")) {
    const start = text.indexOf("[[");
    const value = text.replace("[[", "").replace("]]", "");
    return { value, start, end: text.indexOf("]]") - 2 };
  }
  const start = text.indexOf("|");
  return { value: text.replace("|", ""), start, end: start };
}
const show = (edit: TextEdit | null) => (edit ? `${edit.value.slice(0, edit.caret)}|${edit.value.slice(edit.caret)}` : null);

test("an opening bracket puts its closing one in, with the caret between", () => {
  assert.equal(typed("|", "("), "(|)");
  assert.equal(typed("|", "["), "[|]");
  assert.equal(typed("|", "{"), "{|}");
  assert.equal(typed("x=|", "("), "x=(|)");
  assert.equal(typed("a|b", "("), "a(|)b");
});

test("\\left( style brackets get the matching \\right", () => {
  assert.equal(typed("\\left|", "("), "\\left(|\\right)");
  assert.equal(typed("\\left|", "["), "\\left[|\\right]");
  assert.equal(typed("\\left\\|", "{"), "\\left\\{|\\right\\}");
  assert.equal(typed("\\|", "{"), "\\{|\\}");
});

test("over a selection the brackets go round it", () => {
  assert.equal(typed("2[[x+1]]", "("), "2(x+1|)");
});

test("a closing bracket in front of the same one steps over it and adds nothing", () => {
  assert.equal(typed("(x|)", ")"), "(x)|");
  assert.equal(typed("[x|]", "]"), "[x]|");
  assert.equal(typed("{x|}", "}"), "{x}|");
  assert.equal(typed("\\left(x|\\right)", ")"), "\\left(x\\right)|");
  assert.equal(typed("\\{x|\\}", "}"), "\\{x\\}|");
  // Stepping over is only for the same bracket.
  assert.equal(typed("(x|]", ")"), null);
  // With nothing to step over, the key types as usual.
  assert.equal(typed("x|", ")"), null);
  assert.equal(typed("(x|)", "a"), null);
});

test("Backspace between an empty pair, or right after one, takes both out", () => {
  assert.equal(backspaced("(|)"), "|");
  assert.equal(backspaced("a[|]b"), "a|b");
  assert.equal(backspaced("{|}"), "|");
  assert.equal(backspaced("\\left(|\\right)"), "|");
  assert.equal(backspaced("x\\left\\{|\\right\\}"), "x|");
  assert.equal(backspaced("\\{|\\}"), "|");
  assert.equal(backspaced("x()|"), "x|");
  assert.equal(backspaced("[]|y"), "|y");
  assert.equal(backspaced("\\left(\\right)|"), "|");
});

test("Backspace anywhere else deletes as usual", () => {
  assert.equal(backspaced("(x|)"), null);
  assert.equal(backspaced("(x)|"), null);
  assert.equal(backspaced("(|]"), null);
  assert.equal(backspaced("|()"), null);
  assert.equal(backspaced("[[()]]"), null);
});

test("the caret has left a bracket only when it now sits after a bracket group one level up", () => {
  const at = (depth: number, latex: string) => ({ position: 5, getElementInfo: () => ({ depth, latex }) });
  assert.equal(leftBracket(at(0, "\\left(n-1\\right)"), 1), true, "Space took the caret out of (n-1)");
  assert.equal(leftBracket(at(1, "\\left(a\\right)"), 2), true, "out of an inner pair into an outer one");
  assert.equal(leftBracket(at(0, "x^2"), 1), false, "out of a power is what Space is for");
  assert.equal(leftBracket(at(1, "\\left(n\\right)"), 1), false, "the same level, after a pair it never was in");
  assert.equal(leftBracket({ position: 0, getElementInfo: () => undefined }, 1), false, "nothing before the caret");
});
