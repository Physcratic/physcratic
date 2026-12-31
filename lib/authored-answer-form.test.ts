import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { answerLimits, answerPart, manualNote, bufferText, missingUnitMessage, savedResults, summaryOffersTryAgain, unitsLimit, withText, wrongUnitMessage, exactUnitMessage } from "./authored-answer-form";
import { StudentSolverSession, type AnswerBuffer } from "./authored-student";
import { unreadableAnswerMessage } from "./authored-feedback";

const pair = (status: string, reason: string) => ({ partId: "p1", status, reason }) as Parameters<typeof savedResults>[0];

test("each community part kind is drawn as the matching archive box", () => {
  assert.deepEqual(answerPart({ id: "p1", label: "(a)", answerMode: "numeric" }, 0, ["x"]), {
    id: "p1", sourcePart: "a", label: "Numerical answer", kind: "numeric", unit: "", symbols: ["x"], symbolConditions: [],
    help: "Enter 1.5 × 10⁵ as 1.5e5 and 2 × 10⁻³ as 2e-3.",
  });
  const expression = answerPart({ id: "p2", label: "B", answerMode: "expression" }, 1, ["x", "v"]);
  assert.equal(expression.kind, "expression");
  assert.equal(expression.label, "Expression answer");
  assert.deepEqual(expression.symbols, ["x", "v"]);
  assert.match(expression.help, /^Type \/ for a fraction/);
  const manual = answerPart({ id: "p3", label: "C", answerMode: "manual" }, 2, []);
  assert.equal(manual.kind, "self-review", "a manual answer is the self-review box with its reasoning field");
  assert.equal(manual.label, "Manual answer");
  assert.equal(manual.help, "Your answer is saved to your account but not checked automatically. Up to 4000 characters.");
  assert.equal(answerPart({ id: "p4", label: "", answerMode: "numeric" }, 3, []).sourcePart, "4", "an unlabelled part is numbered from one");
  assert.equal(answerPart({ id: "p5", label: "", answerMode: "numeric" }, 0, []).sourcePart, "1");
});

test("the box text reads and writes the right buffer field and keeps the units", () => {
  const numeric: AnswerBuffer = { kind: "numeric", value: "2", units: "m" };
  assert.equal(bufferText(numeric), "2");
  assert.deepEqual(withText(numeric, "3"), { kind: "numeric", value: "3", units: "m" });
  assert.equal(bufferText({ kind: "expression", expression: "x^2" }), "x^2");
  assert.deepEqual(withText({ kind: "expression", expression: "x" }, "y"), { kind: "expression", expression: "y" });
  assert.equal(bufferText({ kind: "manual", text: "why" }), "why");
  assert.deepEqual(withText({ kind: "manual", text: "a" }, "b"), { kind: "manual", text: "b" });
});

test("every stored status and reason maps to one archive result, and access outcomes to none", () => {
  const table: [string, string, string | null, string][] = [
    ["correct", "within-tolerance", "correct", ""],
    ["correct", "symbolic-equivalent", "correct", ""],
    ["incorrect", "outside-tolerance", "incorrect", ""],
    ["incorrect", "symbolic-counterexample", "incorrect", ""],
    ...["units-unsupported", "units-mismatch"].map((reason): [string, string, string, string] => ["needs-review", reason, "inconclusive", wrongUnitMessage]),
    ...["answer-mode-unsupported", "key-unavailable", "service-unavailable", "symbolic-unsupported", "symbolic-domain", "symbolic-resource-limit", "symbolic-inconclusive"].map((reason): [string, string, string, string] => ["needs-review", reason, "inconclusive", ""]),
    ["ungraded", "manual", "self-review", ""],
    ["ungraded", "invalid-input", "invalid", unreadableAnswerMessage],
    ["ungraded", "not-authorized", null, ""],
    ["ungraded", "revision-unavailable", null, ""],
  ];
  // Every pair in the attempt contract has a row.
  const contract = readFileSync(new URL("./authored-attempt-contracts.ts", import.meta.url), "utf8");
  const reasons = [...contract.slice(contract.indexOf("studentGradeSchema"), contract.indexOf("attemptCursorSchema")).matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).filter((r) => !["correct", "incorrect", "needs-review", "ungraded", "status"].includes(r));
  assert.deepEqual(new Set(reasons), new Set(table.map((row) => row[1])));
  for (const [status, reason, archive, message] of table) {
    const results = savedResults(pair(status, reason));
    if (archive === null) { assert.equal(results, null, reason); continue; }
    assert.deepEqual(results, [{ partId: "p1", status: archive, message }], reason);
  }
});

test("the summary offers Try again only for a wrong or unreadable answer, so the page adds its own button otherwise", () => {
  const offers = (status: string, reason: string) => summaryOffersTryAgain(savedResults(pair(status, reason))!);
  assert.equal(offers("incorrect", "outside-tolerance"), true);
  assert.equal(offers("ungraded", "invalid-input"), true);
  assert.equal(offers("correct", "within-tolerance"), false);
  assert.equal(offers("needs-review", "units-mismatch"), false);
  assert.equal(offers("ungraded", "manual"), false);
});

