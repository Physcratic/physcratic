import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describeAuthoredResult, unreadableAnswerMessage } from "./authored-feedback";
import type { GradeEvaluation } from "./authored-grading-contracts";

type Outcome = `${GradeEvaluation["status"]}:${GradeEvaluation["reason"]}`;
type Expected = { status: string; tone: string; label: string; message?: string } | null;

const correct = { status: "correct", tone: "success", label: "Correct" } as const;
const incorrect = { status: "incorrect", tone: "error", label: "Not correct" } as const;
const undecided = { status: "inconclusive", tone: "warning", label: "Could not be decided" } as const;

// Every status and reason the community grader can return. A key that is not a real status and reason fails the
// typecheck, and a reason added to the contract without a row here fails the next test.
const table = {
  "correct:within-tolerance": correct,
  "correct:symbolic-equivalent": correct,
  "incorrect:outside-tolerance": incorrect,
  "incorrect:symbolic-counterexample": incorrect,
  "needs-review:units-unsupported": undecided,
  "needs-review:units-mismatch": undecided,
  "needs-review:answer-mode-unsupported": undecided,
  "needs-review:key-unavailable": undecided,
  "needs-review:service-unavailable": undecided,
  "needs-review:symbolic-unsupported": undecided,
  "needs-review:symbolic-domain": undecided,
  "needs-review:symbolic-resource-limit": undecided,
  "needs-review:symbolic-inconclusive": undecided,
  "ungraded:manual": { status: "self-review", tone: "neutral", label: "Check this one yourself" },
  "ungraded:invalid-input": { status: "invalid", tone: "warning", label: "Could not read this answer", message: "Could not read this answer. Check the symbols, brackets and units, then try again." },
  // Access problems, not a verdict on the answer. They get no archive label.
  "ungraded:not-authorized": null,
  "ungraded:revision-unavailable": null,
} satisfies Partial<Record<Outcome, Expected>> as Record<string, Expected>;

const asResult = (key: string) => {
  const [status, reason] = key.split(":");
  return { status, reason } as GradeEvaluation;
};

/** Throws on the first outcome a mapper gets wrong. */
function checkTable(describe: (result: GradeEvaluation) => unknown) {
  for (const [key, expected] of Object.entries(table)) assert.deepEqual(describe(asResult(key)), expected, key);
}

test("every community status and reason maps to the archive label, tone and message", () => {
  checkTable(describeAuthoredResult);
});

test("the table names every reason in the contract", () => {
  const contract = fileURLToPath(new URL("./authored-grading-contracts.ts", import.meta.url));
  return readFile(contract, "utf8").then((source) => {
    const union = source.slice(source.indexOf("export type GradeEvaluation"), source.indexOf("export type AuthoredGradeResult"));
    const reasons = [...union.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).filter((word) => !["correct", "incorrect", "needs-review", "ungraded"].includes(word));
    assert.deepEqual(new Set(Object.keys(table).map((key) => key.split(":")[1])), new Set(reasons));
  });
});

test("only an unreadable answer carries the fixed message", () => {
  assert.equal(unreadableAnswerMessage, "Could not read this answer. Check the symbols, brackets and units, then try again.");
  const withMessage = Object.keys(table).filter((key) => typeof describeAuthoredResult(asResult(key))?.message === "string");
  assert.deepEqual(withMessage, ["ungraded:invalid-input"]);
});

test("mutation: the table check rejects a mapper with any one mapping changed", async () => {
  const here = new URL(".", import.meta.url);
  const source = await readFile(new URL("./authored-feedback.ts", here), "utf8");
  const mutants: [string, string, string][] = [
    ["incorrect reads as correct", `case "incorrect":\n      return "incorrect";`, `case "incorrect":\n      return "correct";`],
    ["needs-review reads as incorrect", `return "inconclusive";`, `return "incorrect";`],
    ["manual reads as undecided", `return "self-review";`, `return "inconclusive";`],
    ["invalid input reads as incorrect", `if (result.reason === "invalid-input") return "invalid";`, `if (result.reason === "invalid-input") return "incorrect";`],
    ["access problems get a label", "      return null;\n  }", `      return "inconclusive";\n  }`],
    ["unreadable message dropped", "message: unreadableAnswerMessage }", "}"],
    ["message on every outcome", ": { status, tone, label };", ": { status, tone, label, message: unreadableAnswerMessage };"],
  ];
  const dir = await mkdtemp(join(tmpdir(), "authored-feedback-mutant-"));
  try {
    for (const [name, from, to] of mutants) {
      assert.equal(source.split(from).length, 2, `${name}: the mutation site exists once`);
      const mutant = source.replace(from, to)
        .replace(`"./authored-grading-contracts"`, JSON.stringify(new URL("./authored-grading-contracts.ts", here).href))
        .replace(`"./solve-feedback"`, JSON.stringify(new URL("./solve-feedback.ts", here).href));
      const file = join(dir, `${name.replace(/\W+/g, "-")}.ts`);
      await writeFile(file, mutant);
      const { describeAuthoredResult: mutated } = await import(pathToFileURL(file).href);
      assert.throws(() => checkTable(mutated), assert.AssertionError, `${name} must fail the table`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
