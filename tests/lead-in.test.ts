import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { authoredDraftSchema, authoredKeySchema, publishableDraftSchema } from "../lib/problem-authoring";
import { draftPayload, newProblem, type EditorDraft } from "../lib/problem-authoring-editor";
import { isLeadInPart, isPublishedLeadIn, leadsSubParts, publishedLeadIns } from "../lib/part-groups";
import { answerPart, answerableParts } from "../lib/authored-answer-form";
import { blockerJump, stepSummary } from "../components/authoring/studio-steps";
import {
  addPart,
  addSubPart,
  allParts,
  answersWithSubParts,
  formerLeadIns,
  leadInAnswer,
  setDefaultAnswer,
  applyAnswer,
  ensureSimpleShape,
  groupOf,
  isHandGraded,
  hasSolutionPdf,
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
  assert.deepEqual(asked(d, b), ["Add the worked solution, or upload a solution PDF.", "Add the final answer."]);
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
    assert.deepEqual(asked(d, a), ["Add the worked solution, or upload a solution PDF.", "Add the final answer."], saved ? "with the saved key" : "with no key");
  }
});

test("a sub-part renamed out of the group turns the parent back into a normal part", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  allParts(d).find((r) => r.part.label === "a(i)")!.part.label = "Part one";
  assert.equal(isLeadIn(d, a), false);
  assert.deepEqual(asked(d, a), ["Add the worked solution, or upload a solution PDF.", "Add the final answer."]);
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

// ---------------------------------------------------------------------------------------------------------------
// One rule on both sides: a part with sub-parts is a lead-in only when its answer is empty or manual
// ---------------------------------------------------------------------------------------------------------------

/** Part a with sub-part a(i), and a's answer set one way. */
function withAnswer(kind: "none" | "manual" | "numeric" | "expression" | "cleared"): EditorDraft {
  const d = leadInDraft();
  removePart(d, idOf(d, "a(ii)"));
  const a = idOf(d, "a");
  if (kind === "manual") {
    allParts(d)[0].part.answerMode = "manual";
    d.privateParts = d.privateParts.map((p) => (p.partId === a ? { ...p, key: { kind: "manual" as const } } : p));
  }
  if (kind === "numeric" || kind === "cleared") applyAnswer(d, a, readAnswer("9.8"), "9.8");
  if (kind === "expression") applyAnswer(d, a, readAnswer("k x"), "k x");
  if (kind === "cleared") applyAnswer(d, a, readAnswer(""), "");
  return d;
}

test("Studio and the student page agree on every kind of answer", () => {
  const table = { none: true, manual: true, numeric: false, expression: false, cleared: true } as const;
  for (const [kind, expected] of Object.entries(table) as [keyof typeof table, boolean][]) {
    const d = withAnswer(kind);
    const a = idOf(d, "a");
    assert.equal(isLeadIn(d, a), expected, `Studio, ${kind}`);
    // What the student page gets is the saved draft's content, read by its answer type alone.
    const published = withLeadInKeys(d).content.sections[0].parts;
    assert.equal(isPublishedLeadIn(published, 0), expected, `student page, ${kind}`);
    assert.equal(isLeadInPart(published, 0, published[0].answerMode), isLeadIn(d, a), `one rule, ${kind}`);
    assert.equal(answerableParts(withLeadInKeys(d).content.sections).some((p) => p.id === a), !expected, `answer form, ${kind}`);
  }
});

test("a cleared box is stored as no key, so typed then cleared becomes a lead-in", () => {
  const d = withAnswer("numeric");
  const a = idOf(d, "a");
  assert.equal(isLeadIn(d, a), false);
  applyAnswer(d, a, readAnswer(""), "");
  assert.equal(privateFor(d, a).key, null, "a cleared box saves no key");
  assert.equal(leadInAnswer(privateFor(d, a)), null);
  assert.equal(isLeadIn(d, a), true);
  assert.deepEqual(privateFor(withLeadInKeys(d), a).key, { kind: "manual" });
  // An expression with nothing typed, as More options can leave it, is empty too.
  const e = withAnswer("none");
  const ea = idOf(e, "a");
  e.privateParts = e.privateParts.map((p) => (p.partId === ea ? { ...p, key: { kind: "expression" as const, expected: " ", variables: [], angleUnit: "radians" as const, exclusions: [] } } : p));
  assert.equal(isLeadIn(e, ea), true);
});

test("a typed answer then Add sub-part keeps the box and its key, and is never overwritten", () => {
  const d = leadInDraft();
  removePart(d, idOf(d, "a(i)"));
  removePart(d, idOf(d, "a(ii)"));
  const a = idOf(d, "a");
  applyAnswer(d, a, readAnswer("9.8"), "9.8");
  addSubPart(d, a);
  assert.equal(isLeadIn(d, a), false, "not a lead-in");
  assert.equal(answersWithSubParts(d, a), true, "the card shows the note under its box");
  const key = structuredClone(privateFor(d, a).key);
  assert.deepEqual(privateFor(withLeadInKeys(d), a).key, key, "saving keeps the typed key");
  assert.equal(withLeadInKeys(d).content.sections[0].parts[0].answerMode, "numeric");
  assert.ok(!asked(d, a).includes("Add the final answer."));
});

test("an older published problem with a numeric parent and sub-parts keeps its box and key on both sides", () => {
  const d = { ...withAnswer("numeric"), state: "published" as const };
  const a = idOf(d, "a");
  assert.equal(isLeadIn(d, a), false);
  assert.equal(privateFor(d, a).key?.kind, "numeric");
  assert.equal(withLeadInKeys(d), d, "nothing is filled in");
  assert.deepEqual(answerableParts(d.content.sections).map((p) => p.label), ["a", "a(i)"], "the student page keeps both boxes");
});

test("an invalid typed key on a parent with sub-parts is a blocker the author can see and fix", () => {
  const d = withAnswer("expression");
  const a = idOf(d, "a");
  // A symbol named pi, which the checker reserves, saved earlier in the answer settings.
  d.privateParts = d.privateParts.map((p) => (p.partId === a && p.key?.kind === "expression" ? { ...p, key: { ...p.key, variables: p.key.variables.map((v, i) => (i === 1 ? { ...v, name: "pi" } : v)) } } : p));
  assert.equal(isLeadIn(d, a), false, "the box and the answer settings stay on the page");
  assert.ok(simpleIssues(d).some((i) => i.field === `answer:${a}`), "Simple says it next to the part's answer");
  const blocker = stepSummary(d).blockers.find((b) => b.partId === a);
  assert.ok(blocker, "the bar lists it");
  assert.equal(blockerJump(blocker!, d).field, `answer:${a}`, "and opens the part's answer");
});

test("a lead-in that loses its sub-parts after a save in this session goes back to an empty answer and asks for it", () => {
  const written = new Set<string>();
  const before = withLeadInKeys(leadInDraft(), written);
  const a = idOf(before, "a");
  assert.deepEqual([...written], [a], "the save records the part it gave the manual key");
  const edit = { byAuthor: true, written };
  const after = structuredClone(before);
  removePart(after, idOf(after, "a(i)"));
  assert.deepEqual(formerLeadIns(before, after, edit), [], "one sub-part left, still a lead-in");
  const last = structuredClone(after);
  removePart(last, idOf(last, "a(ii)"));
  assert.deepEqual(formerLeadIns(after, last, edit), [a]);
  assert.equal(stepSummary(last).blockers.length, 0, "with the manual key the bar would say Ready to publish");
  for (const id of formerLeadIns(after, last, edit)) setDefaultAnswer(last, id);
  assert.equal(privateFor(last, a).key, null);
  assert.deepEqual(asked(last, a), ["Add the worked solution, or upload a solution PDF.", "Add the final answer."]);
  assert.deepEqual(stepSummary(last).blockers.map((b) => [b.code, b.partId]), [["part-needs-key", a]], "the bar asks for the final answer");
  // A sub-part renamed out of the group counts too.
  const renamed = structuredClone(after);
  allParts(renamed).find((r) => r.part.label === "a(ii)")!.part.label = "Part two";
  assert.deepEqual(formerLeadIns(after, renamed, edit), [a]);
  // A part the author marked hand-graded keeps its manual key.
  assert.deepEqual(formerLeadIns(after, last, { ...edit, marked: new Set([a]) }), []);
  // A part that was never a lead-in is left alone.
  assert.deepEqual(formerLeadIns(last, last, edit), []);
});

/** A lead-in whose manual key a save in this session wrote, and the same draft with both sub-parts gone. */
function savedThenEmptied() {
  const written = new Set<string>();
  const before = withLeadInKeys(leadInDraft(), written);
  const after = structuredClone(before);
  for (const label of ["a(ii)", "a(i)"]) removePart(after, idOf(after, label));
  return { written, before, after, a: idOf(before, "a") };
}

test("a reload with a manual key and no sub-part keeps the key", () => {
  const { written, before, after, a } = savedThenEmptied();
  // The reloaded copy is put in place whole, and the new page has written nothing yet.
  assert.deepEqual(formerLeadIns(before, after, { byAuthor: false, written }), [], "the reload itself is not the author's edit");
  assert.deepEqual(formerLeadIns(before, after, { byAuthor: false, written: new Set() }), []);
  // Editing the reloaded draft afterwards leaves the key alone too: it was never a lead-in in this session.
  const edited = structuredClone(after);
  setQuestion(edited, a, words("Two springs hang from a steel ceiling."));
  assert.deepEqual(formerLeadIns(after, edited, { byAuthor: true, written: new Set() }), []);
  assert.deepEqual(privateFor(edited, a).key, { kind: "manual" });
});

test("a restore that drops a(i) keeps the manual key", () => {
  const written = new Set<string>();
  const saved = withLeadInKeys(leadInDraft(), written);
  const a = idOf(saved, "a");
  const once = structuredClone(saved);
  removePart(once, idOf(once, "a(ii)"));
  // The restored copy has no a(i) either. It replaces the draft whole, even though this session wrote the key.
  const restored = structuredClone(once);
  removePart(restored, idOf(restored, "a(i)"));
  assert.deepEqual(formerLeadIns(once, restored, { byAuthor: false, written }), []);
  assert.deepEqual(privateFor(restored, a).key, { kind: "manual" });
});

test("a part marked hand-graded on another device keeps its manual key when the author removes its sub-part", () => {
  // The draft loads with a manual key on a and a sub-part. This browser has no mark for it and this session wrote nothing.
  const loaded = withLeadInKeys(leadInDraft());
  const a = idOf(loaded, "a");
  const after = structuredClone(loaded);
  for (const label of ["a(ii)", "a(i)"]) removePart(after, idOf(after, label));
  assert.deepEqual(formerLeadIns(loaded, after, { byAuthor: true, written: new Set(), marked: new Set() }), []);
  assert.deepEqual(privateFor(after, a).key, { kind: "manual" });
  // The same edit after this session's own save does reset it.
  const { written, before, after: emptied } = savedThenEmptied();
  assert.deepEqual(formerLeadIns(before, emptied, { byAuthor: true, written }).length, 1);
});

test("saving a lead-in with an empty expression key drops its settings, which the server could never store", () => {
  const d = leadInDraft();
  const a = idOf(d, "a");
  const blank = { kind: "expression" as const, expected: "", variables: [], angleUnit: "degrees" as const, exclusions: ["x = 0"] };
  d.privateParts = d.privateParts.map((p) => (p.partId === a ? { ...p, key: blank } : p));
  assert.equal(isLeadIn(d, a), true, "an expression with nothing typed is an empty answer");
  // Without the lead-in key the draft cannot be saved at all: the server wants something typed in an expression key.
  assert.equal(authoredDraftSchema.safeParse({ problemId: d.problemId, version: 1, ...draftPayload(d) }).success, false);
  // A manual key holds nothing but its kind, so the angle unit and exclusions have nowhere to go.
  assert.equal(authoredKeySchema.safeParse({ kind: "manual", angleUnit: "degrees", exclusions: ["x = 0"] }).success, false);
  const saved = withLeadInKeys(d);
  assert.deepEqual(privateFor(saved, a).key, { kind: "manual" });
  assert.equal(accepts(saved), true);
  assert.deepEqual(privateFor(d, a).key, blank, "the draft on screen keeps them until the saved copy replaces it");
  // A typed key with its own tolerance is never touched.
  const typed = leadInDraft();
  const t = idOf(typed, "a");
  applyAnswer(typed, t, readAnswer("2"), "2");
  const key = { ...(privateFor(typed, t).key as Extract<NonNullable<ReturnType<typeof privateFor>["key"]>, { kind: "numeric" }>), absTol: 0.5, relTol: 0.02 };
  typed.privateParts = typed.privateParts.map((p) => (p.partId === t ? { ...p, key } : p));
  assert.equal(withLeadInKeys(typed), typed);
  assert.deepEqual(privateFor(typed, t).key, key);
});

// ---------------------------------------------------------------------------------------------------------------
// With a problem level solution PDF: a lead-in never asks for a worked solution, and any other part counts the PDF
// ---------------------------------------------------------------------------------------------------------------

/** The lead-in problem with part b, a normal part with a question and an answer but no typed worked solution. */
function withPartB(pdf: boolean): EditorDraft {
  const d = leadInDraft();
  addPart(d);
  const b = idOf(d, "b");
  setQuestion(d, b, words("Now cut one spring."));
  applyAnswer(d, b, readAnswer("2"), "2");
  if (pdf) d.content.attachments = [...d.content.attachments, { id: uuid(), purpose: "solution-pdf" as const }];
  return d;
}
const SOLUTION_ASK = "Add the worked solution, or upload a solution PDF.";

test("a lead-in with a solution PDF uploaded asks for nothing, and part b counts the PDF as its worked solution", () => {
  const d = withPartB(true);
  assert.equal(hasSolutionPdf(d), true);
  assert.deepEqual(asked(d, idOf(d, "a")), [], "the lead-in asks for nothing");
  assert.deepEqual(asked(d, idOf(d, "b")), [], "the PDF is part b's worked solution");
  assert.deepEqual(simpleIssues(d), []);
  assert.equal(accepts(withLeadInKeys(d)), true);
});

test("a lead-in without a solution PDF still asks for no worked solution, while part b asks for one", () => {
  const d = withPartB(false);
  assert.equal(hasSolutionPdf(d), false);
  assert.deepEqual(asked(d, idOf(d, "a")), [], "the lead-in asks for nothing");
  assert.deepEqual(asked(d, idOf(d, "b")), [SOLUTION_ASK], "part b asks for typed working or the PDF");
});

test("a non lead-in part with a solution PDF uploaded is not asked for typed working, exactly as without lead-ins", () => {
  const d = withPartB(true);
  // Without the sub-parts, part a is a normal part with an empty answer: the PDF covers its working, the answer is still asked.
  removePart(d, idOf(d, "a(i)"));
  removePart(d, idOf(d, "a(ii)"));
  assert.equal(isLeadIn(d, idOf(d, "a")), false);
  assert.deepEqual(asked(d, idOf(d, "a")), ["Add the final answer."]);
  assert.ok(!simpleIssues(d).some((i) => i.message === SOLUTION_ASK), "no part asks for typed working");
});

// ---------------------------------------------------------------------------------------------------------------
// Current behavior, kept on purpose while the owner decides whether the student page rule needs a gate
// ---------------------------------------------------------------------------------------------------------------

test("current behavior pending the owner's gate decision: a published [a manual, a(i) numeric] shows no answer box and no Answer button for a", () => {
  // If the owner adds a gate, change the expectations here: a published manual parent with sub-parts is a lead-in today.
  const parts = [{ id: "a", label: "a", answerMode: "manual" as const }, { id: "a(i)", label: "a(i)", answerMode: "numeric" as const }];
  // The statement shows the Answer part button only where isPublishedLeadIn is false.
  assert.equal(isPublishedLeadIn(parts, 0), true, "no Answer button for a");
  assert.equal(isPublishedLeadIn(parts, 1), false, "a(i) keeps its Answer button");
  // The answer form holds a box for each answerable part.
  assert.deepEqual(answerableParts([{ parts }]).map((p) => p.id), ["a(i)"], "no answer box for a");
});
