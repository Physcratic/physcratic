/**
 * Bold and italic in community text.
 *
 * A text span stays one plain string, so the stored document, its schema and every older problem are unchanged. Bold and
 * italic are four private use characters inside that string. A text an author wrote before this never has them, so it reads
 * exactly as it did. Readers turn the marked runs into <strong> and <em> elements with the text as a React text child, never
 * HTML, so nothing else can be formatted and no markup gets in. A typed * or _ stays a plain character.
 *
 * Each line carries its own marks: the editor closes every mark before a "\n" and opens it again after, so a line on its own,
 * as the lone equation rules split them, still reads right. A reader is forgiving all the same: an open mark with no close
 * runs to the end of the text, and a close with nothing open is ignored. The marks themselves are never shown.
 */

export const BOLD_OPEN = "\uE000";
export const BOLD_CLOSE = "\uE001";
export const ITALIC_OPEN = "\uE002";
export const ITALIC_CLOSE = "\uE003";

const marks = /[\uE000-\uE003]/gu;

/** A run of text with the same formatting. */
export type EmphasisRun = { text: string; bold: boolean; italic: boolean };

/** The text has at least one bold or italic mark. */
export function hasEmphasis(text: string): boolean {
  return /[\uE000-\uE003]/u.test(text);
}

/** The text without its marks, for search, page descriptions and anything else that wants plain words. */
export function withoutEmphasis(text: string): string {
  return text.replace(marks, "");
}

/** Splits a stored text into runs. Text with no marks is one plain run, the same string. Empty runs are left out. */
export function emphasisRuns(text: string): EmphasisRun[] {
  if (!hasEmphasis(text)) return text ? [{ text, bold: false, italic: false }] : [];
  const runs: EmphasisRun[] = [];
  let bold = false;
  let italic = false;
  let current = "";
  const flush = () => {
    if (!current) return;
    const last = runs.at(-1);
    if (last && last.bold === bold && last.italic === italic) last.text += current;
    else runs.push({ text: current, bold, italic });
    current = "";
  };
  for (const char of text) {
    if (char === BOLD_OPEN || char === BOLD_CLOSE || char === ITALIC_OPEN || char === ITALIC_CLOSE) {
      flush();
      if (char === BOLD_OPEN) bold = true;
      else if (char === BOLD_CLOSE) bold = false;
      else if (char === ITALIC_OPEN) italic = true;
      else italic = false;
    } else current += char;
  }
  flush();
  return runs;
}

/**
 * Writes runs back into one stored string. Plain runs are the text as it is. A marked run is wrapped line by line, with bold
 * outside italic, so every line opens and closes its own marks and nothing is marked across a "\n". Neighbouring runs with the
 * same marks are joined first, so the same words and formatting always give the same string.
 */
export function encodeEmphasis(runs: readonly EmphasisRun[]): string {
  const joined: EmphasisRun[] = [];
  for (const run of runs) {
    const text = withoutEmphasis(run.text);
    if (!text) continue;
    const last = joined.at(-1);
    if (last && last.bold === run.bold && last.italic === run.italic) last.text += text;
    else joined.push({ text, bold: run.bold, italic: run.italic });
  }
  let out = "";
  for (const run of joined) {
    if (!run.bold && !run.italic) {
      out += run.text;
      continue;
    }
    out += run.text
      .split("\n")
      .map((line) => {
        if (!line) return "";
        const inner = run.italic ? ITALIC_OPEN + line + ITALIC_CLOSE : line;
        return run.bold ? BOLD_OPEN + inner + BOLD_CLOSE : inner;
      })
      .join("\n");
  }
  return out;
}

/** The runs between two places in the plain text, `from` included and `to` not. */
function sliceRuns(runs: readonly EmphasisRun[], from: number, to: number): EmphasisRun[] {
  const out: EmphasisRun[] = [];
  let at = 0;
  for (const run of runs) {
    const start = Math.max(from, at);
    const end = Math.min(to, at + run.text.length);
    if (start < end) out.push({ ...run, text: run.text.slice(start - at, end - at) });
    at += run.text.length;
  }
  return out;
}

/**
 * Splits a stored text at a place in its plain words, as a caret in a plain text box gives it. Each half keeps its own bold and
 * italic. Text with no marks splits exactly as `text.slice` would.
 */
export function splitEmphasis(text: string, at: number): [before: string, after: string] {
  if (!hasEmphasis(text)) return [text.slice(0, at), text.slice(at)];
  const runs = emphasisRuns(text);
  return [encodeEmphasis(sliceRuns(runs, 0, at)), encodeEmphasis(sliceRuns(runs, at, Infinity))];
}

/**
 * A plain text box shows the words without their marks. This takes what the box holds after an edit and puts the marks back:
 * the words before and after the change keep their formatting, and typed words take the formatting of the word they follow.
 * Text with no marks comes back exactly as typed.
 */
export function editEmphasis(stored: string, next: string): string {
  if (!hasEmphasis(stored)) return next;
  const runs = emphasisRuns(stored);
  const before = runs.map((r) => r.text).join("");
  let prefix = 0;
  while (prefix < before.length && prefix < next.length && before[prefix] === next[prefix]) prefix++;
  let suffix = 0;
  while (suffix < before.length - prefix && suffix < next.length - prefix && before[before.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  const typed = next.slice(prefix, next.length - suffix);
  const like = sliceRuns(runs, prefix > 0 ? prefix - 1 : prefix, prefix > 0 ? prefix : prefix + 1)[0] ?? { bold: false, italic: false };
  return encodeEmphasis([
    ...sliceRuns(runs, 0, prefix),
    { text: typed, bold: like.bold, italic: like.italic },
    ...sliceRuns(runs, before.length - suffix, Infinity),
  ]);
}
