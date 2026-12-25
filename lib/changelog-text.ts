/** The small markup of a release note: **bold**, *italic* [words](/path) and {tree}. Anything else is plain text. */
export type NotePart =
  | { kind: "text" | "strong" | "em"; text: string }
  | { kind: "tree"; text: "" }
  | { kind: "link"; text: string; href: string };

const markup = /\{tree\} ?|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g;

export function parseNote(source: string): NotePart[] {
  const parts: NotePart[] = [];
  let from = 0;
  for (const match of source.matchAll(markup)) {
    if (match.index > from) parts.push({ kind: "text", text: source.slice(from, match.index) });
    const [whole, strong, em, label, href] = match;
    if (strong !== undefined) parts.push({ kind: "strong", text: strong });
    else if (em !== undefined) parts.push({ kind: "em", text: em });
    else if (label === undefined) parts.push({ kind: "tree", text: "" });
    else parts.push({ kind: "link", text: label, href });
    from = match.index + whole.length;
  }
  if (from < source.length) parts.push({ kind: "text", text: source.slice(from) });
  return parts;
}

/** The words as a reader sees them, without the markup. */
export const plainNote = (source: string) => parseNote(source).map((part) => part.text).join("");

/** DD/MM/YYYY as YYYY-MM-DD, for the datetime attribute. */
export const isoDate = (date: string) => date.split("/").reverse().join("-");
