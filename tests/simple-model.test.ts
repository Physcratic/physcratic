import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { studentGradeSchema } from "../lib/authored-attempt-contracts";
import test from "node:test";
import { describePartResult } from "../lib/solve-feedback";
import type { Verdict } from "../components/authoring/simple-model";
import { ratingBands } from "../lib/rating-bands"
import { publishableDraftSchema, authoredDraftSchema, authoredDocumentSchema, publicAuthoredContent } from "../lib/problem-authoring";
import type { EditorDraft } from "../lib/problem-authoring-editor";
import { editorDraftSchema, newProblem, draftPayload, setPartAnswerMode } from "../lib/problem-authoring-editor";
import { blockerField, publishBlockers } from "../components/authoring/publish-blockers";
import {
  ADAPTED_RIGHTS_TEXT,
  addContextPicture,
  contextPictureOf,
  difficultyLabel,
  difficultyRating,
  removeContextPicture,
  setContextPictureAlt,
  setDifficulty,
  setSourceChoice,
  setSourceText,
  sourceState,
  rightsState,
  replaceWordingWithTick,
  RIGHTS_TEXT,
  UNITS,
  addPart,
  addPicture,
  addSection,
  problemOptionsHaveContent,
  otherIssueMessages,
  PROBLEM_MESSAGES,
  sharedSetupBlocks,
  withSharedSetupBlocks,
  removeSection,
  blocksSpans,
  deriveTitle,
  mathSymbols,
  pictureOf,
  removePicture,
  replaceContextPicture,
  replacePicture,
  replacePartImages,
  setIntro,
  setPictureAlt,
  setSolution as setSolutionSpans,
  simpleIssues,
  hasSolutionPdf,
  allParts,
  answerText,
  applyAnswer,
  blocksText,
  boxOwnsAnswer,
  checkNumberLikeStudent,
  ensureSimpleShape,
  setSimpleAnswerMode,
  DEFAULT_ANSWER_MODE,
  isHandGraded,
  knownUnit,
  movePart,
  partLetter,
  subPartOf,
  nextTopLetter,
  addSubPart,
  canMovePart,
  groupOf,
  removePart,
  nextSubLabel,
  canRemovePart,
  partNeedsOptions,
  privateFor,
  readAnswer,
  setQuestion,
  setRights,
  setUnits,
  spansToText,
  describeTestResult,
  testAnswer,
  textToSpans,
  unitHint,
  setHideUnit,
  verdictLabel,
} from "../components/authoring/simple-model";

// The student route imports server-only modules. The boundary is only enforced by the Next build.
createRequire(import.meta.url)("./server-only-register.cjs");

const uuid = () => crypto.randomUUID();
const words = (text: string) => [{ kind: "text" as const, text }];
function blank(): EditorDraft {
  const draft: EditorDraft = { problemId: uuid(), version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) };
  ensureSimpleShape(draft);
  return draft;
}
/** Fills a draft the way Easy does: title, text, question, answer, the tick. */
function easyDraft(answer: string, units = ""): EditorDraft {
  const d = blank();
  const id = allParts(d)[0].part.id;
  d.content.title = "Block on a slope";
  setQuestion(d, id, [{ kind: "text", text: "A block of mass " }, { kind: "math", latex: "m" }, { kind: "text", text: " slides down a slope. Find the acceleration." }]);
  applyAnswer(d, id, readAnswer(answer), answer);
  if (units) setUnits(d, id, units);
  // Simple asks for a worked solution.
  setSolutionSpans(d, id, words("Use the component of gravity along the slope."));
  setRights(d, true);
  setDifficulty(d, "2100");
  return d;
}

test("answers are read as a number or an expression, and the symbols come from the answer", () => {
  assert.deepEqual(readAnswer(""), { kind: "empty" });
  assert.deepEqual(readAnswer("9.8"), { kind: "number", value: 9.8 });
  assert.deepEqual(readAnswer("3e8"), { kind: "number", value: 3e8 });
  assert.deepEqual(readAnswer("\\frac{1}{2}"), { kind: "number", value: 0.5 });
  assert.deepEqual(readAnswer("\\frac{1}{2}mv^2"), { kind: "expression", symbols: ["m", "v"] });
  assert.deepEqual(readAnswer("\\frac{h}{mc}"), { kind: "expression", symbols: ["h", "m", "c"] });
  assert.deepEqual(readAnswer("\\theta_0\\sin(kz)"), { kind: "expression", symbols: ["theta_0", "k", "z"] });
});

test("function names, constants and units are never symbols", () => {
  assert.deepEqual(readAnswer("\\pi r^2"), { kind: "expression", symbols: ["r"] });
  assert.deepEqual(readAnswer("e^{-x}"), { kind: "expression", symbols: ["x"] });
  assert.deepEqual(readAnswer("\\ln(x)\\cos(y)"), { kind: "expression", symbols: ["x", "y"] });
  const withUnit = readAnswer("9.8 m/s^2");
  assert.equal(withUnit.kind, "error");
  assert.match((withUnit as { message: string }).message, /Unit box/);
  const lone = readAnswer("2 N");
  assert.equal(lone.kind, "error");
});

test("an answer that cannot be read says why, in the reader's words", () => {
  const open = readAnswer("x+");
  assert.equal(open.kind, "error");
  assert.match((open as { message: string }).message, /stops too soon/);
  const glued = readAnswer("a/bc");
  assert.equal(glued.kind, "error");
  assert.match((glued as { message: string }).message, /Add brackets/);
  assert.equal(readAnswer("x".repeat(181)).kind, "error");
});

test("text with maths round-trips and keeps unrelated blocks", () => {
  const text = "The mass $m$ moves at $v = 2$ m/s.";
  assert.equal(spansToText(textToSpans(text)), text);
  assert.equal(spansToText(textToSpans("")), "");
  const d = blank();
  d.content.context = [{ id: uuid(), kind: "math", latex: "F=ma" }];
  setIntro(d, words("Hello"));
  assert.equal(d.content.context.length, 2);
  assert.equal(d.content.context[1].kind, "math");
  assert.equal(blocksText(d.content.context), "Hello");
  assert.deepEqual(blocksSpans(d.content.context), words("Hello"));
});

test("the title comes from the first words of the first question until the author writes their own", () => {
  assert.equal(deriveTitle(words("A ball is thrown up at 12 m/s. How high does it go?")), "A Ball is Thrown Up");
  assert.equal(deriveTitle([{ kind: "math", latex: "x" }]), "");
  assert.equal(deriveTitle(words("Find the speed of the")), "Find the Speed");
  const d = blank();
  const id = allParts(d)[0].part.id;
  setQuestion(d, id, words("A pendulum swings through a small angle"));
  assert.equal(d.content.title, "A Pendulum Swings Through");
  setQuestion(d, id, words("A pendulum on a cart"));
  assert.equal(d.content.title, "A Pendulum on a Cart", "the title follows the question while it is the made one");
  d.content.title = "Pendulum on a Cart";
  setQuestion(d, id, words("Something else entirely"));
  assert.equal(d.content.title, "Pendulum on a Cart", "a title the author wrote is kept");
});

test("symbols written in the question's equations are offered, never saved", () => {
  assert.deepEqual(mathSymbols([{ kind: "text", text: "A block of mass " }, { kind: "math", latex: "m" }, { kind: "math", latex: "\\frac{1}{2}gt^2" }]), ["m", "g", "t"]);
  assert.deepEqual(mathSymbols([{ kind: "math", latex: "x+" }]), []);
});

test("a picture is one image block after the question, its alt text is required, and removing it removes the block", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  const media = uuid();
  addPicture(d, id, media);
  addPicture(d, id, uuid());
  assert.equal(allParts(d)[0].part.blocks.filter((b) => b.kind === "image").length, 1, "only one picture");
  assert.equal(allParts(d)[0].part.blocks[1].kind, "image");
  assert.deepEqual(simpleIssues(d).map((i) => i.field), [`picture:${id}`]);
  setPictureAlt(d, id, "A cart on a slope");
  assert.deepEqual(simpleIssues(d), []);
  assert.deepEqual(pictureOf(allParts(d)[0].part.blocks)?.mediaId, media);
  removePicture(d, id);
  assert.equal(pictureOf(allParts(d)[0].part.blocks), null);
});

test("replacing a picture swaps the file and keeps its block, description and caption", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  addPicture(d, id, uuid());
  setPictureAlt(d, id, "A cart on a slope");
  const before = allParts(d)[0].part.blocks.find((b) => b.kind === "image");
  const next = uuid();
  replacePicture(d, id, next);
  const after = allParts(d)[0].part.blocks.filter((b) => b.kind === "image");
  assert.equal(after.length, 1);
  assert.deepEqual(after[0], { ...before, mediaId: next });
  assert.deepEqual(simpleIssues(d), []);
  const other = easyDraft("9.8", "m/s^2");
  replacePicture(other, allParts(other)[0].part.id, next);
  assert.equal(pictureOf(allParts(other)[0].part.blocks)?.mediaId, next, "with no picture, replace adds one");
});

test("replacing the main question picture keeps its block and description", () => {
  const d = easyDraft("9.8", "m/s^2");
  replaceContextPicture(d, uuid());
  setContextPictureAlt(d, "A pendulum");
  const before = contextPictureOf(d)!;
  const next = uuid();
  replaceContextPicture(d, next);
  const after = contextPictureOf(d)!;
  assert.equal(after.blockId, before.blockId);
  assert.equal(after.alt, "A pendulum");
  assert.equal(after.mediaId, next);
  assert.equal(d.content.context.filter((b) => b.kind === "image").length, 1);
});

test("a one-part expression problem written in Simple is a valid, publishable draft", () => {
  const d = easyDraft("\\frac{1}{2}mv^{2}");
  assert.deepEqual(simpleIssues(d), []);
  const payload = { problemId: d.problemId, version: d.version, ...draftPayload(d) };
  assert.ok(authoredDraftSchema.safeParse(payload).success);
  const publishable = publishableDraftSchema.safeParse(payload);
  assert.ok(publishable.success, JSON.stringify(publishable.error?.issues));
  const key = privateFor(d, allParts(d)[0].part.id).key;
  assert.equal(key?.kind, "expression");
  if (key?.kind === "expression") {
    assert.deepEqual(key.variables.map((v) => v.name), ["m", "v"]);
    assert.equal(key.angleUnit, "radians");
    assert.deepEqual(key.exclusions, []);
  }
  assert.equal(d.content.provenance.kind, "original");
  assert.equal(d.content.provenance.rightsDeclaration, RIGHTS_TEXT);
  assert.ok(editorDraftSchema.safeParse(d).success);
});

test("a number answer uses the default tolerance of the Arena checker, and a unit from the list", () => {
  const d = easyDraft("9.8", "m/s^2");
  const key = privateFor(d, allParts(d)[0].part.id).key;
  assert.deepEqual(key, { kind: "numeric", value: 9.8, units: "m/s^2", absTol: 1e-9, relTol: 0.01 });
  assert.deepEqual(simpleIssues(d), []);
  assert.ok(publishableDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).success);
  setUnits(d, allParts(d)[0].part.id, "furlong");
  // The server accepts any unit label, so an unusual one is a heads up and does not block Publish.
  assert.deepEqual(simpleIssues(d), []);
  assert.equal(unitHint(privateFor(d, allParts(d)[0].part.id).key), 'Custom unit. Students must type "furlong" exactly like this, with the same capitals.');
  setUnits(d, allParts(d)[0].part.id, " deg ");
  assert.equal(unitHint(privateFor(d, allParts(d)[0].part.id).key), 'Custom unit. Students must type "deg" exactly like this, with the same capitals.');
  // A custom unit with powers or a product also matches the same unit spelled another way, and the hint says so.
  setUnits(d, allParts(d)[0].part.id, "kg m/s");
  assert.equal(unitHint(privateFor(d, allParts(d)[0].part.id).key), 'Custom unit. Students must type "kg m/s" with the same capitals. Spaces and how powers are written can differ.');
  setUnits(d, allParts(d)[0].part.id, "kg/m s");
  assert.equal(unitHint(privateFor(d, allParts(d)[0].part.id).key), 'Custom unit. Students must type "kg/m s" exactly like this, with the same capitals.');
  const preset = easyDraft("9.8", "m/s^2");
  assert.equal(unitHint(privateFor(preset, allParts(preset)[0].part.id).key), "");
});

