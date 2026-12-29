import path from "node:path";

/**
 * The file behind a catalogue import path. Each folder has its own literal path, so the build copies only these two
 * folders into server functions, not all of public/corpus (statement page images and figures are served by URL).
 */
export function corpusSourceFile(importPath: string): string {
  const match = /^\/corpus\/(problems|english-problems)\/([a-z0-9-]+\.json)$/.exec(importPath);
  if (!match) throw new Error(`Unexpected corpus import path: ${importPath}`);
  return match[1] === "problems"
    ? path.join(process.cwd(), "public/corpus/problems", match[2])
    : path.join(process.cwd(), "public/corpus/english-problems", match[2]);
}
