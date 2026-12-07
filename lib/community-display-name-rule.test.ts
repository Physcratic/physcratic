import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DISPLAY_NAME_CLIENT_MAX, DISPLAY_NAME_TOO_LONG, displayNameError } from "./community/display-name-rule";
import { profilePatchSchema } from "./community/profile-contracts";

describe("display name client rule", () => {
  it("allows a changed name of 30 characters or fewer, and an empty name", () => {
    assert.equal(DISPLAY_NAME_CLIENT_MAX, 30);
    assert.equal(displayNameError("Bob", ""), "");
    assert.equal(displayNameError("b".repeat(30), "Jeff"), "");
    assert.equal(displayNameError("", "Jeff"), "");
  });
  it("refuses a changed name longer than 30 characters", () => {
    assert.equal(displayNameError("b".repeat(31), ""), DISPLAY_NAME_TOO_LONG);
    assert.equal(displayNameError("b".repeat(31), "Bob"), DISPLAY_NAME_TOO_LONG);
    assert.equal(DISPLAY_NAME_TOO_LONG, "Use 30 characters or fewer for your display name.");
  });
  it("keeps a longer saved name when it is not changed, but not an edit of it", () => {
    const saved = "Jeff ".repeat(10).trim();
    assert.ok([...saved].length > 30);
    assert.equal(displayNameError(saved, saved), "");
    assert.equal(displayNameError(`${saved}x`, saved), DISPLAY_NAME_TOO_LONG);
    assert.equal(displayNameError(saved.slice(0, 40), saved), DISPLAY_NAME_TOO_LONG);
  });
  it("lets a saved 45 character name stay unchanged through an unrelated save", () => {
    const saved = `${"Jeff ".repeat(9).trim()}s`;
    assert.equal([...saved].length, 45);
    const form = { handle: "jeff_45", displayName: saved, bio: "Changed biography", educationLevel: "university" as const, favoriteTopicIds: [] };
    assert.equal(displayNameError(form.displayName, saved), "");
    const parsed = profilePatchSchema.safeParse(form);
    assert.equal(parsed.success, true);
    assert.equal(parsed.success && parsed.data.displayName, saved, "the name is sent exactly as saved, never truncated or trimmed");
  });
  it("counts code points like the server", () => {
    assert.equal(displayNameError("😀".repeat(30), ""), "");
    assert.equal(displayNameError("😀".repeat(31), ""), DISPLAY_NAME_TOO_LONG);
  });
  it("leaves the server limit at 80", () => {
    assert.equal(profilePatchSchema.safeParse({ displayName: "b".repeat(80) }).success, true);
    assert.equal(profilePatchSchema.safeParse({ displayName: "b".repeat(81) }).success, false);
  });
});
