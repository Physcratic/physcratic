import assert from "node:assert/strict";
import test from "node:test";
import { COMPLETION_REFUSED_MESSAGES, completionRefusal } from "./completion-messages";

test("each refused completion status has its own message", () => {
  assert.match(COMPLETION_REFUSED_MESSAGES[completionRefusal(401)!], /signed out/);
  assert.match(COMPLETION_REFUSED_MESSAGES[completionRefusal(403)!], /email is verified/);
  assert.match(COMPLETION_REFUSED_MESSAGES[completionRefusal(404)!], /no longer available/);
  assert.match(COMPLETION_REFUSED_MESSAGES[completionRefusal(409)!], /another tab/);
  const texts = Object.values(COMPLETION_REFUSED_MESSAGES);
  assert.equal(new Set(texts).size, 4);
});

test("other statuses are not refusals, so the button stays and shows the save failure", () => {
  for (const status of [400, 429, 500, 503]) assert.equal(completionRefusal(status), null);
});

test("completion messages follow the copy rules", () => {
  for (const text of Object.values(COMPLETION_REFUSED_MESSAGES)) {
    assert.doesNotMatch(text, /[–—;·•]/);
    assert.match(text, /^[A-Z].*\.$/);
  }
});
