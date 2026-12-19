// The first image block of a published revision's public content, in reading order. The library query in
// lib/authored-library-api.ts chooses with the same order in SQL, and a test runs both on the same documents.
// Order: the context blocks, then for each section its own blocks, then each of its parts' blocks. The first block
// whose kind is "image" is the one, whether or not it can be shown: a later image never stands in for it.
type Loose = { [key: string]: unknown };
const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function* statementBlocks(content: unknown) {
  if (!isObject(content)) return;
  yield* list(content.context);
  for (const section of list(content.sections)) {
    if (!isObject(section)) continue;
    yield* list(section.blocks);
    for (const part of list(section.parts)) if (isObject(part)) yield* list(part.blocks);
  }
}

export function firstImageBlock(content: unknown): { mediaId: unknown; alt: unknown } | null {
  for (const block of statementBlocks(content)) if (isObject(block) && block.kind === "image") return { mediaId: block.mediaId, alt: block.alt };
  return null;
}

export function hasStatementImage(content: unknown, mediaId: string): boolean {
  for (const block of statementBlocks(content)) {
    if (isObject(block) && block.kind === "image" &&
        typeof block.mediaId === "string" && block.mediaId.toLowerCase() === mediaId) return true;
  }
  return false;
}

/**
 * The picture a community card shows. A card only picture (`cardImage`) wins when the document has one. Otherwise it is
 * the first image block, as before, so a document without `cardImage` picks exactly what it always did. The library query
 * in lib/authored-library-api.ts makes the same choice in SQL.
 */
export function cardImageBlock(content: unknown): { mediaId: unknown; alt: unknown } | null {
  if (isObject(content) && isObject(content.cardImage)) return { mediaId: content.cardImage.mediaId, alt: content.cardImage.alt };
  return firstImageBlock(content);
}