test("each thing that blocks Publish is named next to its own field", () => {
  const d = blank();
  const id = allParts(d)[0].part.id;
  assert.deepEqual(
    simpleIssues(d).map((i) => i.field),
    [`question:${id}`, `solution:${id}`, `answer:${id}`, "title", "rights", "difficulty"],
  );
  assert.deepEqual(simpleIssues(d, { [id]: "x+" }).find((i) => i.field === `answer:${id}`)?.message.includes("stops too soon"), true);
});

test("letters are automatic", () => {
  const d = blank();
  addPart(d);
  addPart(d);
  assert.deepEqual(allParts(d).map((r) => r.part.label), ["a", "b", "c"]);
  assert.equal(partLetter(26), "a2");
});

// ---------------------------------------------------------------------------------------------------------------
// Switching modes never loses Advanced data
// ---------------------------------------------------------------------------------------------------------------

function advancedDraft(): EditorDraft {
  const d = blank();
  const first = allParts(d)[0].part;
  d.content.title = "Adapted problem";
  d.content.estimatedDifficulty = "Hard";
  d.content.methodTags = ["energy-methods"];
  d.content.provenance = { kind: "authorized", source: "Permission email, 2 November", rightsDeclaration: "I have permission." };
  d.content.context = [
    { id: uuid(), kind: "text", spans: [{ kind: "text", text: "Old text " }, { kind: "math", latex: "x^2" }] },
    { id: uuid(), kind: "math", latex: "E=mc^2" },
  ];
  d.content.sections[0].title = "Setup";
  d.content.sections.push({
    id: uuid(),
    title: "Second section",
    blocks: [{ id: uuid(), kind: "text", spans: [{ kind: "text", text: "More." }] }],
    parts: [{ id: uuid(), label: "B.1", blocks: [], answerMode: "numeric" }],
  });
  const second = d.content.sections[1].parts[0];
  d.privateParts.push({
    partId: second.id,
    key: { kind: "numeric", value: 4.9, units: "m", absTol: 0.5, relTol: 0.2 },
    hints: [
      { id: uuid(), kind: "text", spans: [{ kind: "text", text: "Hint one" }] },
      { id: uuid(), kind: "math", latex: "a=g" },
    ],
    solution: [{ id: uuid(), kind: "math", latex: "s=\\frac12 g t^2" }],
  });
  first.label = "A.1";
  first.answerMode = "expression";
  d.privateParts = d.privateParts.map((p) =>
    p.partId === first.id
      ? {
          ...p,
          hints: [
            { id: uuid(), kind: "text" as const, spans: [{ kind: "text" as const, text: "Think about x" }] },
            { id: uuid(), kind: "math" as const, latex: "y=x^2" },
          ],
          key: {
            kind: "expression" as const,
            expected: "x^2+y",
            variables: [
              { name: "x", domain: "real" as const, min: 1, max: 3, assumptions: ["positive" as const] },
              { name: "y", domain: "real" as const, assumptions: ["nonzero" as const] },
            ],
            angleUnit: "degrees" as const,
            exclusions: ["x=2"],
          },
        }
      : p,
  );
  return d;
}

test("editing a draft with Advanced settings in Simple and switching back keeps every Advanced field", () => {
  const before = advancedDraft();
  assert.ok(authoredDraftSchema.safeParse({ problemId: before.problemId, version: 1, ...draftPayload(before) }).success);
  const after = structuredClone(before);
  const first = allParts(after)[0].part;
  // Everything Simple lets the author change.
  after.content.title = "A new title";
  setIntro(after, [{ kind: "text", text: "New intro with " }, { kind: "math", latex: "y" }]);
  setQuestion(after, first.id, words("What is the new question?"));
  setSolutionSpans(after, first.id, words("A solution"));
  // The same answer typed again, and an equivalent one that keeps the same symbols.
  applyAnswer(after, first.id, readAnswer("x^2+y"), "x^2+y");
  applyAnswer(after, first.id, readAnswer("y+x^2"), "y+x^2");
  const key = privateFor(after, first.id).key;
  assert.equal(key?.kind, "expression");
  if (key?.kind === "expression") {
    assert.equal(key.angleUnit, "degrees");
    assert.deepEqual(key.exclusions, ["x=2"]);
    assert.deepEqual(key.variables, [
      { name: "x", domain: "real", min: 1, max: 3, assumptions: ["positive"] },
      { name: "y", domain: "real", assumptions: ["nonzero"] },
    ]);
  }
  // A number key in another section: new value keeps its tolerance.
  const second = allParts(after)[1].part;
  applyAnswer(after, second.id, readAnswer("5"), "5");
  assert.deepEqual(privateFor(after, second.id).key, { kind: "numeric", value: 5, units: "m", absTol: 0.5, relTol: 0.2 });
  // Put the Simple-edited values back and the two drafts must be identical.
  applyAnswer(after, second.id, readAnswer("4.9"), "4.9");
  after.content.title = before.content.title;
  after.content.context[0] = structuredClone(before.content.context[0]);
  first.blocks = structuredClone(before.content.sections[0].parts[0].blocks);
  const entry = after.privateParts.find((p) => p.partId === first.id)!;
  const original = before.privateParts.find((p) => p.partId === first.id)!;
  // Hints are not shown in Simple, so nothing touched them and nothing needs putting back.
  entry.solution = structuredClone(original.solution);
  after.privateParts = after.privateParts.map((p) => (p.partId === first.id ? { ...p, key: structuredClone(original.key) } : p));
  assert.deepEqual(after, before);
  // The rights stay as Advanced set them: Simple does not overwrite permission.
  setRights(after, true);
  assert.equal(after.content.provenance.kind, "authorized");
  assert.equal(after.content.provenance.source, "Permission email, 2 November");
});

test("changing the answer keeps limits for the symbols that stay, and drops only the symbol that left", () => {
  const d = advancedDraft();
  const first = allParts(d)[0].part;
  applyAnswer(d, first.id, readAnswer("x^2+z"), "x^2+z");
  const key = privateFor(d, first.id).key;
  assert.equal(key?.kind === "expression" && key.variables[0].name, "x");
  if (key?.kind === "expression") {
    assert.deepEqual(key.variables[0], { name: "x", domain: "real", min: 1, max: 3, assumptions: ["positive"] });
    assert.deepEqual(key.variables[1], { name: "z", domain: "real", assumptions: [] });
    assert.equal(key.angleUnit, "degrees");
  }
});

test("an unreadable answer changes nothing in the saved key", () => {
  const d = easyDraft("m a");
  const id = allParts(d)[0].part.id;
  const before = structuredClone(d);
  applyAnswer(d, id, readAnswer("m a +"), "m a +");
  assert.deepEqual(d, before);
  assert.equal(answerText(privateFor(d, id).key), "m a");
});

// ---------------------------------------------------------------------------------------------------------------
// Test an answer gives what the student route gives
// ---------------------------------------------------------------------------------------------------------------

type Draft = EditorDraft;
async function studentResult(d: Draft, partId: string, answer: unknown) {
  const { createAuthoredGrader } = await import("../lib/authored-grading");
  const entry = privateFor(d, partId);
  const mode = allParts(d).find((r) => r.part.id === partId)!.part.answerMode;
  const revisionId = uuid();
  const pool = {
    query: async () => ({
      rows: [{ schema_version: 1, answer_mode: mode, private_mode: mode, private_part_id: partId, key: entry.key }],
    }),
  };
  const grade = createAuthoredGrader({ pool: pool as never, user: async () => ({ id: "author", emailVerified: true }) });
  return grade({ problemId: d.problemId, revisionId, partId, answer });
}

test("Test an answer matches the student route for expression answers", async () => {
  const d = easyDraft("\\frac{1}{2}mv^{2}");
  const partId = allParts(d)[0].part.id;
  const attempts = [
    "\\frac{1}{2}mv^2",
    "0.5 m v^2",
    "m v^2 / 2",
    "m v^2",
    "\\frac{1}{2}mv",
    "x",
    "m v^2 +",
    "2 m v^2",
    "v^2 m / 2",
    "\\frac{m v^{2}}{2}",
  ];
  for (const text of attempts) {
    const mine = testAnswer({ key: privateFor(d, partId).key, seed: `${d.problemId}:${partId}`, text, units: "" });
    const theirs = await studentResult(d, partId, { kind: "expression", expression: text });
    assert.equal(mine.kind, "checked", text);
    if (mine.kind === "checked") {
      assert.equal(mine.verdict, theirs.status, `verdict for ${JSON.stringify(text)}`);
      if (mine.verdict === "correct" || mine.verdict === "incorrect") assert.equal(mine.reason, theirs.reason, text);
    }
  }
});

test("Test an answer matches the student route for number answers, on and around the tolerance", async () => {
  const d = easyDraft("9.8", "m/s^2");
  const partId = allParts(d)[0].part.id;
  const key = privateFor(d, partId).key;
  const cases: [string, string][] = [
    ["9.8", "m/s^2"],
    ["9.85", "m/s^2"],
    ["9.898", "m/s^2"],
    ["9.898000000000001", "m/s^2"],
    ["9.9", "m/s^2"],
    ["9.702", "m/s^2"],
    ["10", "m/s^2"],
    ["-9.8", "m/s^2"],
    ["9.8", "m"],
    ["9.8", ""],
    ["9.8", "furlong"],
    ["9.8e0", "m/s^2"],
    ["98e-1", "m/s^2"],
  ];
  for (const [text, units] of cases) {
    const mine = testAnswer({ key, seed: "x", text, units });
    assert.equal(mine.kind, "checked", text);
    const theirs = await studentResult(d, partId, { kind: "numeric", value: Number(text), units });
    if (mine.kind === "checked") {
      assert.equal(mine.verdict, theirs.status, `${text} ${units}`);
      assert.equal(mine.reason, theirs.reason, `${text} ${units}`);
    }
  }
  // Random values around the key, against a key with absolute and relative tolerance.
  const numeric = { kind: "numeric" as const, value: 3.7, units: "m", absTol: 0.02, relTol: 0.015 };
  const d2 = easyDraft("3.7", "m");
  const part2 = allParts(d2)[0].part.id;
  d2.privateParts = d2.privateParts.map((p) => (p.partId === part2 ? { ...p, key: numeric } : p));
  let seed = 12345;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 150; i++) {
    const value = Number((3.7 + (random() - 0.5) * 0.3).toFixed(4));
    const mine = testAnswer({ key: numeric, seed: "x", text: String(value), units: "m" });
    const theirs = await studentResult(d2, part2, { kind: "numeric", value, units: "m" });
    assert.equal(mine.kind === "checked" && mine.verdict, theirs.status, String(value));
  }
});

