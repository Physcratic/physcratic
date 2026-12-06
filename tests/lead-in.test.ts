import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { publishableDraftSchema } from "../lib/problem-authoring";
import { draftPayload, newProblem, type EditorDraft } from "../lib/problem-authoring-editor";
import { isPublishedLeadIn, leadsSubParts, publishedLeadIns } from "../lib/part-groups";
import { answerPart, answerableParts } from "../lib/authored-answer-form";
import { stepSummary } from "../components/authoring/studio-steps";
import {
  addPart,
  addSubPart,
  allParts,
  applyAnswer,
  ensureSimpleShape,
  groupOf,
  isHandGraded,
  isLeadIn,
  privateFor,
  readAnswer,
  removePart,
  setDifficulty,
  setQuestion,
  setRights,
  setSolution,
  simpleIssues,
  withLeadInKeys,
} from "../components/authoring/simple-model";

createRequire(import.meta.url)("./server-only-register.cjs");

const uuid = () => crypto.randomUUID();
const words = (text: string) => [{ kind: "text" as const, text }];
const idOf = (d: EditorDraft, label: string) => allParts(d).find((r) => r.part.label === label)!.part.id;
const labels = (d: EditorDraft) => allParts(d).map((r) => r.part.label);
const accepts = (d: EditorDraft) => publishableDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).success;
const asked = (d: EditorDraft, id: string, marked: ReadonlySet<string> = new Set(), fileFirst = false) =>
  simpleIssues(d, {}, fileFirst, marked).filter((i) => i.field.endsWith(`:${id}`)).map((i) => i.message);

/** Part a is only a lead-in sentence. a(i) and a(ii) each have a question, an answer and a worked solution. */
function leadInDraft(): EditorDraft {
  const d: EditorDraft = { problemId: uuid(), version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) };
  ensureSimpleShape(d);
  d.content.title = "Two Springs";
  const a = idOf(d, "a");
  setQuestion(d, a, words("Two springs hang from a ceiling."));
  addSubPart(d, a);
  addSubPart(d, a);
  for (const [label, answer] of [["a(i)", "2"], ["a(ii)", "k m"]]) {
    const id = idOf(d, label);
    setQuestion(d, id, words(`Find part ${label}.`));
    applyAnswer(d, id, readAnswer(answer), answer);
    setSolution(d, id, words("Use Hooke's law."));
  }
  setRights(d, true);
  setDifficulty(d, "1200");
  return d;
}

// ---------------------------------------------------------------------------------------------------------------
// The shared rule
// ---------------------------------------------------------------------------------------------------------------

test("a part leads sub-parts only when its own sub-part is directly after it", () => {
  const p = (...ls: string[]) => ls.map((label) => ({ label }));
  assert.equal(leadsSubParts(p("a", "a(i)"), 0), true);
  assert.equal(leadsSubParts(p("a", "a(i)"), 1), false, "a sub-part leads nothing");
  assert.equal(leadsSubParts(p("a"), 0), false, "the last part leads nothing");
  assert.equal(leadsSubParts(p("a", "b(i)"), 0), false, "another letter's sub-part");
  assert.equal(leadsSubParts(p("a", "b", "a(i)"), 0), false, "not directly after");
  assert.equal(leadsSubParts(p("(a)", "a(i)"), 0), false, "a label Add part never makes");
  assert.equal(leadsSubParts(p("a", "a (i)"), 0), false, "a renamed sub-part leaves the group");
});

test("Studio's lead-in is exactly a part whose group has more than itself", () => {
  const d = leadInDraft();
  addPart(d);
  addSubPart(d, idOf(d, "b"));
  addPart(d);
  for (const { part } of allParts(d)) assert.equal(isLeadIn(d, part.id), groupOf(d, part.id).length > 1, part.label);
  assert.deepEqual(allParts(d).filter((r) => isLeadIn(d, r.part.id)).map((r) => r.part.label), ["a", "b"]);
});

test("on a published problem only a manual part with sub-parts is a lead-in", () => {
  const p = (label: string, answerMode: "numeric" | "expression" | "manual") => ({ id: label, label, answerMode });
  assert.equal(isPublishedLeadIn([p("a", "manual"), p("a(i)", "numeric")], 0), true);
  assert.equal(isPublishedLeadIn([p("a", "numeric"), p("a(i)", "numeric")], 0), false, "a numeric parent keeps its box");
  assert.equal(isPublishedLeadIn([p("a", "expression"), p("a(i)", "numeric")], 0), false, "an expression parent keeps its box");
  assert.equal(isPublishedLeadIn([p("a", "manual"), p("b", "numeric")], 0), false, "a hand-graded part with no sub-parts keeps its box");
  assert.equal(isPublishedLeadIn([p("a", "manual")], 0), false);
  // The group stays inside one section.
  assert.deepEqual([...publishedLeadIns([{ parts: [p("a", "manual")] }, { parts: [p("a(i)", "numeric")] }])], []);
  assert.deepEqual([...publishedLeadIns([{ parts: [p("a", "manual"), p("a(i)", "numeric"), p("b", "manual"), p("b(i)", "manual")] }])], ["a", "b"]);
});

// ---------------------------------------------------------------------------------------------------------------
// Studio's publish check
// ---------------------------------------------------------------------------------------------------------------

test("a lead-in asks for no final answer, key or worked solution, and the problem publishes", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  assert.deepEqual(asked(d, a), [], "nothing is asked for the lead-in");
  assert.deepEqual(simpleIssues(d), [], "nothing is asked at all");
  assert.equal(stepSummary(d).blockers.length, 0, "the bar says Ready to publish");
  assert.equal(accepts(withLeadInKeys(d)), true, "the server accepts the draft as it is saved");
});