test("the box limits are exactly what the stored buffer accepts", () => {
  const session = new StudentSolverSession("problem", "user", undefined);
  const edit = (buffer: AnswerBuffer) => { session.edit("rev", "part", buffer); const error = session.snapshot().error; session.edit("rev", "part", { kind: "manual", text: "" }); return error; };
  const fill = (n: number) => "1".repeat(n);
  assert.equal(answerLimits.numeric, 80);
  assert.equal(edit({ kind: "numeric", value: fill(answerLimits.numeric!), units: fill(unitsLimit) }), "");
  assert.notEqual(edit({ kind: "numeric", value: fill(answerLimits.numeric! + 1), units: "" }), "");
  assert.notEqual(edit({ kind: "numeric", value: "", units: fill(unitsLimit + 1) }), "");
  assert.equal(edit({ kind: "manual", text: fill(answerLimits.manual!) }), "");
  assert.notEqual(edit({ kind: "manual", text: fill(answerLimits.manual! + 1) }), "");
  assert.equal(answerLimits.expression, null, "an expression box has no limit, the recovery budget reports long work");
  assert.equal(edit({ kind: "expression", expression: fill(5000) }), "");
});

test("the manual note names the worked solution only when the problem has one, and says not checked once", () => {
  const help = answerPart({ id: "p", label: "C", answerMode: "manual" }, 2, []).help;
  assert.equal(manualNote(help, false), help);
  assert.equal(manualNote(help, true), `${help} You can compare it with the worked solution.`);
  for (const note of [manualNote(help, false), manualNote(help, true)]) {
    assert.doesNotMatch(note, /graded/i);
    assert.equal(note.match(/not checked/g)?.length, 1);
  }
  assert.doesNotMatch(manualNote(help, false), /solution/i);
});

test("a number whose unit was not accepted says why in words, missing or not matching", () => {
  const attempt = (reason: string, units: string) => ({ partId: "p1", status: "needs-review", reason, answer: { kind: "numeric", value: 30, units } }) as Parameters<typeof savedResults>[0];
  for (const reason of ["units-mismatch", "units-unsupported"]) {
    assert.deepEqual(savedResults(attempt(reason, "")), [{ partId: "p1", status: "inconclusive", message: missingUnitMessage }], reason);
    assert.deepEqual(savedResults(attempt(reason, "  ")), [{ partId: "p1", status: "inconclusive", message: missingUnitMessage }], reason);
    assert.deepEqual(savedResults(attempt(reason, "Deg")), [{ partId: "p1", status: "inconclusive", message: wrongUnitMessage }], reason);
  }
  // Any standard spelling works, so the words say so, unless the shown unit is a label the rule cannot read.
  assert.equal(wrongUnitMessage, "Check the unit. Any standard spelling works, capitals count.");
  for (const reason of ["units-mismatch", "units-unsupported"]) {
    for (const unit of ["", "m/s^2", "deg", "kg m/s", " 1 "])
      assert.deepEqual(savedResults(attempt(reason, "Deg"), unit), [{ partId: "p1", status: "inconclusive", message: wrongUnitMessage }], `${reason} ${unit}`);
    for (const unit of ["kg/m s", "m/m", "m2"])
      assert.deepEqual(savedResults(attempt(reason, "kg/(m s)"), unit), [{ partId: "p1", status: "inconclusive", message: exactUnitMessage }], `${reason} ${unit}`);
    assert.deepEqual(savedResults(attempt(reason, ""), "kg/m s"), [{ partId: "p1", status: "inconclusive", message: missingUnitMessage }], reason);
  }
  // Other outcomes keep the words they had.
  assert.deepEqual(savedResults(attempt("symbolic-inconclusive", "")), [{ partId: "p1", status: "inconclusive", message: "" }]);
  assert.deepEqual(savedResults({ partId: "p1", status: "correct", reason: "within-tolerance", answer: { kind: "numeric", value: 30, units: "deg" } } as Parameters<typeof savedResults>[0]), [{ partId: "p1", status: "correct", message: "" }]);
});

test("a number part shows the unit the server sent beside its box, and no other part does", () => {
  const part = (answerMode: AnswerBuffer["kind"]) => ({ id: "p1", label: "a", answerMode });
  assert.equal(answerPart(part("numeric"), 0, [], "deg").unit, "deg", "a custom unit");
  assert.equal(answerPart(part("numeric"), 0, [], "m/s^2").unit, "m/s^2", "a unit from the list");
  assert.equal(answerPart(part("numeric"), 0, []).unit, "", "hidden or dimensionless: the server sends nothing");
  assert.equal(answerPart(part("expression"), 0, ["x"], "deg").unit, "");
  assert.equal(answerPart(part("manual"), 0, [], "deg").unit, "");
});
