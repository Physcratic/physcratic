import assert from "node:assert/strict";
import test from "node:test";
import { DiscussionError, discussionLimitText } from "../components/community/discussions";
import { requestFailureMessage } from "../lib/request-failure";
import { failureCopy } from "../lib/request-failure-copy";

// lib/community/comments-api.ts refuses after 6 comments in a minute or 50 in a UTC day, and with moderation on
// lib/community/comment-moderation.ts refuses after 100 creates plus edits in a UTC day. The message covers all of them.
test("a discussion write over the limit says how long to wait, for both limits", () => {
  assert.equal(discussionLimitText, "Too many tries in a short time. Wait a minute and try again. If you've posted or edited a lot today, wait until midnight UTC.");
  const error = new DiscussionError(429);
  assert.equal(error.message, discussionLimitText);
  assert.equal(requestFailureMessage(error, failureCopy.discussionWrite), discussionLimitText);
});
