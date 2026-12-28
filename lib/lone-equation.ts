/**
 * Equations on their own line in community text.
 *
 * A community text block is a list of text and maths spans, and a line break is a "\n" inside a text span. A line whose only
 * content is one equation (spaces aside) is a lone equation. Readers show it centred and large, like a display equation on an
 * Arena problem. An equation inside a sentence is never changed.
 *
 * An author can keep a lone equation with the text. That choice is stored in the equation itself as a leading `\textstyle`, the
 * LaTeX command for inline sized maths, so nothing new is stored and older readers show it exactly as before.
 */

import { withoutEmphasis } from "./inline-emphasis";

export type InlineSpan = { kind: "text"; text: string } | { kind: "math"; latex: string };

/** A run of text lines shown as one paragraph, or one centred equation. */
export type TextPiece = { kind: "text"; spans: InlineSpan[] } | { kind: "equation"; latex: string };

/** What the author's "Keep with the text" choice adds to the front of an equation. */
export const KEEP_WITH_TEXT = "\\textstyle ";
const keepMark = /^\s*\\textstyle(?![a-zA-Z])\s*/;

/** The longest equation the schema stores. */
export const EQUATION_LIMIT = 2_000;

/** The author chose to keep this equation with the text. */
export function keepsWithText(latex: string): boolean {
  return keepMark.test(latex);
}

/** The equation without the author's "Keep with the text" mark. This is what the author edits. */
export function withoutKeepMark(latex: string): string {
  return latex.replace(keepMark, "");
}

/** The equation with the mark added or taken away. An empty equation never gets the mark. */
export function withKeepMark(latex: string, keep: boolean): string {
  const bare = withoutKeepMark(latex);
  return keep && bare.trim() ? KEEP_WITH_TEXT + bare : bare;
}

/** The mark fits within the stored limit for this equation. */
export function canKeepWithText(latex: string): boolean {
  return (KEEP_WITH_TEXT + withoutKeepMark(latex)).length <= EQUATION_LIMIT;
}

/** The spans of each line, split at every "\n". A line with nothing on it is an empty list. */
export function splitLines(spans: readonly InlineSpan[]): InlineSpan[][] {
  const lines: InlineSpan[][] = [[]];
  for (const span of spans) {
    if (span.kind === "math") {
      lines[lines.length - 1].push({ kind: "math", latex: span.latex });
      continue;
    }
    span.text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ kind: "text", text: part });
    });
  }
  return lines;
}

// Bold or italic marks around spaces are still only spaces.
const blank = (span: InlineSpan) => span.kind === "text" && !withoutEmphasis(span.text).trim();

/** The line holds exactly one equation and nothing else but spaces. The equation may be empty, as while it is being typed. */
export function isAloneOnLine(line: readonly InlineSpan[]): boolean {
  const maths = line.filter((s) => s.kind === "math");
  return maths.length === 1 && line.every((s) => s.kind === "math" || blank(s));
}

/** The equation of a line that readers show centred, or null. An empty equation and one kept with the text are not centred. */
export function loneEquation(line: readonly InlineSpan[]): string | null {
  if (!isAloneOnLine(line)) return null;
  const math = line.find((s) => s.kind === "math") as Extract<InlineSpan, { kind: "math" }>;
  if (!math.latex.trim() || keepsWithText(math.latex)) return null;
  return math.latex;
}

/** Whether the equation at `index` in `spans` sits alone on its line. For the editor, which offers the choice only there. */
export function equationAloneAt(spans: readonly InlineSpan[], index: number): boolean {
  if (spans[index]?.kind !== "math") return false;
  let line = 0;
  let found = -1;
  spans.forEach((span, i) => {
    if (i === index) found = line;
    if (span.kind === "text") line += span.text.split("\n").length - 1;
  });
  return isAloneOnLine(splitLines(spans)[found] ?? []);
}

/** The spans of the lines joined back with "\n". The opposite of splitLines. */
export function joinLines(lines: readonly InlineSpan[][]): InlineSpan[] {
  const out: InlineSpan[] = [];
  const pushText = (text: string) => {
    const last = out[out.length - 1];
    if (last?.kind === "text") last.text += text;
    else out.push({ kind: "text", text });
  };
  lines.forEach((line, i) => {
    if (i > 0) pushText("\n");
    for (const span of line) {
      if (span.kind === "text") pushText(span.text);
      else out.push({ kind: "math", latex: span.latex });
    }
  });
  return out;
}

/**
 * The pieces a reader shows for a text block: paragraphs of text and the centred equations between them. A block with no lone
 * equation comes back as one piece with its spans unchanged, so it shows exactly as before. Blank lines next to a centred equation
 * are left out, because the equation has its own gap above and below.
 */
export function textBlockPieces(spans: readonly InlineSpan[]): TextPiece[] {
  const lines = splitLines(spans);
  if (!lines.some((line) => loneEquation(line) !== null)) return [{ kind: "text", spans: spans.map((s) => ({ ...s })) }];
  const pieces: TextPiece[] = [];
  let run: InlineSpan[][] = [];
  const flush = () => {
    while (run.length && run[0].every(blank)) run.shift();
    while (run.length && run[run.length - 1].every(blank)) run.pop();
    if (run.length) pieces.push({ kind: "text", spans: joinLines(run) });
    run = [];
  };
  for (const line of lines) {
    const latex = loneEquation(line);
    if (latex === null) {
      run.push(line);
      continue;
    }
    flush();
    pieces.push({ kind: "equation", latex });
  }
  flush();
  return pieces;
}
