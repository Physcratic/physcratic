import assert from "node:assert/strict";
import test from "node:test";
import { archiveProgressBodyError, archiveProgressInputError, archiveProgressMessages } from "./archive-progress-input";

const valid = { taskId: "ipho-2024-t1:a", notes: "my notes", answer: "4.9", reviewed: false };
const known = (taskId: string) => taskId === valid.taskId;

test("notes over the limit are named as too long, other bad input is not", () => {
  assert.equal(archiveProgressInputError(valid, known), null);
  assert.equal(archiveProgressInputError({ ...valid, notes: "x".repeat(12_000) }, known), null);
  assert.equal(archiveProgressInputError({ ...valid, notes: "x".repeat(12_001) }, known), archiveProgressMessages.notesTooLong);
  assert.equal(archiveProgressInputError({ ...valid, answer: "x".repeat(201) }, known), archiveProgressMessages.check);
  assert.equal(archiveProgressInputError({ ...valid, taskId: "unknown" }, known), archiveProgressMessages.check);
  assert.equal(archiveProgressInputError(null, known), archiveProgressMessages.check);
});

test("a body over the route limit is too long, a body that is not JSON asks for a reload", () => {
  assert.deepEqual(archiveProgressBodyError(new RangeError("Request body is too large")), { error: archiveProgressMessages.notesTooLong, status: 413 });
  assert.deepEqual(archiveProgressBodyError(new SyntaxError("Unexpected token")), { error: archiveProgressMessages.reload, status: 400 });
  assert.deepEqual(archiveProgressBodyError(new TypeError("bad utf-8")), { error: archiveProgressMessages.reload, status: 400 });
});
