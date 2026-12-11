import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalogProblems } from "./corpus-catalog";
import {
  importedProblemSchema,
  type ImportedNode,
} from "./imported-corpus-schema";
import "./olympiad/keys";
import { nativeOlympiadContent } from "./olympiad/native-content";
import { aphoA2OwnerRatings, iphoA1OwnerRatings } from "./owner-ratings";
import manifest from "./corpus/import-manifest.json";

const readLocal = (path: string) => readFileSync(`public${path}`);
const content = catalogProblems.map((problem) =>
  importedProblemSchema.parse(
    JSON.parse(readLocal(problem.importPath).toString()),
  ),
);

test("every catalog problem has complete local statement and solution content", () => {
  assert.equal(content.length, catalogProblems.length)
  assert.equal(manifest.count, catalogProblems.length)
  assert.equal(new Set(content.map((problem) => problem.id)).size, catalogProblems.length)
  for (const problem of content) {
    assert.equal(
      problem.id,
      catalogProblems.find((record) => record.id === problem.id)?.id,
    );
    for (const document of [problem.statement, problem.solution]) {
      assert.ok(document.text.length >= 80, problem.id);
      if (document.format === "pdf") {
        assert.equal(
          readLocal(document.pdf).subarray(0, 5).toString(),
          "%PDF-",
        );
        if (document.pages.length) assert.equal(document.pages.length, document.sourcePages.length);
        assert.ok(document.initialPage <= document.sourcePages.length);
        if (document.appendix) {
          assert.equal(
            readLocal(document.appendix.pdf).subarray(0, 5).toString(),
            "%PDF-",
          );
          for (const image of document.appendix.pages)
            assert.ok(readLocal(image.src).length > 0);
        }
        assert.ok(
          document.pages.every(
            (page) => readLocal(page.src).subarray(8, 12).toString() === "WEBP",
          ),
        );
      } else {
        assert.ok(document.nodes.length);
        const walk = (nodes: ImportedNode[]) =>
          nodes.forEach((node) => {
            if (node.type === "element") {
              if (node.tag === "img") {
                assert.ok(document.figures.includes(node.src!));
                assert.ok(readLocal(node.src!).length > 0);
                assert.ok(node.alt);
              }
              if (node.children) walk(node.children);
            }
          });
        walk(document.nodes);
      }
    }
  }
});

test("the downloadable corpus contains all statements and solutions, not only links", () => {
  const collection = JSON.parse(
    readLocal("/corpus/collection.json").toString(),
  );
  assert.equal(collection.count, catalogProblems.length)
  assert.equal(collection.problems.length, catalogProblems.length)
  for (const source of collection.problems) {
    const parsed = importedProblemSchema.parse(source);
    assert.ok(parsed.statement.text.length >= 80);
    assert.ok(parsed.solution.text.length >= 80);
  }
});

test("every copied file has the recorded byte size and SHA-256 content hash", () => {
  assert.ok(manifest.assets.length >= 700);
  assert.ok(
    manifest.assets.reduce((sum, asset) => sum + asset.bytes, 0) > 50_000_000,
  );
  for (const asset of manifest.assets) {
    const data = readLocal(asset.path);
    assert.equal(data.length, asset.bytes, asset.path);
    assert.equal(
      createHash("sha256").update(data).digest("hex"),
      asset.sha256,
      asset.path,
    );
  }
});

test("2019 official solutions are split by the actual solution code, not the repeated Q1 running header", () => {
  for (const [id, pages] of [
    ["ipho-2019-t1", 4],
    ["ipho-2019-t2", 5],
    ["ipho-2019-t3", 3],
  ] as const) {
    const solution = content.find((problem) => problem.id === id)!.solution;
    assert.equal(solution.format, "pdf");
    if (solution.format === "pdf") assert.equal(solution.sourcePages.length, pages);
  }
});

