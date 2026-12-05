import assert from "node:assert/strict";
import test from "node:test";
import { solutionSubmissionSchema } from "./solution-grading";
import { submissionIssueMessage, submissionIssueText } from "./submission-issue";
import { ReadableRequestError, requestFailureMessage } from "./request-failure";
import { failureCopy } from "./request-failure-copy";

const base = {
  problemId: "ipho-2024-t1",
  problemVersion: "a".repeat(64),
  partId: "A.1",
  working: "F = ma",
  finalAnswer: "",
  evidence: [] as { id: string; mediaType: "image/png"; bytes: number; sha256: string }[],
  idempotencyKey: "6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e4f",
};
const file = (id: string, bytes = 8) => ({ id, mediaType: "image/png" as const, bytes, sha256: "b".repeat(64) });
const message = (input: unknown) => {
  const parsed = solutionSubmissionSchema.safeParse(input);
  assert.equal(parsed.success, false);
  return submissionIssueMessage(parsed.success ? [] : parsed.error.issues);
};

test("each schema failure becomes its own plain sentence, never the schema's text", () => {
  const cases: [unknown, string][] = [
    [{ ...base, working: "" }, submissionIssueText.empty],
    [{ ...base, working: "x".repeat(12001) }, submissionIssueText.working],
    [{ ...base, finalAnswer: "x".repeat(1001) }, submissionIssueText.finalAnswer],
    [{ ...base, evidence: [file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e41")] }, submissionIssueText.confirm],
    [{ ...base, evidence: [file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e41"), file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e41")], transcription: { text: "t", confirmed: true } }, submissionIssueText.duplicate],
    [{ ...base, evidence: [file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e41", 3 * 1024 * 1024), file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e42", 3 * 1024 * 1024), file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e43", 3 * 1024 * 1024)], transcription: { text: "t", confirmed: true } }, submissionIssueText.tooLarge],
    [{ ...base, evidence: [{ ...file("not-a-uuid") }], transcription: { text: "t", confirmed: true } }, submissionIssueText.evidence],
    [{ ...base, evidence: [file("6f1b2b2e-8d4f-4a77-9a55-0f5a3c1d2e41")], transcription: { text: "", confirmed: true } }, submissionIssueText.transcription],
    [{ ...base, problemId: "PRIVATE" }, submissionIssueText.other],
    [{ ...base, extra: 1 }, submissionIssueText.other],
  ];
  for (const [input, expected] of cases) assert.equal(message(input), expected);
  assert.equal(submissionIssueMessage([]), submissionIssueText.other);
});

test("the sentences follow the copy rules", () => {
  for (const text of Object.values(submissionIssueText)) {
    assert.doesNotMatch(text, /[—–;]/);
    assert.match(text, /^[A-Z].*\.$/);
  }
});

test("a rejected attempt on the written solution says your working is kept exactly once", () => {
  for (const text of Object.values(submissionIssueText)) {
    const shown = requestFailureMessage(new ReadableRequestError(text, 400), failureCopy.solutionSave, true);
    assert.equal(shown.split("Your working is kept in this tab.").length - 1, 1, shown);
  }
  assert.equal(
    requestFailureMessage(new ReadableRequestError(submissionIssueText.other, 400), failureCopy.solutionSave, true),
    "Not saved. This attempt couldn't be saved as sent. Reload the problem, then save again. Your working is kept in this tab.",
  );
});
