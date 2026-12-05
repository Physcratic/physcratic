import assert from "node:assert/strict";
import test from "node:test";
import { DiscussionError, discussionLimitText } from "../components/community/discussions";
import { requestFailureMessage } from "../lib/request-failure";
import { failureCopy } from "../lib/request-failure-copy";

// lib/community/comments-api.ts refuses after 6 comments in a minute or 50 in a UTC day, so the message names both.
test("a discussion write over the limit says how long to wait, for both limits", () => {
  assert.equal(discussionLimitText, "Too many tries in a short time. Wait a minute and try again. If you've posted 50 comments today, wait until midnight UTC.");
  const error = new DiscussionError(429);
  assert.equal(error.message, discussionLimitText);
  assert.equal(requestFailureMessage(error, failureCopy.discussionWrite), discussionLimitText);
});
