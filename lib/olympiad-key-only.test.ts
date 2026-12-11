import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { buildOlympiadDefinitions, olympiadDefinitions } from "./olympiad/keys";
import { nativeOlympiadContent } from "./olympiad/native-content";
import { olympiadAnswerFiles } from "./olympiad/answer-fields";
import { hasOlympiadAnswerFields, olympiadAnswerFieldIds } from "./olympiad/catalog";
import { archiveVersion, getArchiveDefinition } from "./archive-grading/catalog";
import { ArchiveGradeRequestError, gradeArchiveAnswers } from "./archive-grading";
import { archiveMetadataSchema } from "./archive-grading-contracts";
import { importedProblemSchema } from "./imported-corpus-schema";
import { keyOnlyFixture, keyOnlyFixtureId } from "../tests/fixtures/archive-key-only";

const index = JSON.parse(readFileSync("lib/corpus/import-index.json", "utf8")) as { problems: { id: string; path: string }[] };
const record = (id: string) => importedProblemSchema.parse(JSON.parse(readFileSync("public" + index.problems.find(p => p.id === id)!.path, "utf8")));
const fixtureDefinitions = buildOlympiadDefinitions([keyOnlyFixture]);
const files = olympiadAnswerFiles(fixtureDefinitions, index.problems.map(p => p.id));

test("the fixture is a PDF only problem with no transcription and no real key", () => {
  const source = record(keyOnlyFixtureId);
  assert.equal(source.statement.format, "pdf");
  assert.equal(source.solution.format, "pdf");
  assert.equal(Object.hasOwn(nativeOlympiadContent, keyOnlyFixtureId), false);
  assert.equal(getArchiveDefinition(keyOnlyFixtureId), undefined);
  assert.equal(olympiadAnswerFieldIds.includes(keyOnlyFixtureId), false);
});

test("a key only PDF problem gets public grading metadata with its notation line and no key", () => {
  assert.deepEqual(files.ids, [keyOnlyFixtureId]);
  const [{ path, metadata }] = files.grading;
  assert.equal(path, "/corpus/grading/" + keyOnlyFixtureId + ".json");
  assert.deepEqual(archiveMetadataSchema.parse(metadata), metadata);
  assert.equal(metadata.version, archiveVersion(fixtureDefinitions[0]));
  assert.equal(metadata.referenceNotation, "The boxes use m for the mass, g for gravity and k for the drag constant.");
  assert.deepEqual(metadata.parts.map(p => [p.id, p.kind]), [["a", "numeric"], ["b", "expression"], ["c", "self-review"]]);
  const text = JSON.stringify(metadata);
  assert.doesNotMatch(text, /canonical|target|m\*g\/k|"42"/);
  assert.equal(fixtureDefinitions[0].content, JSON.stringify({ keyOnly: keyOnlyFixtureId }));
});

test("a key only PDF problem shows boxes once keyed, and an id without a key shows none", () => {
  assert.equal(hasOlympiadAnswerFields(keyOnlyFixtureId, files.ids), true);
  assert.equal(hasOlympiadAnswerFields(keyOnlyFixtureId), false);
  assert.equal(hasOlympiadAnswerFields("ipho-2014-t1"), false);
  assert.equal(existsSync("public/corpus/grading/" + keyOnlyFixtureId + ".json"), false);
  assert.throws(() => gradeArchiveAnswers({ problemId: keyOnlyFixtureId, version: "0".repeat(64), answers: [] }), e => e instanceof ArchiveGradeRequestError && e.status === 404);
});

test("a key only PDF problem checks answers through gradeArchiveAnswers", () => {
  const lookup = (id: string) => fixtureDefinitions.find(d => d.problemId === id);
  const version = files.grading[0].metadata.version;
  const graded = gradeArchiveAnswers({ problemId: keyOnlyFixtureId, version, answers: [{ partId: "a", latex: "42.1" }, { partId: "b", latex: "g/(k/m)" }] }, lookup);
  assert.deepEqual(graded.results.map(r => [r.partId, r.status]), [["a", "correct"], ["b", "correct"], ["c", "self-review"]]);
  const wrong = gradeArchiveAnswers({ problemId: keyOnlyFixtureId, version, answers: [{ partId: "a", latex: "50" }, { partId: "b", latex: "m*k/g" }] }, lookup);
  assert.deepEqual(wrong.results.map(r => r.status), ["incorrect", "incorrect", "self-review"]);
  assert.throws(() => gradeArchiveAnswers({ problemId: keyOnlyFixtureId, version: "0".repeat(64), answers: [] }, lookup), e => e instanceof ArchiveGradeRequestError && e.status === 409);
});

