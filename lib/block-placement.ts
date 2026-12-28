/**
 * Moving blocks in Problem Studio by drag and drop, by keyboard and by copy and paste.
 *
 * A statement is a list of blocks: text, pictures and equations. A block can go between any two blocks, or between two lines of a
 * text block, which splits that text in two. An equation inside a line of text can come out and become its own block in the same
 * places. Pure helpers over the blocks the draft already saves, so nothing new is stored and an untouched problem stays the same.
 */

import type { EditorBlock } from "./problem-authoring-editor";
import { joinLines, splitLines, withoutKeepMark, type InlineSpan } from "./lone-equation";
import { withoutEmphasis } from "./inline-emphasis";

type TextBlock = Extract<EditorBlock, { kind: "text" }>;

/** What moves: a whole block, or the equation at span `math` inside a text block. */
export type PlaceSource = { block: string; math?: number };
/** Where it goes: before a block (null is the end), or inside a text block after its line `afterLine`. */
export type PlaceTarget = { before: string | null } | { inside: string; afterLine: number };

/** The most blocks one statement can hold, as the schema allows. */
export const MAX_BLOCKS = 100;

const lineHasContent = (line: readonly InlineSpan[]) => line.some((s) => (s.kind === "text" ? withoutEmphasis(s.text) : s.latex).trim());

/** The lines of a text block, split at each line break. A line with nothing on it is an empty list. */
export const textLines = (block: TextBlock): InlineSpan[][] => splitLines(block.spans);

/** The lines with words or an equation on them, by their place in textLines. */
export const filledLines = (block: TextBlock): number[] => textLines(block).flatMap((line, i) => (lineHasContent(line) ? [i] : []));

/** The places inside a text block where something can go: after each line with content that has more content below it. */
export function lineGaps(block: EditorBlock): number[] {
  if (block.kind !== "text") return [];
  return filledLines(block).slice(0, -1);
}

/** The line of the span at `index`. */
export function lineOfSpan(spans: readonly InlineSpan[], index: number): number {
  let line = 0;
  for (let i = 0; i < index && i < spans.length; i++) {
    const span = spans[i];
    if (span.kind === "text") line += span.text.split("\n").length - 1;
  }
  return line;
}

const trimBlankLines = (lines: InlineSpan[][]) => {
  const out = [...lines];
  while (out.length && !lineHasContent(out[0])) out.shift();
  while (out.length && !lineHasContent(out[out.length - 1])) out.pop();
  return out;
};
const spansOf = (lines: InlineSpan[][]): InlineSpan[] => {
  const spans = joinLines(lines);
  return spans.length ? spans : [{ kind: "text", text: "" }];
};
const hasContent = (block: EditorBlock) =>
  block.kind === "image" || (block.kind === "math" ? Boolean(block.latex.trim()) : block.spans.some((s) => (s.kind === "text" ? withoutEmphasis(s.text) : s.latex).trim()));

/**
 * Moves a block, or an equation out of a text, to `target`. Returns the new blocks and the id of the block that moved (an equation
 * that comes out of a text gets a new id from `makeId`), or null when nothing would change, something named is not there, or the
 * statement would pass 100 blocks. A text that loses its only equation is removed, except the first text, which the question box
 * edits. A text split by a drop keeps its id on the top half.
 */
