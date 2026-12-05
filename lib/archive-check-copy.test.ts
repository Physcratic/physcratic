import assert from "node:assert/strict";
import test from "node:test";
import { checkFailureText, connectionText, errorReplyText, failedCheckText, localCheckText, unreadableText, unsavedSuffix } from "./archive-check-copy";

const timeout = () => new DOMException("signal timed out", "TimeoutError");
const all = [...Object.values(checkFailureText), ...Object.values(localCheckText), unsavedSuffix];

test("a check that hits its 15 second limit says it took too long, not that you are offline", () => {
  assert.equal(connectionText(timeout()), "The checker took too long. Try again.");
  assert.equal(unreadableText(timeout()), "The checker took too long. Try again.");
});

test("a request that cannot reach the server says to check the internet", () => {
  assert.equal(connectionText(new TypeError("Failed to fetch")), "Can't connect. Check your internet and try again.");
  assert.equal(connectionText(new DOMException("aborted", "AbortError")), "Can't connect. Check your internet and try again.");
});

test("a reply that is not JSON, such as a 502 page, never shows the parse error", () => {
  let parseError: unknown;
  try { JSON.parse("<html>Bad gateway</html>"); } catch (reason) { parseError = reason; }
  assert.equal(unreadableText(parseError), "The checker didn't answer properly. Try again in a minute.");
  assert.doesNotMatch(unreadableText(parseError), /Unexpected|JSON|token/);
});

test("an error reply keeps the server's words, and one without words says the checker had a problem", () => {
  assert.equal(errorReplyText({ error: "Reload the page and try again." }), "Reload the page and try again.");
  for (const body of [{}, null, { error: 42 }, "text"]) assert.equal(errorReplyText(body), "The checker had a problem. Try again.");
});

test("a reply that is not a check of this problem asks to refresh the answer fields by the button's name", () => {
  assert.equal(checkFailureText.updated, "This problem was updated. Press Refresh answer fields, then check again.");
});

test("a failed save for a passing reason says it is not saved yet and that the page tries a few more times", () => {
  assert.equal(failedCheckText("Can't connect. Check your internet and try again.", true, false),
    "Can't connect. Check your internet and try again. We haven't saved it yet. We'll try a few more times while this page is open, or you can check without saving.");
});

test("a save the server rejected, and a check without saving, make no promise to try again", () => {
  assert.equal(failedCheckText("Saving checks is turned off right now. Use Check without saving.", true, true), "Saving checks is turned off right now. Use Check without saving.");
  assert.equal(failedCheckText("The checker had a problem. Try again.", false, false), "The checker had a problem. Try again.");
});

test("the local messages say what to do on this page", () => {
  assert.equal(localCheckText.empty, "Type an answer first.");
  assert.equal(localCheckText.tooLong, "One answer is too long or uses characters we can't check. Shorten it and try again.");
  assert.equal(localCheckText.noBackup, "This browser won't let us keep a backup, so we can't save this check. Use Check without saving and copy your answers before you leave.");
});

test("every message keeps the copy rules: no dashes between words, no semicolons", () => {
  for (const text of all) assert.doesNotMatch(text, /[–—;]|\s-\s/, text);
});