test("Test an answer and the student route agree on every unit spelling in the table", async () => {
  const { ACCEPTED, REJECTED, UNREAD } = await import("../lib/numeric-units.cases");
  const pairs: [string, string][] = [
    ...ACCEPTED,
    ...ACCEPTED.map(([k, s]): [string, string] => [s, k]),
    ...REJECTED.map(([k, s]): [string, string] => [k, s]),
    ...UNREAD.flatMap(([label]): [string, string][] => [[label, label], ["m", label], [label, "m"]]),
  ];
  const d = easyDraft("2", "m");
  const partId = allParts(d)[0].part.id;
  for (const [keyUnits, units] of pairs) {
    const key = { kind: "numeric" as const, value: 2, units: keyUnits, absTol: 0, relTol: 0 };
    d.privateParts = d.privateParts.map((p) => (p.partId === partId ? { ...p, key } : p));
    for (const text of ["2", "3"]) {
      const mine = testAnswer({ key, seed: "x", text, units });
      const theirs = await studentResult(d, partId, { kind: "numeric", value: Number(text), units });
      assert.equal(mine.kind, "checked", `${keyUnits} | ${units}`);
      if (mine.kind === "checked") {
        assert.equal(mine.verdict, theirs.status, `${text} ${JSON.stringify(units)} for ${JSON.stringify(keyUnits)}`);
        assert.equal(mine.reason, theirs.reason, `${text} ${JSON.stringify(units)} for ${JSON.stringify(keyUnits)}`);
      }
    }
  }
});

test("a text answer the student form refuses is refused here too, with a message", () => {
  const d = easyDraft("9.8", "m");
  const key = privateFor(d, allParts(d)[0].part.id).key;
  const result = testAnswer({ key, seed: "x", text: "abc", units: "m" });
  assert.equal(result.kind, "unreadable");
  assert.deepEqual(testAnswer({ key, seed: "x", text: "", units: "" }).kind, "none");
  assert.equal(testAnswer({ key: { kind: "manual" }, seed: "x", text: "1", units: "" }).kind, "none");
});

test("the unit list is the one the student checker knows", async () => {
  const { evaluateNumericAnswer } = await import("../lib/authored-numeric-grading");
  const key = (units: string) => ({ kind: "numeric", value: 1, units, absTol: 0, relTol: 0 });
  for (const unit of UNITS) {
    assert.ok(knownUnit(unit), unit);
    assert.equal(evaluateNumericAnswer({ kind: "numeric", value: 1, units: unit }, key(unit)).status, "correct", unit);
  }
  for (const unit of ["furlong", "eV", "Pa·s", "m/s^3", "N/m", "kg m/s", "metres", "J/K", "deg"]) {
    assert.equal(knownUnit(unit), false, unit);
    // A custom unit: the author's label is accepted and any other is not, the same in Studio and on the server.
    assert.equal(evaluateNumericAnswer({ kind: "numeric", value: 1, units: unit }, key(unit)).status, "correct", unit);
    assert.equal(evaluateNumericAnswer({ kind: "numeric", value: 1, units: "m" }, key(unit)).reason, "units-mismatch", unit);
    assert.equal(evaluateNumericAnswer({ kind: "numeric", value: 1, units: unit }, key("m")).reason, "units-unsupported", unit);
  }
  assert.ok(knownUnit("1") && knownUnit(""));
});

test("Studio's Test an answer uses the student page's words for every result it can get", () => {
  // The stored statuses are the same four. Their words come from lib/authored-feedback.ts, as on the student page.
  const stored = studentGradeSchema.options.map((option) => option.shape.status.value);
  assert.deepEqual(Object.keys(verdictLabel).sort(), [...stored].sort());
  assert.deepEqual(verdictLabel, { correct: "Correct", incorrect: "Not correct", "needs-review": "Could not be decided", ungraded: "Check this one yourself" });
  const checked = (verdict: Verdict, reason: string) => describeTestResult({ kind: "checked", verdict, reason });
  const sentence = (label: string, rest = "") => ({ label, text: `A student who types this sees ${label}.${rest}` });
  assert.deepEqual(checked("correct", "within-tolerance"), sentence("Correct"));
  assert.deepEqual(checked("correct", "symbolic-equivalent"), sentence("Correct"));
  assert.deepEqual(checked("incorrect", "outside-tolerance"), sentence("Not correct", " It is outside the allowed tolerance."));
  assert.deepEqual(checked("incorrect", "symbolic-counterexample"), sentence("Not correct", " It disagrees with your answer for some test values."));
  assert.deepEqual(checked("needs-review", "units-mismatch"), sentence("Could not be decided", " The unit is not the one in your answer."));
  assert.deepEqual(checked("needs-review", "units-unsupported"), sentence("Could not be decided", " The checker does not know this unit."));
  assert.deepEqual(checked("needs-review", "symbolic-unsupported"), sentence("Could not be decided", " The checker could not read it, or it uses a symbol the problem does not have."));
  assert.deepEqual(checked("needs-review", "time-limit"), sentence("Could not be decided", " The check took too long, so nothing was marked. Try a shorter form of the answer."));
  assert.deepEqual(checked("needs-review", "few-valid-sets"), sentence("Could not be decided", " We couldn't check this one automatically. Compare your answer with the worked solution."));
  assert.deepEqual(checked("needs-review", "key-unreadable"), sentence("Could not be decided", " This part cannot be checked automatically. Compare your answer with the worked solution."));
  assert.deepEqual(checked("needs-review", "other"), sentence("Could not be decided"));
  assert.deepEqual(checked("ungraded", "manual"), { label: "Check this one yourself", text: "This part is not checked automatically." });
  // An answer the reader refuses gets the student's label and message, not the reader's own error.
  assert.deepEqual(describeTestResult({ kind: "unreadable", message: "Enter a number." }), { label: "Could not read this answer", text: "Check the symbols, brackets and units, then try again." });
  // The author only states keep their own text and have no student result.
  assert.equal(describeTestResult({ kind: "none", message: "Type an answer to see what the checker says." }), null);
  // Every result the Studio produces is the mapper's own label for the same status.
  for (const [verdict, status] of [["correct", "correct"], ["incorrect", "incorrect"], ["needs-review", "inconclusive"], ["ungraded", "self-review"]] as const)
    assert.equal(verdictLabel[verdict], describePartResult(status).label);
});

test("every result the Studio gives for a real answer reads as the student's words", () => {
  const d = easyDraft("9.8", "m");
  const key = privateFor(d, allParts(d)[0].part.id).key;
  const words = (text: string, units: string) => describeTestResult(testAnswer({ key, seed: "x", text, units }));
  assert.equal(words("9.8", "m")?.label, "Correct");
  assert.equal(words("1", "m")?.label, "Not correct");
  assert.equal(words("9.8", "s")?.label, "Could not be decided");
  assert.equal(words("abc", "m")?.label, "Could not read this answer");
});

test("Studio's Test an answer does not go back to its own result strings", () => {
  const model = readFileSync(new URL("../components/authoring/simple-model.ts", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../components/authoring/simple-editor.tsx", import.meta.url), "utf8");
  // The words come from the shared mapper and message helpers.
  assert.ok(model.includes('from "@/lib/authored-feedback"') && model.includes("describeAuthoredResult"));
  assert.ok(model.includes('from "@/lib/solve-feedback"') && model.includes("resultMessage"));
  assert.ok(editor.includes("describeTestResult(result)"), "the preview prints the mapped result");
  assert.ok(editor.includes("<strong>{shown.label}.</strong> {shown.text}"), "the preview prints the mapped label and sentence as they are");
  // None of the old Studio words, and no label written by hand, appears in either file.
  for (const source of [model, editor])
    for (const old of ["sees Incorrect", "sees Needs review", "sees Correct", "sees Ungraded", '"Needs review"', '"Incorrect"', '"Ungraded"'])
      assert.ok(!source.includes(old), `Studio source has its own string ${old}`);
});

test("Studio's Final Answer refuses a bare log, so a new key is explicit, and accepts ln and log10", () => {
  const read = (text: string) => readAnswer(text);
  const bare = read("log(x)");
  assert.equal(bare.kind, "error");
  assert.equal((bare as { message: string }).message, "Write ln for the natural log, or log₁₀ for base 10.");
  assert.equal(read("ln(x)").kind, "expression");
  assert.equal(read(String.raw`\log_{10}(x)`).kind, "expression");
  assert.equal(read("log10(x)").kind, "expression");
});

test("the worked solution is required in Simple, and only in Simple", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  assert.deepEqual(simpleIssues(d), []);
  setSolutionSpans(d, id, words("   "));
  assert.deepEqual(simpleIssues(d).map((i) => [i.field, i.message]), [[`solution:${id}`, "Add the worked solution, or upload a solution PDF."]]);
  // The saved draft is still valid: Advanced and older problems publish without a solution.
  const payload = { problemId: d.problemId, version: d.version, ...draftPayload(d) };
  assert.ok(authoredDraftSchema.safeParse(payload).success);
});

test("an uploaded solution PDF counts as the worked solution on every part, and removing it asks again", () => {
  const d = easyDraft("9.8", "m/s^2");
  addPart(d);
  const ids = allParts(d).map(({ part }) => part.id);
  for (const id of ids) setSolutionSpans(d, id, words(""));
  const asked = () => simpleIssues(d).filter((i) => i.message === "Add the worked solution, or upload a solution PDF.").map((i) => i.field);
  assert.deepEqual(asked(), ids.map((id) => `solution:${id}`));
  assert.equal(hasSolutionPdf(d), false);
  // A statement PDF is not a worked solution.
  d.content.attachments.push({ id: crypto.randomUUID(), purpose: "statement-pdf" });
  assert.deepEqual(asked(), ids.map((id) => `solution:${id}`));
  const pdfId = crypto.randomUUID();
  d.content.attachments.push({ id: pdfId, purpose: "solution-pdf" });
  assert.equal(hasSolutionPdf(d), true);
  assert.deepEqual(asked(), []);
  // Typed working can be combined with the PDF and is left as it is.
  setSolutionSpans(d, ids[0], words("Use energy."));
  assert.deepEqual(asked(), []);
  // The saved draft with only the PDF is valid, so Publish goes through.
  assert.ok(authoredDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(d) }).success);
  d.content.attachments = d.content.attachments.filter((a) => a.purpose !== "solution-pdf");
  assert.deepEqual(asked(), [`solution:${ids[1]}`]);
  assert.equal(JSON.stringify(privateFor(d, ids[0]).solution).includes("Use energy."), true);
});

