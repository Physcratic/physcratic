import assert from "node:assert/strict";
import test from "node:test";
import { studioReturnPath } from "../lib/studio-entry";
test("Studio resumes known creation destinations through sign in", () => {
  assert.equal(studioReturnPath({ tool: "contest" }), "/dashboard/author?tool=contest");
  assert.equal(studioReturnPath({ new: "parts" }), "/dashboard/author?new=parts");
  const draft = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  assert.equal(studioReturnPath({ draft, new: "1" }), "/dashboard/author?draft=" + draft);
  assert.equal(studioReturnPath({ tool: "https://example.org", draft: "bad" }), "/dashboard/author");
});
