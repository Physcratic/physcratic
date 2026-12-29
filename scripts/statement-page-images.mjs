// Lists the rendered statement pages (page-N.webp) under public/corpus/documents, so server code can tell which exist
// without reading the folder at request time. A runtime folder read would make the build copy every page image into
// each server function. Run after adding or removing statement pages: node scripts/statement-page-images.mjs
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export function statementPageImages(root = process.cwd()) {
  const base = path.join(root, "public/corpus/documents");
  const out = {};
  for (const folder of readdirSync(base).sort()) {
    const pages = readdirSync(path.join(base, folder))
      .map((name) => /^page-(\d+)\.webp$/.exec(name)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
    if (pages.length) out[`/corpus/documents/${folder}`] = pages;
  }
  return out;
}

export const manifestPath = "lib/seo/statement-page-images.json";

if (import.meta.url === `file://${process.argv[1]}`) {
  const entries = Object.entries(statementPageImages()).map(([folder, pages]) => `  ${JSON.stringify(folder)}: ${JSON.stringify(pages)}`);
  writeFileSync(path.join(process.cwd(), manifestPath), `{\n${entries.join(",\n")}\n}\n`);
}
