import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { verifyQualificationApproval } from "./verify-approval.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const source = { database: "forums_qualification", oid: "42", host: "ep-fictional-source.c-13.aws.neon.tech",
  project: "fictional-source", branch: "br-fictional-source" };
const target = { database: "forums_qualification_restore", oid: "43", host: "ep-fictional-restore.c-13.aws.neon.tech",
  project: "fictional-restore", branch: "br-fictional-restore" };
const pins = { phase: "reconcile", source, target, checkpointSha256: "1".repeat(64),
  reviewerSha256: createHash("sha256").update(publicKey.export({ type: "spki", format: "der" })).digest("hex") };
const path = { provider:"author", pathname:"solution-evidence/held", held:true, hold_sha256:"2".repeat(64), revision_dependency:false };
const deletionId = "12345678-1234-1234-1234-123456789012";
const scope = { subjectFingerprint:"3".repeat(64), emailSha256:"8".repeat(64), evidenceSha256:"9".repeat(64),
  permitEpoch:deletionId, tallyReferences:[], publications:[], paths:[path] };
const review = {
  version: 1, phase: pins.phase, source, target, checkpointSha256: pins.checkpointSha256,
  expiresAt: "2027-01-01T00:00:00Z", permitEpoch: deletionId, proofGeneration: deletionId,
  deletionId, sourceIntentSha256: "4".repeat(64), successorIntentSha256: "5".repeat(64),
  successorScopeSha256: "6".repeat(64), custodySha256: "7".repeat(64),
  sourceReceipt: { deletionId, state:"database-erased-cleanup-pending", pendingObjects:1 },
  sourceScope: scope, restoredScope: scope, paths:[{ ...path, disposition:"held", reference:"synthetic-owner-review" }],
};
const now = Date.parse("2026-12-20T00:00:00Z");
const encode = record => Buffer.from(JSON.stringify(record));
function approved(record, binding = pins) {
  const raw = encode(record);
  return verifyQualificationApproval(raw, sign(null, raw, privateKey), publicKey, binding, now);
}

test("accepts only the independently signed synthetic source, restore and exact outstanding obligations", () => {
  assert.deepEqual(approved(review).review, review);
  assert.throws(() => approved({ ...review, expiresAt:"2026-12-19T00:00:00Z" }));
  assert.throws(() => approved({ ...review, paths:[] }));
  assert.throws(() => approved({ ...review, restoredScope:{ ...scope, paths:[] } }));
  assert.throws(() => approved({ ...review, restoredScope:{ ...scope, evidenceSha256:"0".repeat(64) } }));
  assert.throws(() => approved({ ...review, restoredScope:{ ...scope, paths:[{ ...path, revision_dependency:true }] } }));
  assert.throws(() => approved({ ...review, paths:[{ ...review.paths[0], disposition:"external-pending" }] }));
  assert.throws(() => approved({ ...review, target:{ ...target, oid:source.oid } }));
  assert.throws(() => approved(review, { ...pins, reviewerSha256:"0".repeat(64) }));
  const altered = encode({ ...review, successorIntentSha256:"0".repeat(64) });
  assert.throws(() => verifyQualificationApproval(altered, sign(null, encode(review), privateKey), publicKey, pins, now));
});