test("Where's it from: I wrote it, or Adapted from with a source and its own rights tick", () => {
  const d = blank();
  assert.deepEqual(sourceState(d), { choice: "wrote", ticked: false });
  setRights(d, true);
  assert.deepEqual(d.content.provenance, { kind: "original", source: "", rightsDeclaration: RIGHTS_TEXT });
  // Switching clears the tick, so a rights claim never carries over.
  setSourceChoice(d, "adapted");
  assert.deepEqual(d.content.provenance, { kind: "authorized", source: "", rightsDeclaration: "" });
  assert.deepEqual(simpleIssues(d).filter((i) => i.field === "source" || i.field === "rights").map((i) => [i.field, i.message]), [
    ["source", "Say where it's from."],
    ["rights", "Tick the box to say you have permission to share it."],
  ]);
  setSourceText(d, "IPhO 2019, Problem 2");
  setRights(d, true);
  assert.deepEqual(d.content.provenance, { kind: "authorized", source: "IPhO 2019, Problem 2", rightsDeclaration: ADAPTED_RIGHTS_TEXT });
  assert.equal(simpleIssues(d).some((i) => i.field === "source" || i.field === "rights"), false);
  assert.deepEqual(sourceState(d), { choice: "adapted", ticked: true, source: "IPhO 2019, Problem 2" });
  // Back to I wrote it: the source goes, the tick goes.
  setSourceChoice(d, "wrote");
  assert.deepEqual(d.content.provenance, { kind: "original", source: "", rightsDeclaration: "" });
  // Rights wording of the author's own, saved before the rights became the tick only, is kept, not replaced by a tick.
  d.content.provenance = { kind: "authorized", source: "A textbook", rightsDeclaration: "The publisher allows it." };
  assert.deepEqual(sourceState(d), { choice: "advanced", adapted: true, source: "A textbook", wording: "The publisher allows it." });
  setSourceChoice(d, "wrote");
  setRights(d, true);
  assert.deepEqual(d.content.provenance, { kind: "authorized", source: "A textbook", rightsDeclaration: "The publisher allows it." });
  // Its source can still be changed, and an adapted problem still needs one.
  setSourceText(d, " ");
  assert.deepEqual(simpleIssues(d).filter((i) => i.field === "source" || i.field === "rights").map((i) => [i.field, i.message]), [["source", "Say where it's from."]]);
  setSourceText(d, "A textbook");
  // What Simple saves is a valid provenance for the server, which is unchanged.
  const adapted = easyDraft("9.8", "m/s^2");
  setSourceChoice(adapted, "adapted");
  setSourceText(adapted, "IPhO 2019, Problem 2");
  setRights(adapted, true);
  assert.deepEqual(simpleIssues(adapted), []);
  assert.ok(publishableDraftSchema.safeParse({ problemId: adapted.problemId, version: adapted.version, ...draftPayload(adapted) }).success);
});

test("saved rights wording still publishes as it is, and can only be swapped for the tick", () => {
  const d = easyDraft("9.8", "m/s^2");
  d.content.provenance = { kind: "original", source: "", rightsDeclaration: "Written by Bob for the school club." };
  const before = JSON.stringify(draftPayload(d));
  assert.equal(rightsState(d), "advanced");
  assert.deepEqual(simpleIssues(d), [], "it publishes as saved");
  assert.ok(publishableDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(d) }).success);
  // Reading it changes nothing, so the saved version is not touched by opening it.
  sourceState(d);
  rightsState(d);
  problemOptionsHaveContent(d);
  assert.equal(JSON.stringify(draftPayload(d)), before);
  assert.equal(problemOptionsHaveContent(d), false, "More options no longer holds the rights, so it does not open for them");
  // The swap keeps where it is from and leaves the tick to the author.
  replaceWordingWithTick(d);
  assert.deepEqual(d.content.provenance, { kind: "original", source: "", rightsDeclaration: "" });
  assert.equal(rightsState(d), "unticked");
  assert.deepEqual(simpleIssues(d).map((i) => i.field), ["rights"]);
  setRights(d, true);
  assert.equal(d.content.provenance.rightsDeclaration, RIGHTS_TEXT);
  const adapted = easyDraft("9.8", "m/s^2");
  adapted.content.provenance = { kind: "authorized", source: "Jeff's notes", rightsDeclaration: "Jeff said yes." };
  replaceWordingWithTick(adapted);
  assert.deepEqual(adapted.content.provenance, { kind: "authorized", source: "Jeff's notes", rightsDeclaration: "" });
  setRights(adapted, true);
  assert.equal(adapted.content.provenance.rightsDeclaration, ADAPTED_RIGHTS_TEXT);
  // A tick is not wording of the author's own, so the swap leaves it.
  replaceWordingWithTick(adapted);
  assert.equal(adapted.content.provenance.rightsDeclaration, ADAPTED_RIGHTS_TEXT);
});

test("every way the server's title and rights rule can fail is one of Simple's own fields", () => {
  const shapes = [
    { kind: "original", source: "", rightsDeclaration: "" },
    { kind: "original", source: "", rightsDeclaration: "   " },
    { kind: "original", source: "x", rightsDeclaration: "" },
    { kind: "authorized", source: "", rightsDeclaration: "" },
    { kind: "authorized", source: " ", rightsDeclaration: ADAPTED_RIGHTS_TEXT },
    { kind: "authorized", source: "", rightsDeclaration: RIGHTS_TEXT },
    { kind: "authorized", source: "", rightsDeclaration: "Jeff said yes." },
    { kind: "original", source: "", rightsDeclaration: ADAPTED_RIGHTS_TEXT },
  ] as const;
  for (const title of ["", " ", "Bob's Ramp"])
    for (const provenance of shapes) {
      const d = easyDraft("9.8", "m/s^2");
      d.content.title = title;
      d.content.provenance = { ...provenance };
      const server = !publishableDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(d) }).success;
      const own = simpleIssues(d).some((i) => ["title", "source", "rights"].includes(i.field));
      assert.equal(own, server, `${JSON.stringify(title)} ${JSON.stringify(provenance)}`);
    }
});

test("Studio keeps band presets and the complete exact-rating scale, and an empty box clears the rating", () => {
  const d = blank()
  assert.equal(difficultyRating(d), null)
  for (const rating of [...ratingBands.map((band) => band.middle), 0, 800, 801, 1800, 1801, 2600, 2601, 3201, 4000]) {
    assert.equal(setDifficulty(d, String(rating)), true)
    assert.equal(difficultyRating(d), rating)
    assert.equal(d.content.estimatedDifficulty, String(rating))
  }
  assert.equal(setDifficulty(d, ""), false)
  assert.equal(d.content.estimatedDifficulty, null)
})

test("estimated difficulty is a rating in the existing field, and an older label is kept until it is replaced", () => {
  const d = blank();
  assert.equal(difficultyRating(d), null);
  assert.equal(setDifficulty(d, "1850"), true);
  assert.equal(d.content.estimatedDifficulty, "1850");
  assert.equal(difficultyRating(d), 1850);
  assert.equal(setDifficulty(d, " 1,950 "), true);
  assert.equal(d.content.estimatedDifficulty, "1950");
  // Anything that is not a rating clears it, so Publish stays blocked until a valid one is typed.
  assert.equal(setDifficulty(d, "very hard"), false, "not saved");
  assert.equal(d.content.estimatedDifficulty, null);
  setDifficulty(d, "1950");
  assert.equal(setDifficulty(d, "4001"), false);
  assert.equal(d.content.estimatedDifficulty, null);
  assert.equal(setDifficulty(d, ""), false);
  assert.equal(d.content.estimatedDifficulty, null);
  d.content.estimatedDifficulty = "Hard";
  assert.equal(difficultyLabel(d), "Hard");
  d.content.estimatedDifficulty = "1850";
  assert.equal(difficultyLabel(d), "");
});

test("the main question can hold one image, and its alt text is required", () => {
  const d = easyDraft("9.8", "m/s^2");
  setIntro(d, words("Two carts roll on a track."));
  const media = uuid();
  addContextPicture(d, media);
  addContextPicture(d, uuid());
  assert.equal(d.content.context.filter((b) => b.kind === "image").length, 1);
  assert.equal(d.content.context[0].kind, "text");
  assert.equal(d.content.context[1].kind, "image");
  assert.deepEqual(simpleIssues(d).map((i) => i.field), ["picture:main"]);
  setContextPictureAlt(d, "Two carts on a track");
  assert.deepEqual(simpleIssues(d), []);
  assert.equal(contextPictureOf(d)?.mediaId, media);
  removeContextPicture(d);
  assert.equal(contextPictureOf(d), null);
  assert.equal(blocksSpans(d.content.context).length > 0, true, "the text stays");
});

test("a difficulty rating from 0 to 4,000 is required to publish, in Simple and in the server check", () => {
  const d = easyDraft("9.8", "m/s^2");
  const publishable = () => publishableDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(d) });
  assert.deepEqual(simpleIssues(d), []);
  assert.ok(publishable().success);
  for (const text of ["", "   ", "abc", "4001", "-5", "12.5"]) {
    setDifficulty(d, text);
    assert.deepEqual(simpleIssues(d).map((i) => i.field), ["difficulty"], text);
    assert.deepEqual(simpleIssues(d).map((i) => i.message), ["Add a difficulty rating from 0 to 4,000."], text);
    assert.equal(publishable().success, false, text);
  }
  for (const rating of [0, 1, 2100, 4000]) {
    setDifficulty(d, String(rating));
    assert.deepEqual(simpleIssues(d), [], String(rating));
    assert.ok(publishable().success, String(rating));
  }
  // An older free-text label is not a rating, so it needs a number before the next publish.
  d.content.estimatedDifficulty = "Hard";
  assert.deepEqual(simpleIssues(d).map((i) => i.field), ["difficulty"]);
});

test("PDF mode has the same answer rules as the steps: a new part asks for its answer until one is typed or hand-grading is picked", () => {
  const d: EditorDraft = { ...structuredClone(newProblem()), problemId: crypto.randomUUID(), version: 1, state: "draft", slug: "" };
  ensureSimpleShape(d); d.content.title = "Moving Cart"; setDifficulty(d, "1200"); setRights(d, true);
  d.content.attachments = [{ id: crypto.randomUUID(), purpose: "statement-pdf" }];
  const id = allParts(d)[0].part.id;
  assert.deepEqual(simpleIssues(d, {}, true), [{ field: `answer:${id}`, message: "Add the final answer." }]);
  applyAnswer(d, id, readAnswer("v t"), "v t");
  assert.equal(privateFor(d, id).key?.kind, "expression");
  assert.deepEqual(simpleIssues(d, {}, true), [], "an expression typed in PDF mode is a complete answer");
  assert.deepEqual(simpleIssues(d, { [id]: "v+" }, true).map((i) => i.field), [`answer:${id}`], "an unreadable one blocks, as in the steps");
  setSimpleAnswerMode(d, id, "manual");
  assert.deepEqual(simpleIssues(d, {}, true, new Set([id])), [], "hand-grading the author picked publishes without an answer");
  // A statement PDF counts as the statement, as on the server, so no question text is asked for.
  assert.equal(simpleIssues(d).some(i => i.field.startsWith("question:")), false);
  d.privateParts[0].key = null; assert.equal(simpleIssues(d, {}, true).some(i => i.field.startsWith("answer:")), true);
  d.content.attachments = []; assert.equal(simpleIssues(d, {}, true).some(i => i.field === "statement"), true);
  assert.equal(simpleIssues(d).some(i => i.field.startsWith("question:")), true);
});


test("Simple PDF image editing preserves interleaved text, equations, IDs and private keys", () => {
  const draft = blank(), part = allParts(draft)[0].part;
  const image = (alt: string) => ({id:uuid(),kind:"image" as const,mediaId:uuid(),alt,caption:""});
  const a=image("First"), b=image("Second"), c=image("New");
  const text={id:uuid(),kind:"text" as const,spans:words("Explanation for second image")};
  const equation={id:uuid(),kind:"math" as const,latex:"F=ma"};
  part.blocks=[a,text,b,equation];
  const privateBefore=structuredClone(draft.privateParts), partId=part.id;
  replacePartImages(draft,partId,[{...b,alt:"Updated"}]);
  assert.deepEqual(part.blocks,[text,{...b,alt:"Updated"},equation]);
  replacePartImages(draft,partId,[{...b,alt:"Updated"},c]);
  assert.deepEqual(part.blocks,[text,{...b,alt:"Updated"},equation,c]);
  replacePartImages(draft,partId,[c,b]);
  assert.deepEqual(part.blocks,[text,c,equation,b]);
  assert.equal(part.id,partId);
  assert.deepEqual(draft.privateParts,privateBefore);
});

