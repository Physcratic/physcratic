import assert from "node:assert/strict";
import test from "node:test";
import { SaveRejected, answerInputMessages, checkFailureMessage, isFinalRefusal, pendingSaveLine, problemUpdatedMessage } from "./answer-check-failure";
import { ReceiptMismatch, journalMessages } from "./practice-check-client";
import { ReadableRequestError, RequestFailure } from "./request-failure";
import { answerSaveRetry, failureCopy } from "./request-failure-copy";
import { retryPolicy } from "./pending-save-retry";
import { archiveGradeMessages } from "./archive-grading";
import { archiveRequestMessages } from "./archive-grading-request";
import { practiceCheckMessages } from "./practice-check-api";
import { practiceRouteMessages } from "./practice-check-route";
import { apiClientMessages } from "./api-client";
import { archiveProgressMessages } from "./archive-progress-input";

const offline = () => new TypeError("Failed to fetch");
const timedOut = () => new DOMException("signal timed out", "TimeoutError");

test("a check that is not saved names each cause in the checker's words", () => {
  assert.equal(checkFailureMessage(offline(), false), "Can't connect. Check your internet and try again.");
  assert.equal(checkFailureMessage(timedOut(), false), "The checker took too long. Try again.");
  assert.equal(checkFailureMessage(new RequestFailure("unreadable", 200), false), "The checker didn't answer properly. Try again in a minute.");
  assert.equal(checkFailureMessage(new ReadableRequestError("", 503), false), "The checker isn't working right now. Try again in a minute.");
  // A host error page on a 502 or 504 has no words of its own.
  assert.equal(checkFailureMessage(new ReadableRequestError("", 502), false), "The checker isn't working right now. Try again in a minute.");
  assert.equal(checkFailureMessage(new ReadableRequestError("", 504), false), "The checker took too long. Try again.");
  assert.equal(checkFailureMessage(new ReadableRequestError("", 400), false), "The checker had a problem. Try again.");
  assert.equal(checkFailureMessage(new ReadableRequestError(archiveGradeMessages.updated, 409), false), archiveGradeMessages.updated);
  assert.equal(checkFailureMessage(new ReadableRequestError(problemUpdatedMessage), false), problemUpdatedMessage);
});

test("browser and parser text never reaches the screen", () => {
  for (const reason of [offline(), timedOut(), new SyntaxError("Unexpected token '<', \"<html>\" is not valid JSON"), new Error("Load failed")])
    for (const saving of [false, true])
      assert.doesNotMatch(checkFailureMessage(reason, saving), /Failed to fetch|Unexpected token|JSON|Load failed|timed out/, `${reason}`);
});

test("a saved check that is still pending says it is not saved yet and that it will be sent again", () => {
  assert.equal(checkFailureMessage(offline(), true), `Can't connect. Check your internet. ${answerSaveRetry}`);
  assert.equal(checkFailureMessage(timedOut(), true), `The checker took too long. ${answerSaveRetry}`);
  assert.equal(checkFailureMessage(new ReadableRequestError("", 503), true), `The checker isn't working right now. ${answerSaveRetry}`);
  assert.equal(checkFailureMessage(new ReadableRequestError(practiceCheckMessages.minuteLimit, 429), true), `${practiceCheckMessages.minuteLimit} ${answerSaveRetry}`);
  assert.equal(checkFailureMessage(new ReadableRequestError(practiceCheckMessages.signedOut, 401), true), `${practiceCheckMessages.signedOut} ${answerSaveRetry}`);
  // One "try again" at most: the cause for a save does not ask the student to retry what the panel retries.
  for (const text of Object.values(failureCopy.answerSave.kinds)) assert.doesNotMatch(text, /try again/i, text);
});

