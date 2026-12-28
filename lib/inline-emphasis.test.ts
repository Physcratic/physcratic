import assert from "node:assert/strict";
import test from "node:test";
import {
  BOLD_CLOSE as b1,
  BOLD_OPEN as b0,
  ITALIC_CLOSE as i1,
  ITALIC_OPEN as i0,
  editEmphasis,
  emphasisRuns,
  encodeEmphasis,
  hasEmphasis,
  splitEmphasis,
  withoutEmphasis,
} from "./inline-emphasis";
import { authoredDraftSchema, publicAuthoredRevision, type AuthoredDocument } from "./problem-authoring";
import { parsePublicSolution } from "./authored-public-hints";
import { publicSolutionPolicy } from "./authored-solution-policy";
import { authoredDiscoveryFields } from "./authored-discovery";
import { splitForEquation, undoDollar } from "./studio-dollar";
import { loneEquation, splitLines } from "./lone-equation";

const marked = `Plain ${b0}bold${b1} and ${i0}slanted${i1} then ${b0}${i0}both${i1}${b1}.`;

test("text written before bold and italic reads exactly as it was", () => {
  for (const text of ["", "a*b*c", "**not bold** and _not italic_", "Cost $5", "line one\nline two", "<b>tags</b> stay text"]) {
    assert.equal(hasEmphasis(text), false);
    assert.deepEqual(emphasisRuns(text), text ? [{ text, bold: false, italic: false }] : []);
    assert.equal(withoutEmphasis(text), text);
    assert.equal(encodeEmphasis(emphasisRuns(text)), text);
    assert.equal(editEmphasis(text, `${text}!`), `${text}!`);
    assert.deepEqual(splitEmphasis(text, 3), [text.slice(0, 3), text.slice(3)]);
  }
});

test("bold, italic and both are read back as runs, and written the same way again", () => {
  assert.deepEqual(emphasisRuns(marked), [
    { text: "Plain ", bold: false, italic: false },
    { text: "bold", bold: true, italic: false },
    { text: " and ", bold: false, italic: false },
    { text: "slanted", bold: false, italic: true },
    { text: " then ", bold: false, italic: false },
    { text: "both", bold: true, italic: true },
    { text: ".", bold: false, italic: false },
  ]);
  assert.equal(encodeEmphasis(emphasisRuns(marked)), marked);
  assert.equal(withoutEmphasis(marked), "Plain bold and slanted then both.");
});

test("each line opens and closes its own marks, so a line read alone is still right", () => {
  const text = encodeEmphasis([{ text: "one\ntwo", bold: true, italic: false }]);
  assert.equal(text, `${b0}one${b1}\n${b0}two${b1}`);
  for (const line of text.split("\n")) assert.equal(emphasisRuns(line)[0].bold, true);
});

test("a stray mark never shows and never breaks the text", () => {
  assert.deepEqual(emphasisRuns(`${b1}a${b0}b`), [{ text: "a", bold: false, italic: false }, { text: "b", bold: true, italic: false }]);
  assert.deepEqual(emphasisRuns(`${b0}${b1}`), []);
  assert.equal(encodeEmphasis([{ text: `x${b0}y`, bold: false, italic: false }]), "xy");
});

test("a split keeps bold and italic on both sides", () => {
  const [before, after] = splitEmphasis(`${b0}bold words${b1} end`, 4);
  assert.equal(before, `${b0}bold${b1}`);
  assert.equal(after, `${b0} words${b1} end`);
});

test("typing in a plain text box keeps the marks of the words around the change", () => {
  const stored = `a ${b0}bold${b1} b`;
  assert.equal(editEmphasis(stored, "a bolder b"), `a ${b0}bolder${b1} b`);
  assert.equal(editEmphasis(stored, "new a bold b"), `new a ${b0}bold${b1} b`);
  assert.equal(editEmphasis(stored, "a bold b!"), `a ${b0}bold${b1} b!`);
  assert.equal(editEmphasis(`a ${b0}bold${b1} c`, "a  c"), "a  c");
  assert.equal(editEmphasis(stored, ""), "");
});

test("$ in a plain text box splits around bold words and Backspace puts the $ back in place", () => {
  const split = splitForEquation([{ kind: "text", text: `${b0}bold words${b1}` }], 0, 4);
  assert.deepEqual(split.spans, [{ kind: "text", text: `${b0}bold${b1}` }, { kind: "math", latex: "" }, { kind: "text", text: `${b0} words${b1}` }]);
  const back = undoDollar(split.spans, split.math);
  assert.equal(back.caret, 5);
  assert.equal(withoutEmphasis((back.spans[0] as { text: string }).text), "bold$ words");
});

test("a lone equation with bold spaces beside it is still centred", () => {
  const lines = splitLines([{ kind: "text", text: `${b0} ${b1}` }, { kind: "math", latex: "F=ma" }]);
  assert.equal(loneEquation(lines[0]), "F=ma");
});

const problemId = "00000000-0000-4000-8000-000000000001";
const revisionId = "00000000-0000-4000-8000-000000000002";
const partId = "00000000-0000-4000-8000-000000000004";
const text = (n: number, t: string) => ({ id: `00000000-0000-4000-8000-0000000001${n}0`, kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });

test("bold and italic survive save and publish through the same contracts the routes use", () => {
  const content: AuthoredDocument = {
    title: "Emphasis Check", topicTags: [], methodTags: [], estimatedDifficulty: null, context: [text(1, marked)],
    sections: [{ id: "00000000-0000-4000-8000-000000000003", title: "", blocks: [], parts: [{ id: partId, label: "a", blocks: [], answerMode: "manual" }] }],
    provenance: { kind: "original", source: "", rightsDeclaration: "" }, attachments: [],
  };
  const body = JSON.stringify({ problemId, version: 1, content, privateParts: [{ partId, key: { kind: "manual" }, hints: [text(2, marked)], solution: [text(3, marked)] }] });
  const saved = authoredDraftSchema.parse(JSON.parse(body));
  const statement = publicAuthoredRevision(JSON.parse(JSON.stringify({ id: revisionId, problemId, number: 1, schemaVersion: 1, content: saved.content, publishedAt: "2026-12-28T00:00:00.000Z" })));
  const solution = parsePublicSolution(JSON.parse(JSON.stringify({
    problemId, revisionId, policy: publicSolutionPolicy, media: [],
    parts: saved.privateParts.map((p) => ({ partId: p.partId, label: "a", hints: p.hints, solution: p.solution })),
  })));
  for (const blocks of [statement.content.context, solution.parts[0].hints, solution.parts[0].solution]) {
    assert.deepEqual(blocks[0].kind === "text" && blocks[0].spans, [{ kind: "text", text: marked }]);
  }
  // Search and the page description get the plain words.
  const fields = authoredDiscoveryFields({
    ...saved.content, topicTags: ["mechanics"], provenance: { kind: "original", source: "", rightsDeclaration: "My own problem." },
    sections: [{ ...saved.content.sections[0], parts: [{ ...saved.content.sections[0].parts[0], blocks: [text(5, `Find the ${b0}tension${b1} in the rope.`)] }] }],
  });
  assert.equal(fields?.description, "Plain bold and slanted then both. Find the tension in the rope.");
});