test("key files refuse a duplicate id, a notation line on a native problem and a line that breaks the copy rules", () => {
  const parts = (keyOnlyFixture[keyOnlyFixtureId] as { parts: never[] }).parts;
  assert.throws(() => buildOlympiadDefinitions([keyOnlyFixture, keyOnlyFixture]), /Key defined twice/);
  assert.throws(() => buildOlympiadDefinitions([{ "eupho-2018-t1": { referenceNotation: "Use ell.", parts } }]), /notation line/);
  for (const bad of ["Use m; g", "Use m \u2014 g", "Use m \u2013 g", "Use m \u00b7 g", "Use m \u2022 g", "Use m \u2219 g", "Use m \u22c5 g", "Use m\ng", " ", "x".repeat(201),
    "Use m \u2010 g", "Use m \u2011 g", "Use m \u2012 g", "Use m \u2015 g", "Use m \u2212 g", "Use m\rg"])
    assert.throws(() => buildOlympiadDefinitions([{ [keyOnlyFixtureId]: { referenceNotation: bad, parts } }]), /notation line/, JSON.stringify(bad));
  assert.throws(() => buildOlympiadDefinitions([{ [keyOnlyFixtureId]: [] }]), /no parts/);
  assert.throws(() => olympiadAnswerFiles(buildOlympiadDefinitions([{ "ipho-1900-t1": parts }]), index.problems.map(p => p.id)), /Unknown archive identity/);
  // A plain hyphen and a comma are fine.
  assert.equal(buildOlympiadDefinitions([{ [keyOnlyFixtureId]: { referenceNotation: "Use m-dot for the mass flow, and g for gravity.", parts } }])[0].referenceNotation, "Use m-dot for the mass flow, and g for gravity.");
  // A plain array without a notation line keeps the original definition shape.
  assert.equal(Object.hasOwn(buildOlympiadDefinitions([{ [keyOnlyFixtureId]: parts }])[0], "referenceNotation"), false);
});

test("each key only file holds only the ids its name promises", async () => {
  const ranges: Record<string, [string, RegExp, number, number]> = {
    "keys-ipho-2004-2013.ts": ["iphoKeys2004to2013", /^ipho-(\d{4})-t\d+$/, 2004, 2013],
    "keys-ipho-2014-2019.ts": ["iphoKeys2014to2019", /^ipho-(\d{4})-t\d+$/, 2014, 2019],
    "keys-ipho-2021-2025.ts": ["iphoKeys2021to2025", /^ipho-(\d{4})-t\d+$/, 2021, 2025],
    "keys-ipho-2026.ts": ["iphoKeys2026", /^ipho-(\d{4})-t\d+$/, 2026, 2026],
    "keys-apho-2006-2017.ts": ["aphoKeys2006to2017", /^apho-(\d{4})-t\d+$/, 2006, 2017],
    "keys-apho-2018-2025.ts": ["aphoKeys2018to2025", /^apho-(\d{4})-t\d+$/, 2018, 2025],
    "keys-apho-2006-2016-remaining.ts": ["aphoKeys2006to2016Remaining", /^apho-(\d{4})-t\d+$/, 2006, 2016],
    "keys-apho-2026.ts": ["aphoKeys2026", /^apho-(\d{4})-t\d+$/, 2026, 2026],
    "keys-eupho-2026.ts": ["euphoKeys2026", /^eupho-(\d{4})-t\d+$/, 2026, 2026],
  };
  assert.deepEqual(readdirSync("lib/olympiad").filter(f => /^keys-(ipho|apho|eupho)-/.test(f)).sort(), Object.keys(ranges).sort());
  for (const [file, [name, pattern, from, to]] of Object.entries(ranges)) {
    const batch = (await import("./olympiad/" + file.replace(/\.ts$/, "")))[name] as Record<string, unknown>;
    assert.ok(batch && typeof batch === "object", file);
    for (const id of Object.keys(batch)) {
      const year = Number(pattern.exec(id)?.[1]);
      assert.ok(year >= from && year <= to, file + " holds " + id);
      assert.ok(index.problems.some(p => p.id === id), id);
      assert.ok(olympiadDefinitions.some(d => d.problemId === id), id);
    }
  }
});