test("a normal part still asks for its answer and worked solution", () => {
  const d = leadInDraft();
  addPart(d);
  const b = idOf(d, "b");
  setQuestion(d, b, words("Now cut one spring."));
  assert.deepEqual(asked(d, b), ["Add the worked solution.", "Add the final answer."]);
  assert.deepEqual(asked(d, idOf(d, "a")), []);
  assert.deepEqual(stepSummary(d).blockers.map((x) => [x.code, x.partId]), [["part-needs-key", b]], "only part b blocks Publish");
});

test("a lead-in's sub-parts still ask for their own answers", () => {
  const d = leadInDraft();
  const id = idOf(d, "a(ii)");
  d.privateParts = d.privateParts.map((p) => (p.partId === id ? { ...p, key: null } : p));
  assert.deepEqual(asked(d, id), ["Add the final answer."]);
  assert.deepEqual(asked(d, idOf(d, "a")), []);
});

test("removing the last sub-part makes the part ask for its answer again, saved key or not", () => {
  for (const saved of [false, true]) {
    // After a save the server sends the draft back with the lead-in's manual key in it.
    let d = leadInDraft();
    if (saved) d = withLeadInKeys(d);
    const a = idOf(d, "a");
    removePart(d, idOf(d, "a(ii)"));
    assert.deepEqual(asked(d, a), [], "one sub-part left, still a lead-in");
    removePart(d, idOf(d, "a(i)"));
    assert.deepEqual(labels(d), ["a"]);
    assert.equal(isLeadIn(d, a), false);
    assert.equal(isHandGraded(d, a), false, "the automatic key is not the author picking hand-grading");
    assert.deepEqual(asked(d, a), ["Add the worked solution.", "Add the final answer."], saved ? "with the saved key" : "with no key");
  }
});

test("a sub-part renamed out of the group turns the parent back into a normal part", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  allParts(d).find((r) => r.part.label === "a(i)")!.part.label = "Part one";
  assert.equal(isLeadIn(d, a), false);
  assert.deepEqual(asked(d, a), ["Add the worked solution.", "Add the final answer."]);
});

// ---------------------------------------------------------------------------------------------------------------
// The automatic manual key, set on save and publish
// ---------------------------------------------------------------------------------------------------------------

test("saving gives a lead-in with no key the explicit manual key, and nothing else changes", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  const before = JSON.stringify(d);
  assert.equal(accepts(d), false, "the server refuses a lead-in with no key");
  const saved = withLeadInKeys(d);
  assert.equal(JSON.stringify(d), before, "the editor's draft is not changed");
  assert.deepEqual(privateFor(saved, a).key, { kind: "manual" });
  assert.equal(allParts(saved).find((r) => r.part.id === a)!.part.answerMode, "manual", "the answer type matches the key");
  for (const label of ["a(i)", "a(ii)"]) assert.deepEqual(privateFor(saved, idOf(saved, label)), privateFor(d, idOf(d, label)), `${label} is unchanged`);
  assert.equal(accepts(saved), true);
  assert.equal(isHandGraded(saved, a), false, "not counted as hand-graded");
  assert.deepEqual(withLeadInKeys(saved), saved, "saving again changes nothing");
});

test("a draft with no lead-in, or a lead-in that has a key, is saved exactly as it is", () => {
  const d = leadInDraft();
  removePart(d, idOf(d, "a(i)"));
  removePart(d, idOf(d, "a(ii)"));
  assert.equal(withLeadInKeys(d), d);
  const k = leadInDraft();
  const a = idOf(k, "a");
  applyAnswer(k, a, readAnswer("9.8"), "9.8");
  assert.equal(withLeadInKeys(k), k, "a key the author typed is kept");
});

test("the worked solution and hints of a lead-in are kept when it is saved", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  setSolution(d, a, words("Both springs stretch by the same amount."));
  const saved = withLeadInKeys(d);
  assert.deepEqual(privateFor(saved, a).solution, privateFor(d, a).solution);
  assert.deepEqual(asked(saved, a), []);
});

// ---------------------------------------------------------------------------------------------------------------
// The student page
// ---------------------------------------------------------------------------------------------------------------

test("the answer form gets the sub-parts and never the lead-in", () => {
  const saved = withLeadInKeys(leadInDraft());
  const sections = saved.content.sections;
  const parts = answerableParts(sections);
  assert.deepEqual(parts.map((p) => p.label), ["a(i)", "a(ii)"]);
  const form = parts.map((p, i) => answerPart(p, i, []));
  assert.deepEqual(form.map((p) => [p.sourcePart, p.kind]), [["a(i)", "numeric"], ["a(ii)", "expression"]]);
  assert.ok(form.every((p) => p.kind !== "self-review"), "no manual note or self-review box");
});

test("older problems keep every answer box", () => {
  const p = (label: string, answerMode: "numeric" | "expression" | "manual") => ({ id: label, label, answerMode });
  // A numeric parent with sub-parts, published before lead-ins.
  assert.deepEqual(answerableParts([{ parts: [p("a", "numeric"), p("a(i)", "numeric")] }]).map((x) => x.id), ["a", "a(i)"]);
  // A hand-graded part with no sub-parts.
  assert.deepEqual(answerableParts([{ parts: [p("a", "manual"), p("b", "numeric")] }]).map((x) => x.id), ["a", "b"]);
});
