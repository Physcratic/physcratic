import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const checksum = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const direct = /^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/;
const isOid = value => typeof value === "string" && /^[1-9][0-9]{0,9}$/.test(value) && Number(value) <= 4294967295;

export function verifyQualificationApproval(bytes, signature, key, pins, now = Date.now()) {
  assert.ok(key.asymmetricKeyType === "ed25519" && checksum(key.export({ type: "spki", format: "der" })) === pins.reviewerSha256);
  assert.ok(signature.length === 64 && bytes.length <= 64 * 1024 * 1024 && verify(null, bytes, key, signature));
  const review = JSON.parse(bytes.toString("utf8"));
  assert.ok(review.version === 1 && ["rotate", "reconcile"].includes(review.phase) && review.phase === pins.phase);
  assert.ok(Number.isFinite(Date.parse(review.expiresAt)) && Date.parse(review.expiresAt) > now);
  assert.ok(digest.test(review.checkpointSha256) && review.checkpointSha256 === pins.checkpointSha256);
  for (const [actual, pinned, database] of [[review.source,pins.source,"forums_qualification"],
    [review.target,pins.target,"forums_qualification_restore"]]) {
    assert.deepEqual(actual, pinned);
    assert.ok(actual.database === database && isOid(actual.oid) && direct.test(actual.host) &&
      !/(?:^|[.-])pooler(?:[.-]|$)/.test(actual.host) && !actual.host.startsWith("ep-green-waterfall-b7qaw260."));
    assert.ok(/^br-[a-z0-9-]+$/.test(actual.branch) && /^[a-z0-9-]{1,96}$/.test(actual.project));
  }
  assert.ok(review.source.branch !== review.target.branch && review.source.host !== review.target.host &&
    review.source.oid !== review.target.oid, "Synthetic recovery target is not distinct.");
  assert.ok(uuid.test(review.permitEpoch) && uuid.test(review.proofGeneration));
  if (review.phase === "reconcile") {
    for (const name of ["sourceIntentSha256","successorIntentSha256","successorScopeSha256","custodySha256"]) {
      assert.ok(digest.test(review[name]));
    }
    assert.ok(uuid.test(review.deletionId) && typeof review.restoredScope === "object" && review.restoredScope !== null);
    assert.ok(review.sourceReceipt?.deletionId === review.deletionId &&
      ["complete","database-erased-cleanup-pending"].includes(review.sourceReceipt?.state) &&
      Number.isSafeInteger(review.sourceReceipt.pendingObjects) && review.sourceReceipt.pendingObjects >= 0 &&
      (review.sourceReceipt.pendingObjects === 0) === (review.sourceReceipt.state === "complete"));
    assert.ok(Array.isArray(review.paths) && Array.isArray(review.sourceScope?.paths) && Array.isArray(review.restoredScope.paths));
    for (const field of ["subjectFingerprint", "emailSha256", "evidenceSha256", "tallyReferences", "publications"]) {
      assert.ok(review.sourceScope[field] !== undefined);
      assert.deepEqual(review.restoredScope[field], review.sourceScope[field]);
    }
    for (const field of ["subjectFingerprint", "emailSha256", "evidenceSha256"]) {
      assert.ok(digest.test(review.sourceScope[field]));
    }
    assert.ok(review.restoredScope.permitEpoch === review.permitEpoch && uuid.test(review.sourceScope.permitEpoch));
    const pathKey = path => JSON.stringify([path.provider, path.pathname]);
    const original = new Map(review.sourceScope.paths.map(path => [pathKey(path), path]));
    const restored = new Map(review.restoredScope.paths.map(path => [pathKey(path), path]));
    assert.equal(original.size, review.sourceScope.paths.length);
    assert.equal(restored.size, review.restoredScope.paths.length);
    assert.equal(review.paths.length, original.size);
    const keys = new Set();
    for (const path of review.paths) {
      const key = pathKey(path);
      assert.ok(!keys.has(key) && typeof path.provider === "string" && typeof path.pathname === "string" &&
        typeof path.held === "boolean" && typeof path.reference === "string" && path.reference.trim().length > 0 &&
        (path.held ? path.disposition === "held" && digest.test(path.hold_sha256)
          : ["restore-outbox","external-pending"].includes(path.disposition) && path.hold_sha256 === null));
      const sourcePath = original.get(key);
      const restoredPath = restored.get(key);
      assert.ok(sourcePath && typeof sourcePath.revision_dependency === "boolean" &&
        path.held === sourcePath.held && path.hold_sha256 === sourcePath.hold_sha256);
      if (restoredPath) assert.deepEqual(restoredPath, sourcePath);
      if (path.held) assert.ok(restoredPath?.held && restoredPath.hold_sha256 === path.hold_sha256);
      else assert.ok(path.disposition === (restoredPath ? "restore-outbox" : "external-pending") && !restoredPath?.held);
      keys.add(key);
    }
    assert.ok([...restored.keys()].every(key => original.has(key)), "Unexpected restored cleanup obligation.");
  }
  return { review, sha256: checksum(bytes) };
}

async function bounded(path, maximum) {
  const file = await stat(path);
  assert.ok(file.isFile() && file.size <= maximum, "Review input has unexpected size.");
  const bytes = await readFile(path);
  assert.ok(bytes.length <= maximum, "Review input changed size.");
  return bytes;
}

async function main() {
  const [approval, signature, publicKey, approvalPins] = process.argv.slice(2);
  assert.ok(approval && signature && publicKey && approvalPins && process.argv.length === 6);
  const [bytes, signed, reviewer, pins] = await Promise.all([
    bounded(approval, 64 * 1024 * 1024), bounded(signature, 64), bounded(publicKey, 4096), bounded(approvalPins, 8192),
  ]);
  const result = verifyQualificationApproval(bytes, signed, createPublicKey(reviewer), JSON.parse(pins.toString("utf8")));
  process.stdout.write(`FORUMS_SYNTHETIC_APPROVAL_VERIFIED ${result.sha256}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(() => { process.stderr.write("Synthetic recovery approval differs. Keep the copy fenced.\n"); process.exitCode = 1; });
}