// ---------------------------------------------------------------------------------------------------------------
// S3b: Simple publish checks match the server, and More options
// ---------------------------------------------------------------------------------------------------------------
const withState = (d: EditorDraft, state: EditorDraft["state"]): EditorDraft => ({ ...d, state });
const fieldsOf = (d: EditorDraft) => simpleIssues(d).map((i) => i.field);
const serverAccepts = (d: EditorDraft) => publishableDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).success;
const textBlock = (text: string) => ({ id: uuid(), kind: "text" as const, spans: [{ kind: "text" as const, text }] });

test("a worked solution is asked for on a problem never published, and not on an older one", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  d.privateParts.find((p) => p.partId === id)!.solution = [];
  assert.deepEqual(fieldsOf(withState(d, "draft")), [`solution:${id}`]);
  for (const state of ["published", "archived"] as const) assert.deepEqual(fieldsOf(withState(d, state)), [], state);
  assert.equal(serverAccepts(d), true, "the server publishes it without a solution");
});

test("a hand-graded part publishes without a final answer, and an empty numeric key still needs one", () => {
  const d = easyDraft("9.8");
  const id = allParts(d)[0].part.id;
  applyAnswer(d, id, readAnswer(""), "");
  // A cleared box goes back to the default: an expression with no answer yet, never hand-grading.
  assert.equal(privateFor(d, id).key, null);
  assert.equal(allParts(d)[0].part.answerMode, "expression");
  assert.deepEqual(fieldsOf(d), [`answer:${id}`]);
  assert.deepEqual(simpleIssues(d, {}, false, new Set([id])).map((i) => i.field), [`answer:${id}`], "a stale mark does not hand-grade an expression part");
  assert.equal(serverAccepts(d), false, "the server asks for it too");
  // Only picking hand-grading does.
  setSimpleAnswerMode(d, id, "manual");
  assert.deepEqual(simpleIssues(d, {}, false, new Set([id])), []);
  assert.deepEqual(fieldsOf(withState(d, "published")), [`answer:${id}`], "an unmarked manual key still asks");
  assert.equal(isHandGraded(d, id), false);
  assert.equal(isHandGraded(d, id, new Set([id])), true);
  assert.equal(isHandGraded(withState(d, "archived"), id), false);
  assert.equal(serverAccepts(d), true);
  assert.deepEqual(simpleIssues(d, { [id]: "x+" }, false, new Set([id])).map((i) => i.field), [`answer:${id}`], "an unreadable typed answer still blocks");
  setPartAnswerMode(d, id, "numeric");
  assert.deepEqual(fieldsOf(d), [`answer:${id}`]);
  assert.equal(serverAccepts(d), false);
});

test("the difficulty rating is asked for on every problem, because the server asks for it", () => {
  const d = easyDraft("9.8");
  d.content.estimatedDifficulty = null;
  for (const state of ["draft", "published", "archived"] as const) assert.equal(fieldsOf(withState(d, state)).includes("difficulty"), true, state);
  assert.equal(serverAccepts(d), false);
});

test("an older problem with sections and hints raises nothing Simple cannot explain", () => {
  const d = easyDraft("9.8", "m/s^2");
  const extra = uuid();
  d.content.sections.push({ id: uuid(), title: "More", blocks: [textBlock("Context")], parts: [{ id: extra, label: "1", blocks: [textBlock("Second question")], answerMode: "manual" }] });
  d.privateParts.push({ partId: extra, key: { kind: "manual" }, hints: [textBlock("A hint")], solution: [] });
  assert.deepEqual(fieldsOf(withState(d, "published")), [`answer:${extra}`], "a part nobody chose to hand-grade in this browser asks again");
  assert.deepEqual(simpleIssues(withState(d, "published"), {}, false, new Set([extra])), []);
  assert.deepEqual(fieldsOf(withState(d, "draft")), [`solution:${extra}`, `answer:${extra}`], "a part nobody chose to hand-grade still needs its answer");
  assert.equal(serverAccepts(d), true);
});

test("one statement anywhere is enough, as on the server", () => {
  const d = blank();
  addPart(d);
  const [a, b] = allParts(d).map((r) => r.part.id);
  assert.deepEqual(fieldsOf(d).filter((f) => f.startsWith("question:")), [`question:${a}`]);
  setQuestion(d, b, words("Find the speed."));
  assert.deepEqual(fieldsOf(d).filter((f) => f.startsWith("question:")), []);
});

test("the answer box owns what it can read, and More options holds the rest", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  const entry = () => privateFor(d, id);
  assert.equal(boxOwnsAnswer({ ...entry(), key: null }), true);
  assert.equal(boxOwnsAnswer({ ...entry(), key: { kind: "manual" } }), true);
  assert.equal(boxOwnsAnswer(entry()), true);
  assert.equal(boxOwnsAnswer({ ...entry(), key: { kind: "expression", expected: "x+1", variables: [], angleUnit: "radians", exclusions: [] } }), true);
  assert.equal(boxOwnsAnswer({ ...entry(), key: { kind: "expression", expected: "log(x)", variables: [], angleUnit: "radians", exclusions: [] } }), false, "a bare log is no longer read, so it is fixed in More options");
});

test("More options starts open only when it holds more than the defaults", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  const entry = () => d.privateParts.find((p) => p.partId === id)!;
  assert.equal(partNeedsOptions(d, id), false);
  entry().hints = [textBlock("Try energy")];
  assert.equal(partNeedsOptions(d, id), true);
  entry().hints = [];
  entry().key = { ...(entry().key as { kind: "numeric"; value: number; units: string; absTol: number; relTol: number }), absTol: 0.5 };
  assert.equal(partNeedsOptions(d, id), true);
  entry().key = { kind: "expression", expected: "x+1", variables: [{ name: "x", domain: "real", assumptions: [] }], angleUnit: "radians", exclusions: [] };
  assert.equal(partNeedsOptions(d, id), false);
  entry().key = { kind: "expression", expected: "x+1", variables: [{ name: "x", domain: "real", assumptions: ["positive"] }], angleUnit: "radians", exclusions: [] };
  assert.equal(partNeedsOptions(d, id), true);
  entry().key = { kind: "expression", expected: "x+1", variables: [], angleUnit: "degrees", exclusions: [] };
  assert.equal(partNeedsOptions(d, id), true);
});

test("a part moves up and down inside its section", () => {
  const d = blank();
  addPart(d);
  addPart(d);
  const ids = () => allParts(d).map((r) => r.part.id);
  const [a, b, c] = ids();
  movePart(d, c, -1);
  assert.deepEqual(ids(), [a, c, b]);
  movePart(d, a, -1);
  assert.deepEqual(ids(), [a, c, b], "the first part stays first");
  movePart(d, b, 1);
  assert.deepEqual(ids(), [a, c, b], "the last part stays last");
});

// ---------------------------------------------------------------------------------------------------------------
// Sub-parts: a(i), a(ii) directly after a, grouped by label only
// ---------------------------------------------------------------------------------------------------------------

const labels = (d: EditorDraft) => allParts(d).map((r) => r.part.label);
const idOf = (d: EditorDraft, label: string) => allParts(d).find((r) => r.part.label === label)!.part.id;

test("subPartOf reads a parent letter and a roman numeral directly after it", () => {
  assert.deepEqual(subPartOf("a(i)"), { parent: "a", n: 1 });
  assert.deepEqual(subPartOf("b(iv)"), { parent: "b", n: 4 });
  assert.deepEqual(subPartOf("a2(xix)"), { parent: "a2", n: 19 });
  for (const label of ["a", "a (i)", "a(iiii)", "a(I)", "(i)", "a(i) more", "a(vx)", ""]) assert.equal(subPartOf(label), null, label);
});

test("a sub-part goes after the parent's last sub-part, and Add part skips the sub-parts", () => {
  const d = blank();
  addPart(d);
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  assert.deepEqual(labels(d), ["a", "a(i)", "a(ii)", "b"]);
  addSubPart(d, idOf(d, "b"));
  addSubPart(d, idOf(d, "a"));
  assert.deepEqual(labels(d), ["a", "a(i)", "a(ii)", "a(iii)", "b", "b(i)"]);
  assert.equal(nextTopLetter(d), "c");
  addPart(d);
  assert.deepEqual(labels(d).slice(-1), ["c"]);
  assert.equal(addSubPart(d, idOf(d, "a(i)")), null, "a sub-part has no sub-parts");
  assert.ok(allParts(d).every((r) => d.privateParts.some((p) => p.partId === r.part.id)), "each new part has its private entry");
  assert.ok(draftPayload(d), "the stored shape is unchanged");
});

test("a parent moves with its sub-parts, and a sub-part stays in its group", () => {
  const d = blank();
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  addPart(d);
  addSubPart(d, idOf(d, "b"));
  movePart(d, idOf(d, "b"), -1);
  assert.deepEqual(labels(d), ["b", "b(i)", "a", "a(i)", "a(ii)"]);
  assert.equal(canMovePart(d, idOf(d, "b"), -1), false);
  assert.equal(canMovePart(d, idOf(d, "a"), 1), false);
  movePart(d, idOf(d, "a(ii)"), -1);
  assert.deepEqual(labels(d), ["b", "b(i)", "a", "a(ii)", "a(i)"]);
  assert.equal(canMovePart(d, idOf(d, "a(ii)"), -1), false, "a sub-part cannot pass its parent");
  assert.equal(canMovePart(d, idOf(d, "a(i)"), 1), false);
  assert.equal(canMovePart(d, idOf(d, "b(i)"), 1), false, "a sub-part cannot leave its group");
  movePart(d, idOf(d, "a"), -1);
  assert.deepEqual(labels(d), ["a", "a(ii)", "a(i)", "b", "b(i)"]);
});

test("removing a parent removes its sub-parts and their answers, and nothing else", () => {
  const d = blank();
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  addPart(d);
  const b = idOf(d, "b");
  assert.equal(groupOf(d, idOf(d, "a")).length, 3);
  removePart(d, idOf(d, "a"));
  assert.deepEqual(labels(d), ["b"]);
  assert.deepEqual(d.privateParts.map((p) => p.partId), [b]);
  addSubPart(d, b);
  removePart(d, idOf(d, "b(i)"));
  assert.deepEqual(labels(d), ["b"], "a sub-part goes alone");
});

test("no sub-part is added at the 50 part cap", () => {
  const d = blank();
  for (let i = 0; i < 48; i++) addPart(d);
  assert.ok(addSubPart(d, idOf(d, "a")));
  assert.equal(allParts(d).length, 50);
  assert.equal(addSubPart(d, idOf(d, "a")), null);
  assert.equal(allParts(d).length, 50);
});

test("an edited label leaves its group", () => {
  const d = blank();
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  addPart(d);
  allParts(d)[1].part.label = "Bonus";
  assert.deepEqual(groupOf(d, idOf(d, "a")).length, 1, "the group stops at the renamed part");
  movePart(d, idOf(d, "a"), 1);
  assert.deepEqual(labels(d), ["Bonus", "a", "a(ii)", "b"], "a moves alone past Bonus");
  assert.equal(groupOf(d, idOf(d, "a")).length, 2, "a(ii) is directly after a again, so it is back in the group");
  assert.equal(nextTopLetter(d), "c");
  removePart(d, idOf(d, "Bonus"));
  assert.deepEqual(labels(d), ["a", "a(ii)", "b"]);
});

