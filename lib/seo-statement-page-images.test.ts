import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import arena from "./arena/index.json";
import { corpusSourceFile } from "./corpus-source-file";
import { catalogProblems } from "./corpus-catalog";
import { arenaStatementText, renderedPages } from "./seo/problem-pages";
import manifest from "./seo/statement-page-images.json";
import { statementPageImages } from "../scripts/statement-page-images.mjs";

test("the statement page list matches the page images on disk", () => {
  assert.deepEqual(manifest, statementPageImages(), "run node scripts/statement-page-images.mjs after changing statement pages");
});

test("rendered pages come from the list, and an unknown folder has none", () => {
  const [folder, pages] = Object.entries(manifest as Record<string, number[]>)[0];
  assert.deepEqual(renderedPages(folder), pages);
  assert.deepEqual(renderedPages("/corpus/documents/not-a-folder"), []);
});

test("every catalogue import path resolves to its own file in one of the two source folders", () => {
  for (const problem of catalogProblems) {
    const file = corpusSourceFile(problem.importPath);
    assert.ok(file.endsWith(`public${problem.importPath}`), problem.id);
    assert.ok(existsSync(file), problem.id);
  }
  assert.throws(() => corpusSourceFile("/corpus/documents/x/page-1.webp"));
  assert.throws(() => corpusSourceFile("/corpus/problems/../collection.json"));
});

test("every Arena statement is still read", () => {
  for (const entry of arena.problems) assert.equal(typeof arenaStatementText(entry.id), "string", entry.id);
});
