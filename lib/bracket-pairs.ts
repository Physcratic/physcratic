/**
 * Bracket pairs for the Studio equation editor's plain box (the one that takes keys while the maths field loads, or if it cannot
 * load). The maths field follows the same rules with its own fences. Typing an opening bracket puts its closing one in too, with
 * the caret between them. Typing a closing bracket in front of the same closing bracket steps over it. Backspace between an empty
 * pair, or right after one, takes both out. \left( and \left[ get \right) and \right], and \left\{ gets \right\}.
 */
export type TextEdit = { value: string; caret: number };

export const BRACKET_PAIRS: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const CLOSERS = new Set(Object.values(BRACKET_PAIRS));

/** The closing text an opening bracket typed at the end of `before` needs, or null when it is not an opening bracket. */
function closingFor(before: string, key: string): string | null {
  if (key === "{" && before.endsWith("\\left\\")) return "\\right\\}";
  // \{ is a brace sign. It needs its own closing \}, not a bare }.
  if (key === "{" && before.endsWith("\\")) return "\\}";
  if ((key === "(" || key === "[") && before.endsWith("\\left")) return `\\right${BRACKET_PAIRS[key]}`;
  return BRACKET_PAIRS[key] ?? null;
}

/** The edit a bracket key makes, or null to let the key type as usual. */
export function typeBracket(value: string, start: number, end: number, key: string): TextEdit | null {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const closing = closingFor(before, key);
  if (closing !== null) {
    // Over a selection the brackets go round it, and the caret stays inside, after it.
    const inside = value.slice(start, end);
    return { value: `${before}${key}${inside}${closing}${after}`, caret: start + key.length + inside.length };
  }
  if (!CLOSERS.has(key) || start !== end) return null;
  for (const ahead of [key, `\\right${key}`, `\\right\\${key}`, `\\${key}`]) {
    if (after.startsWith(ahead)) return { value, caret: start + ahead.length };
  }
  return null;
}

/** The edit Backspace makes between an empty pair or right after one, or null to let it delete as usual. */
export function backspaceBracket(value: string, start: number, end: number): TextEdit | null {
  if (start !== end || start === 0) return null;
  const before = value.slice(0, start);
  const after = value.slice(start);
  for (const open of Object.keys(BRACKET_PAIRS)) {
    for (const [left, right] of [
      [`\\left\\${open}`, `\\right\\${BRACKET_PAIRS[open]}`],
      [`\\left${open}`, `\\right${BRACKET_PAIRS[open]}`],
      [`\\${open}`, `\\${BRACKET_PAIRS[open]}`],
      [open, BRACKET_PAIRS[open]],
    ]) {
      if (before.endsWith(left) && after.startsWith(right)) return { value: before.slice(0, -left.length) + after.slice(right.length), caret: start - left.length };
      if (before.endsWith(left + right)) return { value: before.slice(0, -(left + right).length) + after, caret: start - (left + right).length };
    }
  }
  return null;
}

/** What the maths field reports about the atom just before an offset: how deep it sits and its LaTeX. */
export type CaretField = { position: number; getElementInfo: (offset: number) => { depth?: number; latex?: string } | undefined };

/**
 * Whether the caret has just stepped out of a bracket pair in the maths field: it sits right after a \left...\right group one
 * level above `depth`, the level it was on. MathLive's Space leaves the group the caret is in, which is how it leaves a power or
 * an index. Inside brackets it should not, or the rest of the typing ends up outside them.
 */
export function leftBracket(field: CaretField, depth: number): boolean {
  const info = field.getElementInfo(field.position);
  return !!info && (info.depth ?? 0) < depth && /^\\left/.test(info.latex ?? "");
}