test("nextSubLabel skips a label used anywhere, after a renamed sub-part split the group", () => {
  const d = blank();
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  allParts(d)[1].part.label = "Bonus";
  assert.equal(nextSubLabel(d, idOf(d, "a")), "a(i)", "a(i) is free again");
  addSubPart(d, idOf(d, "a"));
  assert.equal(nextSubLabel(d, idOf(d, "a")), "a(iii)", "a(ii) is still used further down, so it is skipped");
  addSubPart(d, idOf(d, "a"));
  assert.deepEqual(labels(d), ["a", "a(i)", "a(iii)", "Bonus", "a(ii)"]);
  assert.equal(new Set(labels(d)).size, labels(d).length, "no label twice");
});

test("nextTopLetter counts bracketed and capital letters as used", () => {
  const withLabels = (...names: string[]) => {
    const d = blank();
    for (let i = 1; i < names.length; i++) addPart(d);
    allParts(d).forEach((r, i) => (r.part.label = names[i]));
    return d;
  };
  assert.equal(nextTopLetter(withLabels("(a)", "(b)")), "c");
  assert.equal(nextTopLetter(withLabels("A", "B")), "c");
  assert.equal(nextTopLetter(withLabels("[a]", "B", "Bonus")), "c", "a mixed set");
  assert.equal(nextTopLetter(withLabels("(A)", "c")), "d", "the letter after the last one in use");
  assert.equal(nextTopLetter(withLabels("Bonus", "Extra")), "c", "no plain letter, so it counts the parts");
  assert.equal(nextTopLetter(withLabels("Bonus", "(C)")), "d", "the letter after the last one in use");
  assert.equal(nextTopLetter(withLabels("Bonus", "Extra", "(c)")), "d", "a used label in another spelling is skipped");
  for (const names of [["(a)", "(b)"], ["A", "B"], ["[a]", "B", "Bonus"], ["Bonus", "Extra", "(C)"], ["x", "(A)", "Y"]]) {
    const d = withLabels(...names);
    const next = nextTopLetter(d);
    assert.ok(!names.some((n) => n.replace(/[()[\]]/g, "").toLowerCase() === next), `${names.join(", ")} gives ${next}, which is not in use`);
  }
});

test("a lone parent with sub-parts cannot be removed, and its sub-parts can", () => {
  const d = blank();
  addSubPart(d, idOf(d, "a"));
  addSubPart(d, idOf(d, "a"));
  assert.equal(canRemovePart(d, idOf(d, "a")), false, "it would leave no part");
  assert.equal(canRemovePart(d, idOf(d, "a(i)")), true);
  assert.equal(canRemovePart(d, idOf(d, "a(ii)")), true);
  addPart(d);
  assert.equal(canRemovePart(d, idOf(d, "a")), true, "with b left it can go");
  assert.equal(canRemovePart(d, idOf(d, "b")), true);
});

test("edits made through More options keep the key, hints and solution in privateParts and out of the public content", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  // The same changes the answer panel makes: a new key, tolerances, a hint and a different answer type.
  setPartAnswerMode(d, id, "expression");
  const entry = { ...privateFor(d, id) };
  entry.key = { kind: "expression", expected: "SECRETEXPR+1", variables: [{ name: "x", domain: "real", assumptions: ["positive"] }], angleUnit: "degrees", exclusions: ["x=0"] };
  entry.hints = [textBlock("SECRETHINT")];
  entry.solution = [textBlock("SECRETSOLUTION")];
  d.privateParts = [...d.privateParts.filter((p) => p.partId !== id), entry];
  const content = JSON.stringify(d.content);
  const privatePart = JSON.stringify(d.privateParts);
  for (const secret of ["SECRETEXPR", "SECRETHINT", "SECRETSOLUTION"]) {
    assert.equal(content.includes(secret), false, `${secret} is not in content`);
    assert.equal(privatePart.includes(secret), true, `${secret} is in privateParts`);
  }
  const pub = JSON.stringify(publicAuthoredContent(authoredDocumentSchema.parse(d.content)));
  for (const secret of ["SECRETEXPR", "SECRETHINT", "SECRETSOLUTION", "degrees", "exclusions"]) assert.equal(pub.includes(secret), false, `${secret} is not public`);
  assert.equal(d.privateParts.length, 1);
});

// ---------------------------------------------------------------------------------------------------------------
// S3b fixes
// ---------------------------------------------------------------------------------------------------------------
const answerMessage = (d: EditorDraft, id: string, marked: ReadonlySet<string> = new Set()) =>
  simpleIssues(d, {}, false, marked).find((i) => i.field === `answer:${id}`)?.message;

test("on a published problem a new part and a cleared answer ask for the final answer until the author marks them", () => {
  const d = withState(easyDraft("9.8", "m/s^2"), "published");
  const first = allParts(d)[0].part.id;
  addPart(d);
  const added = allParts(d)[1].part.id;
  setQuestion(d, added, words("Find the time."));
  assert.equal(answerMessage(d, added), "Add the final answer.", "a new part is not hand-graded by itself");
  applyAnswer(d, first, readAnswer(""), "");
  assert.equal(answerMessage(d, first), "Add the final answer.", "a cleared box is not hand-graded by itself");
  assert.equal(boxOwnsAnswer(privateFor(d, first)), true, "a cleared box keeps the box");
  assert.equal(serverAccepts(d), false, "both have no answer yet, so the server asks too");
  const marked = new Set([first, added]);
  for (const id of marked) setSimpleAnswerMode(d, id, "manual");
  assert.deepEqual(simpleIssues(d, {}, false, marked), []);
  assert.equal(serverAccepts(d), true);
});

test("picking Numeric in More options gives the same tolerances as typing a number in the box", () => {
  const d = easyDraft("x");
  const id = allParts(d)[0].part.id;
  setSimpleAnswerMode(d, id, "manual");
  setSimpleAnswerMode(d, id, "numeric");
  applyAnswer(d, id, readAnswer("3e8"), "3e8");
  const key = privateFor(d, id).key as Extract<NonNullable<EditorDraft["privateParts"][number]["key"]>, { kind: "numeric" }>;
  const typed = easyDraft("3e8").privateParts[0].key as typeof key;
  assert.deepEqual({ absTol: key.absTol, relTol: key.relTol }, { absTol: typed.absTol, relTol: typed.relTol });
  assert.deepEqual({ absTol: key.absTol, relTol: key.relTol }, { absTol: 1e-9, relTol: 0.01 });
  assert.equal(checkNumberLikeStudent({ value: 3.02e8, units: "" }, key).status, "correct", "one percent, not plus or minus 0.01");
  assert.equal(partNeedsOptions(d, id), false);
});

test("an expression picked in More options stays with the box while it is typed", () => {
  const d = easyDraft("9.8");
  const id = allParts(d)[0].part.id;
  setSimpleAnswerMode(d, id, "expression");
  assert.equal(boxOwnsAnswer(privateFor(d, id)), true, "an empty expression belongs to the box");
  assert.equal(answerMessage(d, id), "Add the final answer.");
  for (const text of ["x", "x+", "x+1", "x+1)", "x+10"]) {
    applyAnswer(d, id, readAnswer(text), text);
    assert.equal(boxOwnsAnswer(privateFor(d, id)), true, text);
  }
  assert.deepEqual(simpleIssues(d), []);
});

test("a saved key the box cannot read passes when the server schema accepts it", () => {
  const d = easyDraft("9.8");
  const id = allParts(d)[0].part.id;
  setPartAnswerMode(d, id, "expression");
  privateFor(d, id).key = { kind: "expression", expected: "log(x)", variables: [{ name: "x", domain: "real", assumptions: [] }], angleUnit: "radians", exclusions: [] };
  assert.equal(boxOwnsAnswer(privateFor(d, id)), false);
  assert.deepEqual(simpleIssues(d), []);
  assert.equal(serverAccepts(d), true);
  privateFor(d, id).key = { kind: "expression", expected: "log(x)", variables: [{ name: "x", domain: "real", min: 2, max: 1, assumptions: [] }], angleUnit: "radians", exclusions: [] };
  assert.equal(answerMessage(d, id), "Complete the answer settings in More options.");
  assert.equal(serverAccepts(d), false);
});

test("images in hints and solutions need a description, with a plain message", () => {
  const d = easyDraft("9.8");
  const id = allParts(d)[0].part.id;
  const image = { id: uuid(), kind: "image" as const, mediaId: uuid(), alt: "", caption: "" };
  privateFor(d, id).hints = [image];
  assert.deepEqual(simpleIssues(d).map((i) => i.message), ["Describe each image in the hints."]);
  assert.equal(serverAccepts(d), false);
  privateFor(d, id).hints = [{ ...image, alt: "A block" }];
  assert.deepEqual(simpleIssues(d), []);
});

test("every draft Simple lets through is also accepted by the server publish schema", () => {
  type Key = EditorDraft["privateParts"][number]["key"];
  const keys: [string, Key, EditorDraft["content"]["sections"][number]["parts"][number]["answerMode"]][] = [
    ["null", null, "numeric"],
    ["manual", { kind: "manual" }, "manual"],
    ["numeric", { kind: "numeric", value: 9.8, units: "m/s^2", absTol: 1e-9, relTol: 0.01 }, "numeric"],
    ["numeric unknown unit", { kind: "numeric", value: 2, units: "furlong", absTol: 1e-9, relTol: 0.01 }, "numeric"],
    ["numeric negative tolerance", { kind: "numeric", value: 2, units: "", absTol: -1, relTol: 0.01 }, "numeric"],
    ["numeric empty", { kind: "numeric", value: null as unknown as number, units: "", absTol: 0.01, relTol: 0 }, "numeric"],
    ["expression", { kind: "expression", expected: "x+1", variables: [{ name: "x", domain: "real", assumptions: [] }], angleUnit: "radians", exclusions: [] }, "expression"],
    ["expression empty", { kind: "expression", expected: "", variables: [], angleUnit: "radians", exclusions: [] }, "expression"],
    ["expression reversed bounds", { kind: "expression", expected: "x+1", variables: [{ name: "x", domain: "real", min: 3, max: 1, assumptions: [] }], angleUnit: "radians", exclusions: [] }, "expression"],
    ["unreadable", { kind: "expression", expected: "log(x)", variables: [{ name: "x", domain: "real", assumptions: [] }], angleUnit: "radians", exclusions: [] }, "expression"],
    ["unreadable bad variable", { kind: "expression", expected: "log(x)", variables: [{ name: "pi", domain: "real", assumptions: [] }], angleUnit: "radians", exclusions: [] }, "expression"],
  ];
  const image = (alt: string) => ({ id: uuid(), kind: "image" as const, mediaId: uuid(), alt, caption: "" });
  const mismatches: string[] = [];
  let accepted = 0;
  for (const state of ["draft", "published", "archived"] as const)
    for (const [name, key, mode] of keys)
      for (const marked of [false, true])
        for (const hints of [[], [textBlock("Hint")], [image("")], [image("A block")]])
          for (const solution of [[], [textBlock("Use energy.")]])
            for (const rating of ["2100", null]) {
              const d = withState(easyDraft("9.8"), state);
              const id = allParts(d)[0].part.id;
              d.content.sections[0].parts[0].answerMode = mode;
              Object.assign(privateFor(d, id), { key: structuredClone(key), hints, solution });
              d.content.estimatedDifficulty = rating;
              if (simpleIssues(d, {}, false, marked ? new Set([id]) : new Set()).length) continue;
              accepted++;
              if (!serverAccepts(d)) mismatches.push(`${state} ${name} marked=${marked} hints=${hints.length} solution=${solution.length} rating=${rating}`);
            }
  assert.ok(accepted > 50, `${accepted} fixtures passed Simple`);
  assert.deepEqual(mismatches, []);
});

// ---------------------------------------------------------------------------------------------------------------
// Problem-level More options
// ---------------------------------------------------------------------------------------------------------------