test("a save refused for good, or a reply for other answers, promises no retry", () => {
  // A rolling 24 hours, so not "today".
  assert.equal(practiceCheckMessages.dailyLimit, "You've reached the limit for saved checks for now. You can still check without saving.");
  for (const words of [practiceCheckMessages.dailyLimit, practiceRouteMessages.disabledSave, practiceCheckMessages.mixedUp, practiceCheckMessages.reload, "Verify your email before saving checks."]) {
    assert.equal(checkFailureMessage(new SaveRejected(words), true), words);
    assert.doesNotMatch(checkFailureMessage(new SaveRejected(words), true), /try again shortly/);
  }
  assert.equal(checkFailureMessage(new ReceiptMismatch(), true), journalMessages.mixedUp);
});

test("the retry promise matches the pending save retrier", () => {
  // "We'll try again shortly": the first timer attempt comes within seconds and there are several.
  assert.ok(retryPolicy.delays[0] <= 5_000);
  assert.ok(retryPolicy.maxTimerAttempts >= 3);
  // The minute limit asks for 60 seconds with Retry-After. The retrier honours that much.
  assert.ok(retryPolicy.maxRetryAfterMs >= 60_000);
});

test("every new message follows the copy rules", () => {
  const texts = [
    answerSaveRetry, problemUpdatedMessage,
    ...Object.values(answerInputMessages), ...Object.values(journalMessages), ...Object.values(archiveGradeMessages),
    ...Object.values(archiveRequestMessages), ...Object.values(practiceCheckMessages), ...Object.values(practiceRouteMessages),
    ...Object.values(apiClientMessages), ...Object.values(archiveProgressMessages),
    ...Object.values(failureCopy.answerCheck.kinds), ...Object.values(failureCopy.answerSave.kinds), failureCopy.answerCheck.fallback, failureCopy.answerSave.fallback,
  ];
  for (const text of texts) {
    assert.doesNotMatch(text, /[—–;·•]|\s-\s/, text);
    assert.match(text, /^[A-Z].*[.]$/, text);
    assert.doesNotMatch(text, /\b(JSON|LaTeX|retry key|idempotency|origin|request body|recovery)\b/i, text);
  }
  // Only the panel's own retry note promises a retry.
  for (const text of texts.filter((text) => text !== answerSaveRetry)) assert.doesNotMatch(text, /we('|’)ll (try|retry)|automatically sent/i, text);
});

test("after a final refusal the line under the boxes says the check wasn't saved, not that it will sync", () => {
  const refusedLine = "This check wasn't saved. You can still use Check without saving.";
  const idle = { syncing: false, checking: false, checkSaves: false, stalled: false, refused: false };
  for (const stalled of [false, true]) assert.equal(pendingSaveLine({ ...idle, stalled, refused: true }), refusedLine);
  assert.equal(pendingSaveLine({ ...idle, syncing: true, refused: true }), "Saving your answer…");
  assert.equal(pendingSaveLine({ ...idle, checking: true, checkSaves: true, refused: true }), "Saving your answer…");
  assert.equal(pendingSaveLine(idle), "Your answer is saved on this device and will sync when you are back online.");
  assert.equal(pendingSaveLine({ ...idle, stalled: true }), "Your answer is still saved on this device. Press Check to send it again.");
  // Check without saving sends nothing to save, so the line keeps what it said.
  assert.equal(pendingSaveLine({ ...idle, checking: true, refused: true }), refusedLine);
  assert.equal(pendingSaveLine({ ...idle, checking: true, stalled: true }), "Your answer is still saved on this device. Press Check to send it again.");
  assert.equal(pendingSaveLine({ ...idle, checking: true }), "Your answer is saved on this device and will sync when you are back online.");
  assert.equal(isFinalRefusal(new SaveRejected("x")), true);
  assert.equal(isFinalRefusal(new ReceiptMismatch()), true);
  assert.equal(isFinalRefusal(new ReadableRequestError("", 503)), false);
  assert.doesNotMatch(refusedLine, /[—–;]|sync|send it again/);
});