export function placeBlock(
  blocks: readonly EditorBlock[],
  source: PlaceSource,
  target: PlaceTarget,
  makeId: () => string = () => crypto.randomUUID(),
): { blocks: EditorBlock[]; moved: string } | null {
  const from = blocks.findIndex((b) => b.id === source.block);
  if (from < 0) return null;
  let list = [...blocks];
  let moving: EditorBlock;
  let goal: PlaceTarget = "inside" in target ? { ...target } : { ...target };

  if (source.math !== undefined) {
    const text = blocks[from];
    if (text.kind !== "text") return null;
    const span = text.spans[source.math];
    if (!span || span.kind !== "math") return null;
    moving = { id: makeId(), kind: "math", latex: withoutKeepMark(span.latex) };
    const line = lineOfSpan(text.spans, source.math);
    const rest = text.spans.filter((_, i) => i !== source.math);
    const lines = splitLines(rest);
    // The line the equation was on goes too when nothing else is left on it.
    const gone = !lineHasContent(lines[line] ?? []) && lines.length > 1;
    if (gone) lines.splice(line, 1);
    if ("inside" in goal && goal.inside === text.id && gone && goal.afterLine >= line) {
      goal = goal.afterLine - 1 < 0 ? { before: text.id } : { inside: text.id, afterLine: goal.afterLine - 1 };
    }
    const left: TextBlock = { ...text, spans: spansOf(lines) };
    const firstText = blocks.findIndex((b) => b.kind === "text") === from;
    if (hasContent(left) || firstText) list[from] = left;
    else {
      list.splice(from, 1);
      // A target on the text that is now gone means the place where it was.
      if ("before" in goal && goal.before === text.id) goal = { before: blocks[from + 1]?.id ?? null };
      if ("inside" in goal && goal.inside === text.id) goal = { before: blocks[from + 1]?.id ?? null };
    }
  } else {
    moving = blocks[from];
    if ("inside" in goal && goal.inside === moving.id) return null;
    if ("before" in goal && goal.before === moving.id) return null;
    list.splice(from, 1);
  }

  if ("before" in goal) {
    const at = goal.before === null ? list.length : list.findIndex((b) => b.id === goal.before);
    if (at < 0) return null;
    list.splice(at, 0, moving);
  } else {
    const inside = goal.inside;
    const at = list.findIndex((b) => b.id === inside);
    const host = list[at];
    if (!host || host.kind !== "text") return null;
    const lines = textLines(host);
    const top = trimBlankLines(lines.slice(0, goal.afterLine + 1));
    const bottom = trimBlankLines(lines.slice(goal.afterLine + 1));
    if (!top.length) list.splice(at, 0, moving);
    else if (!bottom.length) list.splice(at + 1, 0, moving);
    else list.splice(at, 1, { ...host, spans: spansOf(top) }, moving, { id: makeId(), kind: "text", spans: spansOf(bottom) });
  }

  if (list.length > MAX_BLOCKS) return null;
  if (JSON.stringify(list) === JSON.stringify(blocks)) return null;
  return { blocks: list, moved: moving.id };
}

/** Every place in reading order: before each block, then between the lines of a text, and the end. */
export function targetsInOrder(blocks: readonly EditorBlock[]): PlaceTarget[] {
  const out: PlaceTarget[] = [];
  for (const block of blocks) {
    out.push({ before: block.id });
    for (const afterLine of lineGaps(block)) out.push({ inside: block.id, afterLine });
  }
  out.push({ before: null });
  return out;
}

const sameTarget = (a: PlaceTarget, b: PlaceTarget) =>
  "before" in a ? "before" in b && a.before === b.before : "inside" in b && a.inside === b.inside && a.afterLine === b.afterLine;

/**
 * The next place up (-1) or down (1) for the keyboard, so Move up and Move down step through the same places a drop can use,
 * between the lines of a text included. `allowed` refuses a result, as Simple refuses one that would change which text or picture
 * its own fields edit. Returns null at the top or bottom.
 */
export function stepTarget(
  blocks: readonly EditorBlock[],
  source: PlaceSource,
  direction: -1 | 1,
  allowed: (next: EditorBlock[]) => boolean = () => true,
  makeId?: () => string,
): { target: PlaceTarget; blocks: EditorBlock[]; moved: string } | null {
  const targets = targetsInOrder(blocks);
  const from = blocks.findIndex((b) => b.id === source.block);
  if (from < 0) return null;
  const host = blocks[from];
  let upper: number;
  let lower: number;
  if (source.math !== undefined && host.kind === "text") {
    // An equation inside a text sits on a line. The places just above and just below that line take it out.
    const line = lineOfSpan(host.spans, source.math);
    const gaps = lineGaps(host);
    const above = gaps.filter((g) => g < line).at(-1);
    const below = gaps.find((g) => g >= line);
    upper = targets.findIndex((t) => sameTarget(t, above === undefined ? { before: host.id } : { inside: host.id, afterLine: above }));
    lower = targets.findIndex((t) => sameTarget(t, below === undefined ? { before: blocks[from + 1]?.id ?? null } : { inside: host.id, afterLine: below }));
  } else {
    upper = targets.findIndex((t) => sameTarget(t, { before: host.id })) - 1;
    lower = targets.findIndex((t) => sameTarget(t, { before: blocks[from + 1]?.id ?? null })) + 1;
  }
  for (let i = direction < 0 ? upper : lower; i >= 0 && i < targets.length; i += direction) {
    const placed = placeBlock(blocks, source, targets[i], makeId);
    if (placed && allowed(placed.blocks)) return { target: targets[i], ...placed };
  }
  return null;
}