/** A published-ready draft that carries what Advanced can: a second section, hints, tags, a PDF, an image and custom rights. */
function olderDraft(): EditorDraft {
  const d = withState(easyDraft("9.8", "m/s^2"), "published");
  const first = allParts(d)[0].part.id;
  const extra = uuid();
  const media = uuid();
  d.content.sections[0].title = "Setup";
  d.content.sections[0].blocks = [textBlock("Shared text")];
  d.content.sections.push({ id: uuid(), title: "Second", blocks: [{ id: uuid(), kind: "image", mediaId: media, alt: "A ramp", caption: "" }], parts: [{ id: extra, label: "b", blocks: [textBlock("Next")], answerMode: "manual" }] });
  d.privateParts.push({ partId: extra, key: { kind: "manual" }, hints: [textBlock("A hint")], solution: [] });
  privateFor(d, first).hints.push(textBlock("First hint"));
  d.content.methodTags = ["energy-methods", "free-form method"];
  d.content.topicTags = ["mechanics"];
  d.content.attachments = [{ id: media, purpose: "statement-image" }, { id: uuid(), purpose: "statement-pdf" }];
  d.content.provenance = { kind: "authorized", source: "Permission email, 2 November", rightsDeclaration: "The school gave written permission." };
  return d;
}
const hand = (d: EditorDraft) => new Set(allParts(d).map((r) => r.part.id));

test("More options holds saved content, so it opens for it", () => {
  assert.equal(problemOptionsHaveContent(blank()), false);
  const probes: [string, (d: EditorDraft) => void][] = [
    ["a section title", (d) => void (d.content.sections[0].title = "Setup")],
    ["section text", (d) => void (d.content.sections[0].blocks = [textBlock("x")])],
    ["a second section", (d) => addSection(d)],
    ["a method tag", (d) => void (d.content.methodTags = ["energy-methods"])],
    ["a PDF", (d) => void (d.content.attachments = [{ id: uuid(), purpose: "solution-pdf" }])],
    ["extra shared setup blocks", (d) => void (d.content.context = [textBlock("a"), { id: uuid(), kind: "math", latex: "E=mc^2" }])],
  ];
  for (const [name, change] of probes) {
    const d = blank();
    change(d);
    assert.equal(problemOptionsHaveContent(d), true, name);
  }
  const ticked = blank();
  setRights(ticked, true);
  assert.equal(problemOptionsHaveContent(ticked), false, "the tick next to Publish is not saved content");
});

test("a section is added with one part and removed with its private content", () => {
  const d = easyDraft("9.8");
  addSection(d);
  assert.deepEqual(allParts(d).map((r) => r.part.label), ["a", "b"]);
  assert.equal(d.privateParts.length, 2);
  removeSection(d, d.content.sections[1].id);
  assert.deepEqual(allParts(d).map((r) => r.part.label), ["a"]);
  assert.equal(d.privateParts.length, 1);
});

test("an image without a description in the shared setup or a section is named, and the server agrees", () => {
  const d = olderDraft();
  assert.deepEqual(fieldsOf(d).filter((f) => f !== `answer:${allParts(d)[1].part.id}`), []);
  const image = d.content.sections[1].blocks[0];
  assert.ok(image.kind === "image");
  image.alt = "";
  assert.equal(serverAccepts(d), false);
  assert.ok(fieldsOf(d).includes("options:problem"));
  image.alt = "A ramp";
  assert.equal(fieldsOf(d).includes("options:problem"), false);
  const shown = { id: uuid(), kind: "image" as const, mediaId: d.content.attachments[0].id, alt: "Shown", caption: "" };
  d.content.context = [textBlock("Setup"), shown, { ...shown, id: uuid(), alt: " " }];
  assert.ok(fieldsOf(d).includes("options:problem"), "an image hidden in the shared setup");
});

test("Simple lets through no draft with sections, tags, PDFs or custom rights that the server refuses", () => {
  const mismatches: string[] = [];
  let accepted = 0;
  const rights = [
    ["ticked", { kind: "original" as const, source: "", rightsDeclaration: RIGHTS_TEXT }],
    ["custom", { kind: "original" as const, source: "", rightsDeclaration: "Written by my class." }],
    ["permission", { kind: "authorized" as const, source: "Email from the author", rightsDeclaration: "I have written permission." }],
    ["permission without source", { kind: "authorized" as const, source: "", rightsDeclaration: "I have written permission." }],
    ["empty", { kind: "original" as const, source: "", rightsDeclaration: "" }],
  ] as const;
  for (const state of ["draft", "published"] as const)
    for (const [rightsName, provenance] of rights)
      for (const sections of [1, 3])
        for (const tags of [[], ["energy-methods"], ["dup", "dup"]])
          for (const pdfs of [[], ["statement-pdf", "solution-pdf"] as const])
            for (const alt of ["A ramp", ""]) {
              const d = withState(easyDraft("9.8", "m/s^2"), state);
              for (let i = 1; i < sections; i++) addSection(d);
              const media = uuid();
              d.content.sections[sections - 1].blocks = [{ id: uuid(), kind: "image", mediaId: media, alt, caption: "" }];
              d.content.attachments = [{ id: media, purpose: "statement-image" }, ...pdfs.map((purpose) => ({ id: uuid(), purpose }))];
              d.content.methodTags = [...tags];
              d.content.provenance = { ...provenance };
              // Every later part is hand-graded, so only the problem-level items decide.
              if (simpleIssues(d, {}, false, hand(d)).length) continue;
              accepted++;
              if (!serverAccepts(d)) mismatches.push(`${state} rights=${rightsName} sections=${sections} tags=${tags.join("+")} pdfs=${pdfs.length} alt="${alt}"`);
            }
  assert.ok(accepted > 20, `${accepted} fixtures passed Simple`);
  assert.deepEqual(mismatches, []);
});

test("an older draft opened in Simple and only retitled publishes everything else as it was", () => {
  const d = olderDraft();
  const before = structuredClone(draftPayload(d));
  assert.equal(serverAccepts(d), true);
  // Opening runs ensureSimpleShape and nothing else. Then the author edits the title.
  ensureSimpleShape(d);
  assert.deepEqual(draftPayload(d), before, "opening changes nothing");
  d.content.title = "A new title";
  assert.deepEqual(simpleIssues(d, {}, false, hand(d)).map((i) => i.field), []);
  const after = draftPayload(d);
  assert.equal(after.content.title, "A new title");
  assert.deepEqual({ ...after, content: { ...after.content, title: before.content.title } }, before, "only the title differs");
  assert.equal(serverAccepts(d), true);
});

// ---------------------------------------------------------------------------------------------------------------
// S3c-fix: one message per problem, tags, and the shared setup the main question does not own
// ---------------------------------------------------------------------------------------------------------------

const serverIssues = (d: EditorDraft) => publishableDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).error?.issues ?? [];
const image = (alt: string, mediaId = uuid()) => ({ id: uuid(), kind: "image" as const, mediaId, alt, caption: "" });
const manyTags = (n: number) => Array.from({ length: n }, (_, i) => `tag ${i}`);
/** The editor's normaliser lists each statement image as an attachment. Fixtures do the same, so only the rule under test fails. */
function settle(d: EditorDraft) {
  const blocks = [...d.content.context, ...d.content.sections.flatMap((s) => [...s.blocks, ...s.parts.flatMap((p) => p.blocks)])];
  d.content.attachments = [...d.content.attachments.filter((a) => a.purpose !== "statement-image"), ...blocks.flatMap((b) => (b.kind === "image" ? [{ id: b.mediaId, purpose: "statement-image" as const }] : []))];
}

test("a repeated method tag and too many method tags say different things", () => {
  const repeated = easyDraft("9.8", "m/s^2");
  repeated.content.methodTags = ["energy-methods", "energy-methods"];
  assert.ok(serverIssues(repeated).some((i) => i.message === "Duplicate tags"));
  assert.deepEqual(simpleIssues(repeated).filter((i) => i.field === "options:problem").map((i) => i.message), [PROBLEM_MESSAGES.methodRepeated]);
  const many = easyDraft("9.8", "m/s^2");
  many.content.methodTags = manyTags(31);
  assert.equal(serverAccepts(many), false);
  const said = simpleIssues(many).filter((i) => i.field === "options:problem").map((i) => i.message);
  assert.deepEqual(said, [PROBLEM_MESSAGES.methodOther]);
  assert.doesNotMatch(said[0], /only be used once/);
  const long = easyDraft("9.8", "m/s^2");
  long.content.methodTags = ["x".repeat(81)];
  assert.deepEqual(simpleIssues(long).filter((i) => i.field === "options:problem").map((i) => i.message), [PROBLEM_MESSAGES.methodOther]);
  // Thirty is the limit, so thirty distinct tags are fine.
  const thirty = easyDraft("9.8", "m/s^2");
  thirty.content.methodTags = manyTags(30);
  assert.deepEqual(fieldsOf(thirty), []);
});

test("a repeated topic and too many topics are named by Simple too, because the server refuses them", () => {
  const repeated = easyDraft("9.8", "m/s^2");
  repeated.content.topicTags = ["mechanics", "mechanics"];
  assert.equal(serverAccepts(repeated), false);
  assert.deepEqual(simpleIssues(repeated).filter((i) => i.field === "topics").map((i) => i.message), [PROBLEM_MESSAGES.topicRepeated]);
  const many = easyDraft("9.8", "m/s^2");
  many.content.topicTags = manyTags(31);
  assert.deepEqual(simpleIssues(many).filter((i) => i.field === "topics").map((i) => i.message), [PROBLEM_MESSAGES.topicOther]);
  // The server trims before it compares, and so does it for a tag with only spaces being empty. Case and a different spelling are different tags.
  const spaced = easyDraft("9.8", "m/s^2");
  spaced.content.topicTags = ["mechanics", " mechanics "];
  assert.equal(serverAccepts(spaced), false);
  assert.deepEqual(fieldsOf(spaced), ["topics"]);
  const cased = easyDraft("9.8", "m/s^2");
  cased.content.topicTags = ["mechanics", "Mechanics"];
  assert.equal(serverAccepts(cased), true);
  assert.deepEqual(fieldsOf(cased), []);
});

test("every problem Simple names is shown once, because the server's own line for it is not shown beside it", () => {
  const cases: [string, (d: EditorDraft) => void][] = [
    ["an image without a description in a section", (d) => void (d.content.sections[0].blocks = [image("")])],
    ["an image without a description in the shared setup", (d) => void (d.content.context = [textBlock("Setup"), image("A ramp"), image(" ")])],
    ["a second image in a part without a description", (d) => void (allParts(d)[0].part.blocks.push(image("A ramp"), image("")))],
    ["a repeated method tag", (d) => void (d.content.methodTags = ["a", "a"])],
    ["thirty-one method tags", (d) => void (d.content.methodTags = manyTags(31))],
    ["a repeated topic", (d) => void (d.content.topicTags = ["mechanics", "mechanics"])],
    ["thirty-one topics", (d) => void (d.content.topicTags = manyTags(31))],
    ["custom rights with no source", (d) => void (d.content.provenance = { kind: "authorized", source: "  ", rightsDeclaration: "By permission." })],
  ];
  for (const state of ["draft", "published"] as const)
    for (const [name, change] of cases) {
      const d = withState(easyDraft("9.8", "m/s^2"), state);
      change(d);
      settle(d);
      const issues = serverIssues(d);
      assert.ok(issues.length > 0, `${name}: the server refuses it`);
      assert.deepEqual(otherIssueMessages(issues), [], `${name}: nothing is left for the line beside Publish`);
      const simple = simpleIssues(d, {}, false, hand(d));
      assert.equal(simple.length, 1, `${name}: Simple says it once, not ${simple.map((i) => i.field)}`);
    }
  // A rule Simple does not word is still listed.
  const d = easyDraft("9.8", "m/s^2");
  d.content.sections[0].id = d.content.context[0]?.id ?? allParts(d)[0].part.id;
  const other = otherIssueMessages(serverIssues(d));
  assert.deepEqual(other, ["Duplicate section, part or block ID"]);
  assert.deepEqual(otherIssueMessages([{ message: "Duplicate tags", path: ["content", "topicTags"] }, { message: "Something else", path: [] }]), ["Something else"]);
});