test("all IPhO and APhO imports retain original English problem and solution PDF references", () => {
  const originals = content.filter((record) => /^(ipho|apho)-/.test(record.id) && !record.id.startsWith("ipho-2026-"))
  assert.equal(originals.length, catalogProblems.filter((problem) => problem.competition === "APhO" || (problem.competition === "IPhO" && problem.year < 2026)).length);
  for (const problem of originals) {
    assert.equal(problem.language, "en", problem.id);
    for (const doc of [problem.statement, problem.solution]) {
      // A native transcription is HTML with its original PDF kept. Every other import, keyed or not, is the original PDF.
      if (Object.hasOwn(nativeOlympiadContent, problem.id)) { assert.equal(doc.format, "html"); if (doc.format === "html") assert.match(doc.referencePdf!, /^\/corpus\/documents\/english-/); }
      else assert.equal(doc.format, "pdf", problem.id);
    }
    for (const source of problem.sources) {
      if (problem.id in aphoA2OwnerRatings) {
        assert.match(source.url, /^https:\/\/physcratic\.com\/corpus\/documents\/english-apho-/);
        assert.match(source.archiveMember ?? "", /^APhO\/APhO_\d{4}_[QS][123]\.pdf$/);
      } else if (problem.id in iphoA1OwnerRatings) {
        assert.match(source.url, /^https:\/\/(?:physcratic\.com\/corpus\/documents\/english-ipho-2004-|raw\.githubusercontent\.com\/IPhO-KG\/ipho-kg\.github\.io\/[a-f0-9]{40}\/assets\/practice\/ipho-)/);
      } else assert.match(source.url, /^https:\/\/olimpicos\.net\/files\/(ipho|apho)\//);
      assert.doesNotMatch(source.url, /_tex\.pdf$/);
      assert.ok(source.note?.includes("Original English"));
    }
  }
});

test("imported source schemas reject executable markup and remote image references", () => {
  const source = importedProblemSchema.parse(JSON.parse(readLocal("/corpus/problems/apho-2014-t2.json").toString()));
  for (const node of [
    { type: "element", tag: "script", children: [] },
    {
      type: "element",
      tag: "img",
      src: "https://pho.rs/tracker",
      alt: "external",
    },
    {
      type: "element",
      tag: "img",
      src: "/corpus/../../secret",
      alt: "traversal",
    },
  ]) {
    assert.equal(
      importedProblemSchema.safeParse({
        ...source,
        statement: { ...source.statement, nodes: [node] },
      }).success,
      false,
    );
  }
});

test("the weighing scales clarification is attached only to the original solution reader", () => {
  const record = content.find(({ id }) => id === "apho-2026-t1")!;
  assert.equal(record.solution.format, "pdf");
  assert.ok("editorialNote" in record.solution);
  assert.match(record.solution.editorialNote ?? "", /^Physcratic editorial note\./);
  assert.match(record.solution.editorialNote ?? "", /right-pan mass/);
  assert.ok(!("editorialNote" in record.statement));
});

test("EuPhO 2026 keeps the two complete shared PDFs and opens each worked solution at its start", () => {
  for (const [number, title, start, text] of [
    [1, "Jumper", 1, "Two uniform rods"],
    [2, "Hysteresis", 4, "Consider a solenoid"],
    [3, "Dry ice hockey", 7, "At pressure"],
  ] as const) {
    const id = `eupho-2026-t${number}`;
    const problem = content.find((entry) => entry.id === id)!;
    const catalog = catalogProblems.find((entry) => entry.id === id)!;
    assert.equal(catalog.title, title);
    assert.equal(problem.statement.format, "pdf");
    assert.equal(problem.solution.format, "pdf");
    assert.equal(problem.statement.pdf, "/corpus/documents/english-eupho-2026-statement/document.pdf");
    assert.equal(problem.solution.pdf, "/corpus/documents/english-eupho-2026-solution/document.pdf");
    assert.equal(problem.statement.shared, true);
    assert.equal(problem.solution.shared, true);
    assert.deepEqual(problem.statement.sourcePages, [1]);
    assert.equal(problem.statement.initialPage, 1);
    assert.deepEqual(problem.solution.sourcePages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(problem.solution.initialPage, start);
    assert.ok(problem.statement.text.includes(text));
  }
});
