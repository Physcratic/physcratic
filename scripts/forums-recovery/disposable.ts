import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, createHash, randomBytes, verify, type KeyObject } from "node:crypto";
import { closeSync, fsyncSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { Pool, PoolClient } from "pg";

const header = Buffer.from("Physcratic disposable Forums intent v1\n");
const maxBytes = 64 * 1024 * 1024;
const checksum = (value: Buffer) => createHash("sha256").update(value).digest("hex");
type Database = Pick<Pool | PoolClient, "query">;
export type ForumEntry = { relation: string; key: (number | string)[]; action: string; digest: string };
export type ForumPlan = {
  subject: string;
  caseId: string;
  kind: "ordinary" | "exceptional";
  inventory: ForumEntry[];
  reviewedRows: ForumEntry[];
  canonicalScope: string;
  custodySha256?: string;
};
type DatabaseIdentity = { database: string; oid: string; permitEpoch: string; proofGeneration: string };
type SourcePath = { provider: string; pathname: string; held: boolean; hold_sha256: string | null };
type Intent = {
  version: 1;
  source: DatabaseIdentity;
  plan: ForumPlan;
  subjectFingerprint: string;
  paths: SourcePath[];
  publications: unknown[];
  tallyReferences: string[];
};
type Copies = { primary: { record: string; key: string }; backup: { record: string; key: string } };

function boundedRead(path: string, max: number) {
  const file = statSync(path);
  assert.ok(file.isFile() && file.size <= max, "Invalid disposable custody file");
  const bytes = readFileSync(path);
  assert.ok(bytes.length <= max, "Invalid disposable custody file");
  return bytes;
}

function persist(path: string, bytes: Buffer) {
  const fd = openSync(path, "wx", 0o600);
  try { writeFileSync(fd, bytes); fsyncSync(fd); }
  finally { closeSync(fd); }
}

export function readForumIntent(copy: Copies["backup"], expected: string): Intent {
  const box = boundedRead(copy.record, maxBytes + header.length + 28);
  assert.ok(box.length > header.length + 28 && checksum(box) === expected && box.subarray(0, header.length).equals(header),
    "Forum custody checksum differs");
  const key = boundedRead(copy.key, 32);
  let plain: Buffer | undefined;
  try {
    assert.equal(key.length, 32, "Invalid Forum custody key");
    const cipher = createDecipheriv("aes-256-gcm", key, box.subarray(header.length, header.length + 12));
    cipher.setAAD(header);
    cipher.setAuthTag(box.subarray(header.length + 12, header.length + 28));
    plain = Buffer.concat([cipher.update(box.subarray(header.length + 28)), cipher.final()]);
    const record = JSON.parse(plain.toString("utf8")) as Intent;
    assert.equal(record.version, 1);
    assert.match(record.source.database, /^forum_fixture_[0-9a-f]{32}$/);
    return record;
  } finally { key.fill(0); plain?.fill(0); }
}

export function persistForumIntent(record: Intent, copies: Copies) {
  const { primary, backup } = copies;
  assert.equal(new Set([primary.record, primary.key, backup.record, backup.key]).size, 4);
  const plaintext = Buffer.from(JSON.stringify(record));
  const key = boundedRead(primary.key, 32);
  let box: Buffer;
  try {
    assert.ok(plaintext.length <= maxBytes && key.length === 32, "Invalid Forum custody input");
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(header);
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    box = Buffer.concat([header, nonce, cipher.getAuthTag(), encrypted]);
  } finally { key.fill(0); plaintext.fill(0); }
  const digest = checksum(box);
  persist(primary.record, box);
  persist(backup.record, box);
  for (const copy of [primary, backup]) {
    assert.ok(JSON.stringify(readForumIntent(copy, digest)) === JSON.stringify(record), "Custody copy differs");
  }
  return digest;
}

export async function identifyForumDatabase(db: Database): Promise<DatabaseIdentity> {
  const { rows: [identity] } = await db.query<DatabaseIdentity>(`
    SELECT current_database() AS database, d.oid::text, permit_epoch::text AS "permitEpoch",
           generation::text AS "proofGeneration"
    FROM pg_database d CROSS JOIN public.account_deletion_policy CROSS JOIN forum_fixture.proof_generation
    WHERE d.datname=current_database() AND inet_server_addr() IS NOT NULL
  `);
  assert.ok(identity);
  assert.match(identity.database, /^forum_fixture_[0-9a-f]{32}$/);
  return identity;
}

type Reconciliation = {
  version: 1;
  target: DatabaseIdentity;
  checkpointSha256: string;
  sourceIntent: string;
  custodySha256: string;
  sourceReceipt: { deletionId: string };
  sourcePaths: Array<SourcePath & { disposition: "restore-outbox" | "held" | "external-pending"; reference: string }>;
  tallyReferences: string[];
  expiresAt: string;
};

export async function verifyForumRecovery(db: Database, input: {
  approval: Buffer; signature: Buffer; reviewer: KeyObject; reviewerSha256: string;
  checkpointSha256: string; backup: Copies["backup"];
}) {
  await db.query("SELECT forum_fixture.assert_forum_fence()");
  assert.equal(checksum(input.reviewer.export({ type: "spki", format: "der" })), input.reviewerSha256);
  assert.ok(verify(null, input.approval, input.reviewer, input.signature), "Independent Forum approval is invalid");
  const approval = JSON.parse(input.approval.toString("utf8")) as Reconciliation;
  assert.equal(approval.version, 1);
  assert.ok(Number.isFinite(Date.parse(approval.expiresAt)) && Date.parse(approval.expiresAt) > Date.now(), "Recovery approval expired");
  assert.match(input.checkpointSha256, /^[a-f0-9]{64}$/);
  assert.equal(approval.checkpointSha256, input.checkpointSha256);
  assert.deepEqual(await identifyForumDatabase(db), approval.target);
  const intent = readForumIntent(input.backup, approval.custodySha256);
  assert.notEqual(intent.source.database, approval.target.database);
  assert.notEqual(intent.source.oid, approval.target.oid);
  assert.notEqual(intent.source.permitEpoch, approval.target.permitEpoch);
  assert.notEqual(intent.source.proofGeneration, approval.target.proofGeneration);
  assert.equal(intent.plan.caseId, approval.sourceReceipt.deletionId);
  const plan = { ...intent.plan, custodySha256: approval.custodySha256 };
  const { rows: [source] } = await db.query(`
    SELECT encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') AS digest
  `, [plan]);
  assert.equal(source.digest, approval.sourceIntent);
  const { rows: [row] } = await db.query("SELECT public.account_deletion_scope($1) AS scope", [intent.plan.subject]);
  assert.equal(row.scope.subjectFingerprint, intent.subjectFingerprint);
  assert.deepEqual(row.scope.tallyReferences, intent.tallyReferences);
  assert.deepEqual(row.scope.publications,intent.publications,"Restored publication rights differ");
  assert.deepEqual(approval.tallyReferences, intent.tallyReferences);
  const key = (path: SourcePath) => JSON.stringify([path.provider, path.pathname]);
  assert.equal(new Set(approval.sourcePaths.map(key)).size, approval.sourcePaths.length);
  const restorePaths = new Map<string, SourcePath>(row.scope.paths.map((path: SourcePath) => [key(path), path]));
  const sourcePaths = new Map(intent.paths.map(path => [key(path), path]));
  assert.equal(sourcePaths.size, intent.paths.length);
  assert.equal(approval.sourcePaths.length, sourcePaths.size);
  for (const { disposition, reference, ...path } of approval.sourcePaths) {
    const expected = sourcePaths.get(key(path));
    const restored = restorePaths.get(key(path));
    assert.ok(expected && reference.trim(), "Source cleanup approval is incomplete");
    assert.equal(path.held, expected.held);
    assert.equal(path.hold_sha256, expected.hold_sha256);
    if (expected.held) {
      assert.equal(disposition, "held");
      assert.ok(restored?.held && restored.hold_sha256 === expected.hold_sha256, "Source hold generation differs");
    } else {
      assert.equal(disposition, restored ? "restore-outbox" : "external-pending");
      assert.ok(!restored?.held, "New restore hold requires review");
    }
  }
  for (const restored of restorePaths.values()) {
    assert.ok(sourcePaths.has(key(restored)), "Unexpected restore obligation requires independent review");
  }
  return { plan, approval };
}

// A trusted disposable operator has already rearmed the verified plan with the
// new permit epoch and acquired any current exceptional approvals. Keep the
// connection pinned across fence check, disposition and commit.
export async function executeForumRecovery(db: Database, reviewed: Awaited<ReturnType<typeof verifyForumRecovery>>,
  restoredPlan: ForumPlan, proof: (string | null)[]) {
  const { plan, approval } = reviewed;
  assert.equal(restoredPlan.subject, plan.subject);
  assert.equal(restoredPlan.caseId, plan.caseId);
  assert.equal(restoredPlan.kind, plan.kind);
  assert.ok(JSON.stringify(restoredPlan.inventory) === JSON.stringify(plan.inventory), "Restored Forum inventory differs");
  assert.ok(JSON.stringify(restoredPlan.reviewedRows) === JSON.stringify(plan.reviewedRows), "Restored Forum review differs");
  assert.match(restoredPlan.custodySha256 ?? "", /^[a-f0-9]{64}$/);
  assert.ok(Date.parse(approval.expiresAt) > Date.now(), "Recovery approval expired");
  try {
    await db.query("BEGIN");
    await db.query("SELECT forum_fixture.assert_forum_fence()");
    assert.deepEqual(await identifyForumDatabase(db), approval.target);
    const { rows: [row] } = await db.query("SELECT forum_fixture.erase_account($1,$2,$3,$4) AS receipt", [restoredPlan,...proof]);
    assert.equal(row.receipt.deletionId, approval.sourceReceipt.deletionId);
    const { rows: obligations } = await db.query(`
      SELECT j.provider,j.pathname,h.provider IS NOT NULL AS held,j.state,
        encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex') AS hold_sha256
      FROM public.account_deletion_outbox j LEFT JOIN public.account_deletion_pending_upload h USING(provider,pathname)
      WHERE j.deletion_id=$1`, [row.receipt.deletionId]);
    const expected = new Map(approval.sourcePaths.filter(path=>path.disposition!=="external-pending")
      .map(path=>[JSON.stringify([path.provider,path.pathname]),path]));
    assert.equal(obligations.length, expected.size);
    for (const item of obligations) {
      const source = expected.get(JSON.stringify([item.provider,item.pathname]));
      assert.ok(source && ["pending","leased"].includes(item.state), "Restored cleanup obligation differs");
      assert.equal(item.held, source.held);
      assert.equal(item.hold_sha256, source.hold_sha256);
    }
    await db.query("COMMIT");
    return row.receipt;
  } catch(error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