test("the shared setup the main question does not own: opening, editing and closing leave the main question's blocks as they were", () => {
  const main = textBlock("Main question");
  const picture = image("The main picture");
  const equation = { id: uuid(), kind: "math" as const, latex: "E=mc^2" };
  const later = textBlock("Later text");
  const blocks = [equation, main, later, picture];
  assert.deepEqual(sharedSetupBlocks(blocks), [equation, later], "the first text and the first picture are the main question's");
  assert.deepEqual(withSharedSetupBlocks(blocks, sharedSetupBlocks(blocks)), blocks, "nothing changes when nothing is edited");
  // Edit a shared block.
  const edited = withSharedSetupBlocks(blocks, [equation, { ...later, spans: [{ kind: "text", text: "Changed" }] }]);
  assert.equal(edited[1], main);
  assert.equal(edited[3], picture);
  assert.deepEqual(edited.map((b) => b.id), blocks.map((b) => b.id));
  // Move, delete and add. The main question's blocks keep their order and are never dropped.
  // A move that would put the later text above the main question is refused, so the main question stays the main question.
  const moved = withSharedSetupBlocks(blocks, [later, equation]);
  assert.deepEqual(moved.map((b) => b.id), blocks.map((b) => b.id));
  // Removing the equation above the main question does not pull the later text in front of it.
  const deleted = withSharedSetupBlocks(blocks, [later]);
  assert.deepEqual(deleted.map((b) => b.id), [main.id, later.id, picture.id]);
  const added = withSharedSetupBlocks(blocks, [equation, later, textBlock("New")]);
  assert.deepEqual(added.slice(0, 4).map((b) => b.id), blocks.map((b) => b.id));
  assert.equal(added.length, 5);
  // The real draft: the main question box still reads and writes the same text after a shared block was edited.
  const d = easyDraft("9.8", "m/s^2");
  d.content.context = structuredClone(blocks);
  settle(d);
  const before = structuredClone(d.content.context);
  d.content.context = withSharedSetupBlocks(d.content.context, sharedSetupBlocks(d.content.context).map((b) => (b.kind === "text" ? { ...b, spans: [{ kind: "text" as const, text: "Edited" }] } : b)));
  assert.deepEqual(d.content.context[1], before[1]);
  assert.deepEqual(d.content.context[3], before[3]);
  assert.equal(blocksText(d.content.context), "Main question");
  assert.equal(serverAccepts(d), true);
});

test("a text block added to the shared setup before there is a main question stays in the shared setup", () => {
  const added = textBlock("Shared");
  const next = withSharedSetupBlocks([], [added]);
  assert.equal(next.length, 2);
  assert.equal(blocksText(next), "", "the main question is still empty");
  assert.deepEqual(sharedSetupBlocks(next), [added]);
  const math = { id: uuid(), kind: "math" as const, latex: "x" };
  assert.deepEqual(withSharedSetupBlocks([], [math]), [math], "an equation does not become the main question");
});

// ---------------------------------------------------------------------------------------------------------------
// Phase 9a: a new part starts as an expression
// ---------------------------------------------------------------------------------------------------------------
const draftSaves = (d: EditorDraft) => authoredDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(d) }).success;

test("a new draft and every new part start as an expression with no answer yet, and the draft saves", () => {
  const d = blank();
  addPart(d);
  addSection(d);
  assert.equal(DEFAULT_ANSWER_MODE, "expression");
  for (const { part } of allParts(d)) {
    assert.equal(part.answerMode, "expression", "the answer type is Expression");
    assert.equal(privateFor(d, part.id).key, null, "nothing is saved as the answer until one is typed");
    assert.equal(boxOwnsAnswer(privateFor(d, part.id)), true, "the answer box shows");
  }
  // Autosave runs authoredDraftSchema first. An expression with an empty answer would stop it.
  assert.equal(draftSaves(d), true);
  assert.equal(editorDraftSchema.safeParse(d).success, true, "the local recovery copy reads back");
  // Publish asks for each answer on the Answer step.
  assert.deepEqual(publishBlockers(d).filter((b) => b.code === "part-needs-key").map((b) => blockerField(b, d)), allParts(d).map(({ part }) => `answer:${part.id}`));
});

test("picking Expression in the answer type list, or clearing the box, leaves a draft that still saves", () => {
  const d = easyDraft("9.8", "m/s^2");
  const id = allParts(d)[0].part.id;
  setSimpleAnswerMode(d, id, "expression");
  assert.equal(privateFor(d, id).key, null);
  assert.equal(draftSaves(d), true);
  applyAnswer(d, id, readAnswer("g sin(theta)"), "g sin(theta)");
  assert.equal(privateFor(d, id).key?.kind, "expression");
  applyAnswer(d, id, readAnswer(""), "");
  assert.equal(draftSaves(d), true, "a cleared box saves");
  // Hints and the worked solution are kept through every change.
  assert.ok(privateFor(d, id).solution.length > 0);
});

test("a saved draft keeps its answer type: ensureSimpleShape and reading it back change nothing", () => {
  for (const kind of ["numeric", "manual", "expression"] as const) {
    const d = easyDraft(kind === "numeric" ? "9.8" : "g t");
    const id = allParts(d)[0].part.id;
    if (kind === "manual") setSimpleAnswerMode(d, id, "manual");
    const saved = editorDraftSchema.parse(JSON.parse(JSON.stringify(d)));
    ensureSimpleShape(saved);
    assert.equal(allParts(saved)[0].part.answerMode, kind, kind);
    assert.deepEqual(privateFor(saved, id).key, privateFor(d, id).key, kind);
  }
  // An unmarked manual key from before this change stays manual until the author types an answer.
  const old = blank();
  const oldId = allParts(old)[0].part.id;
  setPartAnswerMode(old, oldId, "manual");
  ensureSimpleShape(old);
  assert.equal(privateFor(old, oldId).key?.kind, "manual");
});

test("the manual ungraded choice is still selectable and saves as manual", () => {
  const d = easyDraft("9.8");
  const id = allParts(d)[0].part.id;
  setSimpleAnswerMode(d, id, "manual");
  assert.deepEqual(privateFor(d, id).key, { kind: "manual" });
  assert.equal(allParts(d)[0].part.answerMode, "manual");
  assert.equal(draftSaves(d), true);
  assert.equal(serverAccepts(d), true, "a part the author hand-grades publishes without an answer");
  assert.equal(isHandGraded(d, id, new Set([id])), true);
});

test("PDF mode: a saved manual part publishes as before without a mark in this browser, and the steps still ask", () => {
  const d = blank();
  const id = allParts(d)[0].part.id;
  d.content.title = "Moving Cart"; setDifficulty(d, "1200"); setRights(d, true);
  d.content.attachments = [{ id: uuid(), purpose: "statement-pdf" }];
  // A manual key saved by PDF mode's old answer panel, or the old default. No hand-graded mark here.
  setPartAnswerMode(d, id, "manual");
  assert.deepEqual(simpleIssues(d, {}, true, new Set()), [], "PDF mode publishes it, as on main");
  assert.equal(isHandGraded(d, id, new Set(), true), true);
  assert.equal(serverAccepts(d), true);
  // The steps keep their rule: an unmarked manual key still asks for the answer.
  assert.deepEqual(simpleIssues(d, {}, false, new Set()).map((i) => i.field).filter((f) => f.startsWith("answer:")), [`answer:${id}`]);
  assert.equal(isHandGraded(d, id, new Set(), false), false);
  // Only a manual key counts. A new part in PDF mode is an expression with no answer yet, and still asks.
  setSimpleAnswerMode(d, id, "expression");
  assert.equal(isHandGraded(d, id, new Set(), true), false);
  assert.deepEqual(simpleIssues(d, {}, true, new Set()).map((i) => i.field), [`answer:${id}`]);
});

test("Studio's check and the server agree on custom units, units from the list and old keys", async () => {
  const { evaluateNumericAnswer } = await import("../lib/authored-numeric-grading");
  const key = (units: string) => ({ kind: "numeric" as const, value: 30, units, absTol: 0, relTol: 0.01 });
  const labels = ["", "1", " ", "deg", " deg ", "Deg", "m", "mm", "Mm", "m/s^2", "furlong", "°", "widgets"];
  for (const expected of labels)
    for (const actual of labels) {
      const server = evaluateNumericAnswer({ kind: "numeric", value: 30, units: actual }, key(expected));
      assert.deepEqual(checkNumberLikeStudent({ value: 30, units: actual }, key(expected)), server, `${JSON.stringify(actual)} for ${JSON.stringify(expected)}`);
    }
  // Test an answer in Studio says the same as the student page.
  const d = easyDraft("30", "deg");
  const partKey = privateFor(d, allParts(d)[0].part.id).key;
  assert.deepEqual(testAnswer({ key: partKey, seed: "x", text: "30", units: "deg" }), { kind: "checked", verdict: "correct", reason: "within-tolerance" });
  assert.deepEqual(testAnswer({ key: partKey, seed: "x", text: "30", units: "Deg" }), { kind: "checked", verdict: "needs-review", reason: "units-mismatch" });
  assert.deepEqual(testAnswer({ key: partKey, seed: "x", text: "30", units: "" }), { kind: "checked", verdict: "needs-review", reason: "units-mismatch" });
});

test("Hide the unit from students is off by default, and off saves the key as it was", async () => {
  const { authoredKeySchema } = await import("../lib/problem-authoring");
  const d = easyDraft("30", "deg");
  const id = allParts(d)[0].part.id;
  const before = structuredClone(privateFor(d, id).key);
  assert.equal("hideUnit" in (before as object), false, "a new key has no setting");
  setHideUnit(d, id, true);
  assert.deepEqual(privateFor(d, id).key, { ...before, hideUnit: true });
  assert.ok(publishableDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).success);
  // Changing the answer or the unit keeps the choice.
  applyAnswer(d, id, readAnswer("31"), "31");
  setUnits(d, id, "Deg");
  assert.equal((privateFor(d, id).key as { hideUnit?: true }).hideUnit, true);
  setHideUnit(d, id, false);
  assert.deepEqual(privateFor(d, id).key, { ...before, value: 31, units: "Deg" });
  // Only true is stored. An old key without it still parses and is shown.
  assert.equal(authoredKeySchema.safeParse({ kind: "numeric", value: 1, units: "m", absTol: 0, relTol: 0, hideUnit: false }).success, false);
  assert.ok(authoredKeySchema.safeParse({ kind: "numeric", value: 1, units: "m", absTol: 0, relTol: 0 }).success);
});

test("the server sends only the trimmed unit text, blank for dimensionless", async () => {
  const { publicUnit } = await import("../lib/authored-attempt-api");
  assert.equal(publicUnit(" deg "), "deg");
  assert.equal(publicUnit("m/s^2"), "m/s^2");
  assert.equal(publicUnit("1"), "");
  assert.equal(publicUnit(null), "", "hidden or not a number part");
  assert.equal(publicUnit({ value: 2 }), "");
});