/** What Copy puts on the clipboard: an equation between dollar signs, or a text with each equation between dollar signs. */
export function copyText(block: EditorBlock, math?: number): string {
  if (block.kind === "math") return `$${withoutKeepMark(block.latex).trim()}$`;
  if (block.kind !== "text") return "";
  if (math !== undefined) {
    const span = block.spans[math];
    return span?.kind === "math" ? `$${withoutKeepMark(span.latex).trim()}$` : "";
  }
  return block.spans.map((s) => (s.kind === "text" ? withoutEmphasis(s.text) : `$${withoutKeepMark(s.latex).trim()}$`)).join("");
}

/**
 * The block a paste makes from plain text: one equation alone becomes an equation block, anything else a text block with its
 * equations read from dollar signs. Null for empty text.
 */
export function pastedBlock(text: string, makeId: () => string = () => crypto.randomUUID()): EditorBlock | null {
  const clean = text.replace(/\r\n?/g, "\n").replace(/[\uE000-\uE003]/gu, "");
  if (!clean.trim()) return null;
  const lone = /^\s*\$([^$]+)\$\s*$/.exec(clean);
  if (lone) return { id: makeId(), kind: "math", latex: lone[1].trim().slice(0, 2_000) };
  const spans: InlineSpan[] = [];
  let last = 0;
  for (const match of clean.matchAll(/\$([^$]+)\$/g)) {
    if (match.index > last) spans.push({ kind: "text", text: clean.slice(last, match.index) });
    spans.push({ kind: "math", latex: match[1] });
    last = match.index + match[0].length;
  }
  if (last < clean.length) spans.push({ kind: "text", text: clean.slice(last) });
  return { id: makeId(), kind: "text", spans };
}

/** Puts `block` right after the block `after` (or at the end), or returns null past 100 blocks. */
export function insertAfter(blocks: readonly EditorBlock[], after: string | null, block: EditorBlock): EditorBlock[] | null {
  if (blocks.length >= MAX_BLOCKS) return null;
  const at = after === null ? blocks.length : blocks.findIndex((b) => b.id === after) + 1;
  if (at <= 0 && after !== null) return null;
  return [...blocks.slice(0, at), block, ...blocks.slice(at)];
}

/** Removes a block, or one equation from a text. A text left with nothing goes too, except the first text. */
export function removeFrom(blocks: readonly EditorBlock[], source: PlaceSource): EditorBlock[] | null {
  const at = blocks.findIndex((b) => b.id === source.block);
  if (at < 0) return null;
  if (source.math === undefined) return blocks.filter((_, i) => i !== at);
  const text = blocks[at];
  if (text.kind !== "text" || text.spans[source.math]?.kind !== "math") return null;
  const line = lineOfSpan(text.spans, source.math);
  const lines = splitLines(text.spans.filter((_, i) => i !== source.math));
  if (!lineHasContent(lines[line] ?? []) && lines.length > 1) lines.splice(line, 1);
  const left: TextBlock = { ...text, spans: spansOf(lines) };
  const firstText = blocks.findIndex((b) => b.kind === "text") === at;
  if (!hasContent(left) && !firstText) return blocks.filter((_, i) => i !== at);
  return blocks.map((b, i) => (i === at ? left : b));
}
