// Typing $ in a Studio text field: the text ends, an equation opens after it, and the rest of the text moves after the equation.
// Pure helpers over the text and maths spans a text block saves, so the rules can be tested without a browser.

import { splitEmphasis, withoutEmphasis } from "./inline-emphasis";

export type DollarSpan = { kind: "text"; text: string } | { kind: "math"; latex: string };

const isEmptyMath = (span: DollarSpan | undefined) => span?.kind === "math" && span.latex.trim() === "";

/**
 * Splits the text span at `index` around the caret. The text before stays, an empty equation follows, and the text after moves
 * after it. An empty piece is left out. Returns the new spans and where the equation is. A second $ next to an equation that is
 * still empty opens that one again instead of a new one. Only a caret splits: a $ typed over a selection stays a $.
 */
export function splitForEquation(spans: readonly DollarSpan[], index: number, caret: number): { spans: DollarSpan[]; math: number } {
  const span = spans[index];
  if (span?.kind !== "text") return { spans: [...spans], math: -1 };
  // The caret is a place in the words the text box shows. Bold and italic stay with their words on both sides.
  const [before, after] = splitEmphasis(span.text, caret);
  if (!before && isEmptyMath(spans[index - 1])) {
    const next = [...spans];
    if (after) next[index] = { kind: "text", text: after };
    else next.splice(index, 1);
    return { spans: next, math: index - 1 };
  }
  if (!after && isEmptyMath(spans[index + 1])) {
    const next = [...spans];
    if (before) next[index] = { kind: "text", text: before };
    else next.splice(index, 1);
    return { spans: next, math: before ? index + 1 : index };
  }
  const middle: DollarSpan[] = [];
  if (before) middle.push({ kind: "text", text: before });
  const math = index + middle.length;
  middle.push({ kind: "math", latex: "" });
  if (after) middle.push({ kind: "text", text: after });
  return { spans: [...spans.slice(0, index), ...middle, ...spans.slice(index + 1)], math };
}

/**
 * Backspace in an equation that $ just made and that is still empty: the equation goes and a real $ is put back where it was,
 * joined to the text on both sides. Returns the text span and the caret just after the $.
 */
export function undoDollar(spans: readonly DollarSpan[], math: number): { spans: DollarSpan[]; index: number; caret: number } {
  if (!isEmptyMath(spans[math])) return { spans: [...spans], index: -1, caret: 0 };
  const prev = spans[math - 1];
  const next = spans[math + 1];
  const before = prev?.kind === "text" ? prev.text : "";
  const after = next?.kind === "text" ? next.text : "";
  const from = prev?.kind === "text" ? math - 1 : math;
  const to = next?.kind === "text" ? math + 2 : math + 1;
  const joined: DollarSpan = { kind: "text", text: `${before}$${after}` };
  return { spans: [...spans.slice(0, from), joined, ...spans.slice(to)], index: from, caret: withoutEmphasis(before).length + 1 };
}

/** Leaving an equation forward (Escape, or the right arrow at its end): the text span after it, made if there is none. */
export function textAfter(spans: readonly DollarSpan[], math: number): { spans: DollarSpan[]; index: number } {
  if (spans[math + 1]?.kind === "text") return { spans: [...spans], index: math + 1 };
  return { spans: [...spans.slice(0, math + 1), { kind: "text", text: "" }, ...spans.slice(math + 1)], index: math + 1 };
}

/**
 * Where a single $ went in, comparing a text box before and after an edit, or -1. A phone keyboard often sends no key for $,
 * so the change itself is read. Pasted text with more in it than one $ is not a $ press, and neither is a $ that replaced a
 * selection: the text then grows by less than one character.
 */
export function dollarInsertedAt(before: string, after: string): number {
  if (after.length !== before.length + 1) return -1;
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  if (after[i] !== "$") return -1;
  return after.slice(i + 1) === before.slice(i) ? i : -1;
}
