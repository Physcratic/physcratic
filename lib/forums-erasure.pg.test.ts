import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Pool } from "pg";
import { forumContentReview } from "./forums-moderation-policy";

const connection = process.env.AUTHORING_TEST_DATABASE_URL;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const principal = "__physcratic_deleted_principal_v1__";
const execute = "SELECT forum_fixture.erase_account($1,$2,$3,$4) AS value";
const denied = { code: "42501" };
const stale = { code: "P0028" };
const unarmed = { code: "P0027" };
type Entry = { relation: string; action: string; digest: string; key: (string | number)[] };
type Plan = { subject: string; caseId: string; kind: "ordinary" | "exceptional"; inventory: Entry[]; reviewedRows: Entry[]; canonicalScope: string };
type Permit = { plan: Plan; intent: string; proof: (string | null)[] };

test("canonical 0029 and Forums erasure compose only in a disposable database", { skip: !connection }, async t => {
  const target = new URL(connection!);
  assert.match(target.protocol, /^postgres(?:ql)?:$/);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  assert.equal(target.search + target.hash, "");
  const suffix = randomUUID().replaceAll("-", "");
  const name = "forum_fixture_" + suffix;
  const recovery = "forum_fixture_" + randomUUID().replaceAll("-", "");
  const ownerRole = "forum_owner_" + suffix;
  const login = "forum_runtime_" + suffix;
  const password = randomUUID();
  const errors: Error[] = [];
  const tracked = (pool: Pool) => {
    pool.on("error", error => errors.push(error));
    return pool;
  };
  const control = tracked(new Pool({ connectionString: target.href, max: 2 }));
  const owned = (database: string) => {
    const url = new URL(target);
    url.pathname = "/" + database;
    return tracked(new Pool({ connectionString: url.href, options: "-c role=" + ownerRole, max: 4, statement_timeout: 5000 }));
  };
  const restrictedUrl = (database: string) => {
    const url = new URL(target);
    url.pathname = "/" + database;
    url.username = login;
    url.password = password;
    return url.href;
  };
  const assertCheckpointFenced = async () => {
    const client = new Client({ connectionString: restrictedUrl(recovery) });
    try { await assert.rejects(client.connect(), denied); }
    finally { await client.end(); }
  };
  let db: Pool | undefined, runtime: Pool | undefined, restored: Pool | undefined;
  try {
    await control.query(`CREATE ROLE ${ownerRole} NOLOGIN; CREATE ROLE ${login} LOGIN NOINHERIT PASSWORD '${password}'`);
    await control.query(`CREATE DATABASE ${name} OWNER ${ownerRole}`);
    db = owned(name);
    runtime = tracked(new Pool({ connectionString: restrictedUrl(name), max: 2, statement_timeout: 5000 }));
    const source = db;
    const app = runtime;
    const bootstrap = await source.connect();
    try {
      await bootstrap.query("SET search_path=public,pg_catalog");
      const { fixtureDDL } = await import("../scripts/authoring-release-production/package/test-fixture.mjs");
      for (const ddl of fixtureDDL()) await bootstrap.query(ddl);
      for (const file of (await readdir("migrations")).filter(file => /^00(?:[01]\d|2\d)_.*\.up\.sql$/.test(file)).toSorted()) {
        const sql = await readFile("migrations/" + file, "utf8");
        await bootstrap.query(/^BEGIN;/m.test(sql) ? sql : "BEGIN;\n" + sql + "\nCOMMIT;");
      }
      const sql = await readFile("tests/fixtures/forums-persistence.sql", "utf8");
      const moderation = await readFile("tests/fixtures/forums-moderation.sql", "utf8");
      const erasure = await readFile("tests/fixtures/forums-erasure.sql", "utf8");
      await bootstrap.query(sql.replace("/* FORUM_MODERATION */", () => moderation).replace("/* FORUM_ERASURE */", () => erasure));
    } finally { bootstrap.release(); }

    await source.query(`
      INSERT INTO account_deletion_policy VALUES(true,true,'Synthetic erasure','Synthetic basis','Synthetic operator',
        'Synthetic access','Synthetic review','Synthetic disposal',interval '1 day',interval '1 day',
        interval '1 hour',interval '1 day','TEST-ONLY',clock_timestamp());
      GRANT USAGE ON SCHEMA forum_fixture TO ${login};
      GRANT EXECUTE ON FUNCTION forum_fixture.create_post(text,uuid,text,text,text,jsonb,text),
        forum_fixture.create_reply(text,uuid,uuid,uuid,text,jsonb,text),forum_fixture.set_vote(text,uuid,uuid,boolean,text),
        forum_fixture.moderation_write(text,text,jsonb),forum_fixture.thread(uuid),
        forum_fixture.replies(uuid,uuid,integer,timestamptz,uuid) TO ${login};
    `);
    const call = async (pool: Pool, routine: string, args: unknown[]) =>
      (await pool.query(`SELECT ${routine}(${args.map((_, i) => "$" + (i + 1)).join(",")}) AS value`, args)).rows[0].value;
    const seed = async (id: string, staff = false) => {
      await source.query(`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$1,$2,true,now(),now())`, [id, id + "@example.invalid"]);
      await source.query(`INSERT INTO account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        VALUES('account-'||$1,$1,'credential',$1,'test-proof',now(),now())`, [id]);
      await source.query(`INSERT INTO session(id,"userId",token,"createdAt","updatedAt","expiresAt")
        VALUES('session-'||$1,$1,'session-'||$1,now(),now(),now()+interval '1 hour')`, [id]);
      if (staff) await source.query("INSERT INTO community_staff(user_id,role,reason) VALUES($1,'admin','Synthetic appointment')", [id]);
      return id;
    };
    const post = (actor: string, title = "Synthetic thread", body = "Independent content") =>
      call(app, "forum_fixture.create_post", [actor, randomUUID(), "physics", title, body, forumContentReview(title, body), "local"]);
    const reply = (actor: string, root: string, parent: string | null, body = "Independent descendant") =>
      call(app, "forum_fixture.create_reply", [actor, randomUUID(), root, parent, body, forumContentReview(null, body), "local"]);
    const vote = (actor: string, root: string, item: string | null) => call(app, "forum_fixture.set_vote", [actor, root, item, true, "local"]);
    const moderation = (actor: string, fields: object) => call(app, "forum_fixture.moderation_write", [actor, "local", {
      revision: 1, reviewVersion: 1, reason: "Synthetic private reason " + actor, ...fields,
    }]);
    const inventory = (pool: Pool, subject: string): Promise<Entry[]> => call(pool, "forum_fixture.erasure_inventory", [subject]);
    const ordinary = async (pool: Pool, subject: string, nonce = hash(randomUUID())) => {
      const proof = ["session-" + subject, "test-proof", nonce];
      const result = await call(pool, "account_deletion_open_request", [subject, ...proof]);
      return { id: result, proof };
    };
    const openException = async (pool: Pool, subject: string) => {
      const scope = await call(pool, "account_deletion_scope", [subject]);
      return call(pool, "account_deletion_open_exception", [
        subject, scope.subjectFingerprint, scope.emailSha256, hash(randomUUID()), new Date(Date.now() - 1000),
      ]);
    };
    const arm = async (pool: Pool, subject: string, id: string, proof: (string | null)[], kind: Plan["kind"], approve = false): Promise<Permit> => {
      const scope = await call(pool, "account_deletion_arm_scope", [id]);
      const rows = await inventory(pool, subject);
      const plan: Plan = { subject, caseId: id, kind, inventory: rows,
        reviewedRows: approve ? rows.filter(row => row.action.startsWith("review-")) : [],
        canonicalScope: scope.scopeSha256 };
      const intent = (await pool.query("SELECT encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') AS digest", [plan])).rows[0].digest;
      await call(pool, "account_deletion_arm", [id, subject, scope.scopeSha256, intent, new Date(Date.now() + 180_000)]);
      return { plan, intent, proof };
    };
    const apply = async (pool: Pool, permit: Permit) => (await pool.query(execute, [permit.plan, ...permit.proof])).rows[0].value;
    const absent = async (pool: Pool, subject: string) => {
      assert.equal((await pool.query(`SELECT EXISTS(SELECT FROM "user" WHERE id=$1)
        OR EXISTS(SELECT FROM session WHERE "userId"=$1) OR EXISTS(SELECT FROM account WHERE "userId"=$1)
        OR EXISTS(SELECT FROM community_staff WHERE user_id=$1)
        OR EXISTS(SELECT FROM forum_fixture.quota WHERE bucket='account:'||$1) AS present`, [subject])).rows[0].present, false);
    };

    const reader = await seed("forum-independent-reader");
    const first = await seed("forum-first-reviewer", true);
    const second = await seed("forum-second-reviewer", true);

    const operator = (pool: Pool, actor: string, action: string, fields: object) => call(pool, "account_deletion_evidence_control", [
      actor, "session-" + actor, "test-proof", action, { accessPurpose: "Synthetic independent review", ...fields },
    ]);
    const reviewCanonicalRows = async (subject: string) => {
      const rows = await operator(source, first, "inventory", { subjectId: subject });
      for (const row of rows) {
        const prepared = await operator(source, first, "prepare", {
          subjectId: subject, relation: row.relation_name, key: row.record_key, digest: row.digest,
          retainFields: [], replacement: {}, purpose: "erase", necessity: "Synthetic necessity",
          legalBasis: "Synthetic basis", responsibleOperator: "Synthetic operator", reviewCriteria: "Synthetic review",
          disposalCriteria: "Synthetic disposal", reviewAt: new Date(Date.now() + 600_000).toISOString(),
          expiresAt: new Date(Date.now() + 1_200_000).toISOString(),
        });
        await operator(source, second, "approve", { id: prepared.id });
      }
    };

    await t.test("ordinary erasure fences writers, scrubs authors and votes, and replays a lost acknowledgement", async () => {
      const subject = await seed("forum-ordinary-subject");
      const root = await post(subject, "Erased title", "Erased root text");
      const independent = await reply(reader, root, null);
      const otherRoot = await post(reader);
      const removedReply = await reply(subject, otherRoot, null, "Erased reply text");
      const survivor = await reply(reader, otherRoot, removedReply);
      const heldRoot = await post(subject, "Held thread", "https://fixture.invalid");
      await vote(subject, otherRoot, null);
      await vote(subject, root, independent);
      await vote(first, otherRoot, null);
      const opened = await ordinary(source, subject);
      let permit = await arm(source, subject, opened.id, opened.proof, "ordinary");
      await assert.rejects(apply(app, permit), denied);
      await assert.rejects(app.query("SELECT * FROM forum_fixture.moderation_evidence"), denied);
      await assert.rejects(app.query("SELECT forum_fixture.erasure_inventory($1)", [subject]), denied);
      await assert.rejects(app.query("SELECT forum_fixture.erase_reviewed_rows($1,'[]','[]')", [subject]), denied);
      await assert.rejects(call(source, "account_deletion_execute", [subject, ...opened.proof]), stale);

      const writer = await source.connect();
      try {
        await writer.query("BEGIN");
        await writer.query("SELECT forum_fixture.set_vote($1,$2,NULL,true,'local')", [second, root]);
        await assert.rejects(apply(source, permit), { code: "55P03" });
        await writer.query("COMMIT");
      } finally { await writer.query("ROLLBACK"); writer.release(); }
      await assert.rejects(apply(source, permit), stale);
      await call(source, "account_deletion_disarm", [opened.id, permit.intent]);
      permit = await arm(source, subject, opened.id, opened.proof, "ordinary");

      const eraser = await source.connect();
      let posting: Promise<unknown>, voting: Promise<unknown>, reviewing: Promise<unknown>;
      try {
        await eraser.query("BEGIN");
        await eraser.query(execute, [permit.plan, ...permit.proof]); // discard the response
        posting = assert.rejects(post(subject), denied);
        voting = assert.rejects(vote(subject, otherRoot, null), denied);
        reviewing = assert.rejects(moderation(first, { op: "review", postId: root, decision: "hidden" }), { code: "P0409" });
        let waiting = 0;
        for (let attempt = 0; attempt < 40 && waiting !== 2; attempt++) {
          waiting = (await control.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE usename=$1 AND wait_event_type='Lock'", [login])).rows[0].count;
          if (waiting !== 2) await delay(25);
        }
        assert.equal(waiting, 2);
        await eraser.query("COMMIT");
      } finally { await eraser.query("ROLLBACK"); eraser.release(); }
      await Promise.all([posting!, voting!, reviewing!]);

      const receipt = await apply(source, permit);
      assert.deepEqual(await apply(source, { ...permit, proof: [null, null, permit.proof[2]] }), receipt);
      await assert.rejects(apply(source, { ...permit, proof: [null, null, hash(randomUUID())] }), unarmed);
      assert.equal((await source.query("SELECT count(*)::int AS count FROM account_deletion_receipt_store WHERE id=$1", [opened.id])).rows[0].count, 1);
      await absent(source, subject);
      const tombstones = (await source.query(`SELECT author_id,body,visibility,created_at,encode(original_digest,'hex') AS digest
        FROM forum_fixture.post WHERE id=ANY($1) ORDER BY visibility`, [[root, heldRoot]])).rows;
      assert.deepEqual(tombstones.map(row => [row.author_id,row.body,row.visibility,row.created_at.toISOString(),row.digest]),
        ["held", "visible"].map(visibility => [principal,null,visibility,"1970-01-01T00:00:00.000Z","0".repeat(64)]));
      assert.equal((await call(app, "forum_fixture.thread", [root])).deleted, true);
      assert.equal(await call(app, "forum_fixture.thread", [heldRoot]), null);
      const thread = await call(app, "forum_fixture.replies", [otherRoot, removedReply, 12, null, null]);
      assert.equal(thread[0].id, survivor);
      assert.equal((await source.query("SELECT score FROM forum_fixture.post WHERE id=$1", [otherRoot])).rows[0].score, 1);
      assert.equal((await source.query("SELECT score FROM forum_fixture.reply WHERE id=$1", [independent])).rows[0].score, 0);
    });

    await t.test("exceptional erasure requires two live approvals and exact mixed records, and preserves structural decisions", async () => {
      const subject = await seed("forum-exceptional-subject", true);
      await reviewCanonicalRows(subject);
      const root = await post(reader);
      const branch = await reply(reader, root, null);
      const privateDescendant = await reply(first, root, branch, "Independent hidden descendant");
      const privateRoot = await post(subject, "Held appeal target", "https://fixture.invalid");
      const hiddenRoot = await post(subject, "Independent hidden branch parent", "Private after review");
      const hiddenSurvivor = await reply(reader, hiddenRoot, null);
      await moderation(first, { op: "review", postId: hiddenRoot, decision: "hidden" });
      const appeal = await moderation(subject, { op: "appeal", postId: privateRoot, requestId: randomUUID() });
      const reported = await moderation(subject, { op: "report", postId: root, requestId: randomUUID() });
      const report = await moderation(reader, { op: "report", postId: await post(first), requestId: randomUUID() });
      const reviewTarget = (await source.query("SELECT post_id FROM forum_fixture.moderation_case WHERE id=$1", [report.id])).rows[0].post_id;
      await moderation(subject, { op: "resolve-report", postId: reviewTarget, caseId: report.id, caseVersion: 1, decision: "actioned" });
      await moderation(subject, { op: "review", postId: root, replyId: branch, decision: "hidden" });
      const reviewerAppeal = await moderation(reader, { op: "appeal", postId: root, replyId: branch,
        reviewVersion: 2, requestId: randomUUID() });
      const id = await openException(source, subject);
      const approve = (actor: string, permit: Permit) => operator(source, actor, "approve-exception", { id, intentSha256: permit.intent });
      const evidence = (await source.query("SELECT id FROM forum_fixture.moderation_evidence WHERE post_id=$1", [privateRoot])).rows[0].id;
      let permit = await arm(source, subject, id, [null,null,null], "exceptional");
      await assert.rejects(apply(source, permit), stale);
      await call(source, "account_deletion_disarm", [id, permit.intent]);
      await source.query("INSERT INTO forum_fixture.erasure_evidence_hold VALUES($1)", [evidence]);
      permit = await arm(source, subject, id, [null,null,null], "exceptional", true);
      await assert.rejects(apply(source, permit), stale);
      await call(source, "account_deletion_disarm", [id, permit.intent]);
      await source.query("UPDATE forum_fixture.erasure_evidence_hold SET active=false WHERE evidence_id=$1", [evidence]);

      permit = await arm(source, subject, id, [null,null,null], "exceptional", true);
      assert.deepEqual(await approve(first, permit), { approvals: 1 });
      await assert.rejects(apply(source, permit), denied);
      assert.equal((await source.query("SELECT author_id FROM forum_fixture.post WHERE id=$1",[privateRoot])).rows[0].author_id, subject);
      assert.deepEqual(await approve(second, permit), { approvals: 2 });
      await assert.rejects(apply(source, { ...permit, plan: { ...permit.plan, reviewedRows: [] } }), unarmed);
      const receipt = await apply(source, permit);
      assert.deepEqual(await apply(source, permit), receipt);
      await absent(source, subject);
      const rows = (await source.query(`SELECT id,state,stale_basis,reason,resolver_id,original_reviewer FROM forum_fixture.moderation_case WHERE id=ANY($1)`,
        [[reported.id,report.id,appeal.id,reviewerAppeal.id]])).rows;
      assert.equal(rows.length, 4);
      for (const row of rows) {
        assert.equal(row.reason, "[removed]");
        assert.equal(row.resolver_id, null);
        assert.equal(row.original_reviewer, null);
        assert.equal(row.state, row.id === report.id ? "actioned" : "superseded");
        assert.equal(row.stale_basis, row.id === report.id ? null : "account-erasure");
      }
      assert.deepEqual((await source.query("SELECT reviewer_id,visibility,body FROM forum_fixture.reply WHERE id=$1", [branch])).rows,
        [{ reviewer_id: principal, visibility: "hidden", body: "Independent descendant" }]);
      assert.equal(await call(app, "forum_fixture.replies", [root, branch, 12, null, null]), null);
      assert.equal(await call(app, "forum_fixture.thread", [hiddenRoot]), null);
      assert.deepEqual((await source.query("SELECT author_id,deleted,visibility FROM forum_fixture.post WHERE id=$1", [hiddenRoot])).rows,
        [{ author_id: principal, deleted: true, visibility: "hidden" }]);
      assert.equal((await source.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [hiddenSurvivor])).rows[0].body, "Independent descendant");
      assert.equal((await source.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [privateDescendant])).rows[0].body, "Independent hidden descendant");
      assert.equal((await source.query("SELECT count(*)::int AS count FROM forum_fixture.moderation_evidence WHERE post_id=ANY($1)",
        [[root,reviewTarget,privateRoot]])).rows[0].count, 0);
    });

    await t.test("a pre-erasure checkpoint stays fenced through ordinary and exceptional reconciliation", async () => {
      const originals = [];
      const previousEpoch = (await source.query("SELECT permit_epoch FROM account_deletion_policy")).rows[0].permit_epoch;
      const approve = async (pool: Pool, permit: Permit) => {
        for (const actor of [first, second]) {
          await operator(pool, actor, "approve-exception", { id: permit.plan.caseId, intentSha256: permit.intent });
        }
      };
      for (const kind of ["ordinary", "exceptional"] as const) {
        const subject = await seed("forum-restored-" + kind, true);
        await reviewCanonicalRows(subject);
        const root = await post(subject, "Restored private title", "Restored private text");
        const independent = await reply(reader, root, null);
        const otherRoot = await post(reader);
        await vote(subject, otherRoot, null);
        const opened = kind === "ordinary" ? await ordinary(source, subject)
          : { id: await openException(source, subject), proof: [null,null,null] };
        const original = await arm(source, subject, opened.id, opened.proof, kind);
        if (kind === "exceptional") await approve(source, original);
        originals.push({ original, root, independent, otherRoot });
      }

      await Promise.all([source.end(), app.end()]);
      db = runtime = undefined;
      await control.query(`CREATE DATABASE ${recovery} WITH TEMPLATE ${name} OWNER ${ownerRole} ALLOW_CONNECTIONS false`);
      await control.query(`REVOKE CONNECT ON DATABASE ${recovery} FROM PUBLIC`);
      await control.query(`ALTER DATABASE ${recovery} ALLOW_CONNECTIONS true`);
      const currentSource = owned(name);
      db = currentSource;
      restored = owned(recovery);
      const checkpoint = restored;
      await assertCheckpointFenced();
      const epoch = await call(checkpoint, "account_deletion_fence_restored_permits", []);
      assert.notEqual(epoch, previousEpoch);
      const { privateKey, publicKey } = generateKeyPairSync("ed25519");

      for (const { original, root, independent, otherRoot } of originals) {
        const { subject, caseId, kind } = original.plan;
        const sourceReceipt = await apply(currentSource, original);
        await absent(currentSource, subject);
        assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.post WHERE id=$1", [root])).rows[0].body, "Restored private text");
        await assert.rejects(apply(checkpoint, original), stale);
        await assert.rejects(apply(checkpoint, { ...original, plan: { ...original.plan, canonicalScope: "edited" } }), unarmed);

        // Model approval outside both databases. The existing recovery package
        // cannot consume a Forum disposition or reconcile exceptional 0029.
        assert.equal(sourceReceipt.deletionId, caseId);
        const sourceProof = (await currentSource.query<{ arm_intent_sha256: string }>(`SELECT arm_intent_sha256 FROM account_deletion_receipt_store
          WHERE id=$1 AND expires_at>clock_timestamp()`, [caseId])).rows[0].arm_intent_sha256;
        assert.equal(sourceProof, original.intent);
        const approval = { database: recovery, epoch, sourceIntent: sourceProof, sourceReceipt, inventory: original.plan.inventory };
        const approvalBytes = (payload: typeof approval) => Buffer.from(JSON.stringify(payload));
        const signature = sign(null, approvalBytes(approval), privateKey);
        const checkApproval = async (record: typeof approval) => {
          assert.ok(verify(null, approvalBytes(record), publicKey, signature));
          assert.equal(record.database, recovery);
          assert.equal((await checkpoint.query("SELECT permit_epoch FROM account_deletion_policy")).rows[0].permit_epoch, record.epoch);
          assert.deepEqual(await inventory(checkpoint, subject), record.inventory);
        };
        await assert.rejects(checkApproval({ ...approval, epoch: randomUUID() }));
        await checkApproval(approval);
        await call(checkpoint, "account_deletion_disarm", [caseId, original.intent]);
        const reconciled = await arm(checkpoint, subject, caseId, original.proof, kind);
        assert.notEqual(reconciled.plan.canonicalScope, original.plan.canonicalScope);
        assert.notEqual(reconciled.intent, original.intent);
        if (kind === "exceptional") {
          await assert.rejects(apply(checkpoint, reconciled), denied);
          await approve(checkpoint, reconciled);
        }
        const recovered = await apply(checkpoint, reconciled);
        assert.deepEqual(await apply(checkpoint, reconciled), recovered);
        await absent(checkpoint, subject);
        assert.equal((await checkpoint.query("SELECT score FROM forum_fixture.post WHERE id=$1", [otherRoot])).rows[0].score, 0);
        const rootRow = (await checkpoint.query("SELECT author_id,body FROM forum_fixture.post WHERE id=$1", [root])).rows[0];
        assert.deepEqual(rootRow, { author_id: principal, body: null });
        assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [independent])).rows[0].body, "Independent descendant");
      }
      await assertCheckpointFenced();
    });
  } finally {
    await Promise.all([db?.end(), runtime?.end(), restored?.end()]);
    for (const database of [recovery, name]) await control.query(`DROP DATABASE IF EXISTS ${database}`);
    for (const role of [login, ownerRole]) await control.query(`DROP ROLE IF EXISTS ${role}`);
    await control.end();
  }
  assert.deepEqual(errors, []);
});
