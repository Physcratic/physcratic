import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { join } from "node:path";
import { installForumFixture, forumFixtureGrant } from "../scripts/forums-persistence/disposable";
import { ForumRecoveryConnection, identifyForumDatabase, persistForumIntent, type ForumPlan, type VerifiedForumRecovery } from "../scripts/forums-recovery/disposable";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Pool, type QueryResult, type QueryResultRow } from "pg";
import { forumContentReview } from "./forums-moderation-policy";

const connection = process.env.AUTHORING_TEST_DATABASE_URL;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const principal = "__physcratic_deleted_principal_v1__";
const execute = "SELECT forum_fixture.erase_account($1,$2,$3,$4) AS value";
const denied = { code: "42501" };
const stale = { code: "P0028" };
const unarmed = { code: "P0027" };
type Entry = { relation: string; action: string; digest: string; key: (string | number)[] };
type Plan = ForumPlan;
type Permit = { plan: Plan; intent: string; proof: (string | null)[] };
type HarnessQuery = <Row extends QueryResultRow = QueryResultRow>(sql: string, values?: unknown[]) => Promise<QueryResult<Row>>;
type HarnessDatabase = { query: HarnessQuery; connect: () => Promise<{ query: HarnessQuery; release: () => void }> };

test("canonical 0029 and Forums erasure compose only in a disposable database", { skip: !connection }, async t => {
  const target = new URL(connection!);
  assert.match(target.protocol, /^postgres(?:ql)?:$/);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  assert.equal(target.search + target.hash, "");
  let equivalentInventories = 0;
  const suffix = randomUUID().replaceAll("-", "");
  const name = "forum_fixture_" + suffix;
  const recovery = "forum_fixture_" + randomUUID().replaceAll("-", "");
  const ownerRole = "forum_owner_" + suffix;
  const login = "forum_runtime_" + suffix;
  const password = randomUUID();
  const maintenancePassword = randomUUID(), erasurePassword = randomUUID();
  const maintenanceRole = name + "_maint";
  const erasureRole = name + "_erase";
  const errors: Error[] = [];
  const tracked = (pool: Pool) => {
    pool.on("error", error => errors.push(error));
    return pool;
  };
  const control = tracked(new Pool({ connectionString: target.href, max: 2 }));
  const owned = (database: string) => {
    const url = new URL(target);
    url.pathname = "/" + database;
    return tracked(new Pool({ connectionString: url.href, options: "-c role=" + ownerRole, max: 4, statement_timeout: 5000, idleTimeoutMillis: 0 }));
  };
  const restrictedUrl = (database: string) => {
    const url = new URL(target);
    url.pathname = "/" + database;
    url.username = login;
    url.password = password;
    return url.href;
  };
  const assertCheckpointFenced = async (expected = denied) => {
    const client = new Client({ connectionString: restrictedUrl(recovery) });
    try { await assert.rejects(client.connect(), expected); }
    finally { await client.end(); }
  };
  let db: Pool | undefined, runtime: Pool | undefined;
  try {
    await control.query(`CREATE ROLE ${ownerRole} NOLOGIN; CREATE ROLE ${login} LOGIN NOINHERIT PASSWORD '${password}'`);
    await control.query(`CREATE DATABASE ${name} OWNER ${ownerRole}`);
    db = owned(name);
    runtime = tracked(new Pool({ connectionString: restrictedUrl(name), max: 2, statement_timeout: 5000 }));
    let source = db;
    let app = runtime;
    const bootstrap = await source.connect();
    try {
      await bootstrap.query("SET search_path=public,pg_catalog");
      const { fixtureDDL } = await import("../scripts/authoring-release-production/package/test-fixture.mjs");
      for (const ddl of fixtureDDL()) await bootstrap.query(ddl);
      // Rehearse with canonical 0031 alongside 0029. The pending 0030 proposal is separate.
      for (const file of (await readdir("migrations")).filter(file => /^00(?:[012]\d|31)_.*\.up\.sql$/.test(file)).toSorted()) {
        const sql = await readFile("migrations/" + file, "utf8");
        await bootstrap.query(/^BEGIN;/m.test(sql) ? sql : "BEGIN;\n" + sql + "\nCOMMIT;");
      }
      await installForumFixture(bootstrap);
      // Preserve the accepted discovery algorithm. Apply only the orthogonal
      // admission scope and the projection that omits derived visibility counts.
      const accepted = await readFile("tests/fixtures/forums-erasure-reference.sql", "utf8");
      const reference = accepted
        .replace("CREATE FUNCTION erasure_inventory(", "CREATE FUNCTION forum_fixture.erasure_inventory_reference(")
        .replace("erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject\n  IN",
          "erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject,forum_admission.window,forum_admission.bucket,proof_generation,authorization_proof\n  IN")
        .replace("to_jsonb(p) AS data", "to_jsonb(p)-'public_children' AS data")
        .replace("jsonb_build_array(r.id),to_jsonb(r),", "jsonb_build_array(r.id),to_jsonb(r)-'public_children',")
        .replace("  UNION ALL SELECT 'moderation_case'",
          "  UNION ALL SELECT 'admission_bucket',jsonb_build_array(b.lane),jsonb_build_array(to_jsonb(b),w.started),'remove-admission'\n" +
          "   FROM forum_admission.bucket b JOIN forum_admission.window w USING(lane) WHERE b.account_id=subject\n" +
          "  UNION ALL SELECT 'authorization_proof',jsonb_build_array(encode(p.digest,'hex')),to_jsonb(p),'remove-proof'\n" +
          "   FROM authorization_proof p WHERE p.actor_id=subject\n" +
          "  UNION ALL SELECT 'moderation_case'");
      await bootstrap.query(reference);
      await bootstrap.query("REVOKE ALL ON FUNCTION forum_fixture.erasure_inventory_reference(text) FROM PUBLIC");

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
    const call = async (pool: HarnessDatabase, routine: string, args: unknown[]) =>
      (await pool.query(`SELECT ${routine}(${args.map((_, i) => "$" + (i + 1)).join(",")}) AS value`, args)).rows[0].value;
    await assert.rejects(app.query(execute, [{}, "synthetic", "synthetic", "synthetic"]), { code: "42501" });
    await assert.rejects(call(app, "forum_fixture.erase_reviewed_rows", ["synthetic", [], []]), { code: "42501" });
    await assert.rejects(app.query("SELECT * FROM forum_fixture.erasure_evidence_hold"), { code: "42501" });
    await assert.rejects(call(app, "forum_fixture.erasure_inventory_reference", ["synthetic"]), { code: "42501" });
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
    const inventory = async (pool: HarnessDatabase, subject: string): Promise<Entry[]> => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows: [pair] } = await client.query<{ approved: string; candidate: string }>(`
          SELECT forum_fixture.erasure_inventory_reference($1)::text AS approved,
                 forum_fixture.erasure_inventory($1)::text AS candidate`, [subject]);
        assert.ok(pair.approved === pair.candidate, "the complete ordered scope and digests differ from the accepted reference");
        equivalentInventories++;
        // Arm the accepted bytes. Optimized execution has to consume the same
        // exact scope and independent review to produce a replayable receipt.
        return JSON.parse(pair.approved);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    };
    const ordinary = async (pool: HarnessDatabase, subject: string, nonce = hash(randomUUID())) => {
      const proof = ["session-" + subject, "test-proof", nonce];
      const result = await call(pool, "account_deletion_open_request", [subject, ...proof]);
      return { id: result, proof };
    };
    const openException = async (pool: HarnessDatabase, subject: string) => {
      const scope = await call(pool, "account_deletion_scope", [subject]);
      return call(pool, "account_deletion_open_exception", [
        subject, scope.subjectFingerprint, scope.emailSha256, hash(randomUUID()), new Date(Date.now() - 1000),
      ]);
    };
    const preparePermit = async (pool: HarnessDatabase, subject: string, id: string, proof: (string | null)[], kind: Plan["kind"],
      approval: boolean | Pick<Plan, "inventory" | "reviewedRows"> = false,
      custody?: (plan: Plan) => Promise<string>, compareReference = true): Promise<Permit> => {
      const scope = await call(pool, "account_deletion_arm_scope", [id]);
      const rows: Entry[] = compareReference ? await inventory(pool, subject) : await call(pool,"forum_fixture.erasure_inventory",[subject]);
      if (typeof approval === "object") assert.deepEqual(rows, approval.inventory);
      const plan: Plan = { subject, caseId: id, kind, inventory: rows,
        reviewedRows: typeof approval === "object" ? approval.reviewedRows
          : approval ? rows.filter(row => row.action.startsWith("review-")) : [],
        canonicalScope: scope.scopeSha256 };
      if (custody) plan.custodySha256 = await custody(plan);
      const intent = (await pool.query("SELECT encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') AS digest", [plan])).rows[0].digest;
      return { plan, intent, proof };
    };
    const armPrepared = async (pool: HarnessDatabase, permit: Permit) => {
      const { plan, intent } = permit;
      await call(pool, "account_deletion_arm", [plan.caseId, plan.subject, plan.canonicalScope, intent, new Date(Date.now() + 180_000)]);
      return permit;
    };
    const arm = async (...args: Parameters<typeof preparePermit>) => armPrepared(args[0], await preparePermit(...args));
    const apply = async (pool: HarnessDatabase, permit: Permit) => (await pool.query(execute, [permit.plan, ...permit.proof])).rows[0].value;
    const absent = async (pool: HarnessDatabase, subject: string) => {
      assert.equal((await pool.query(`SELECT EXISTS(SELECT FROM "user" WHERE id=$1)
        OR EXISTS(SELECT FROM session WHERE "userId"=$1) OR EXISTS(SELECT FROM account WHERE "userId"=$1)
        OR EXISTS(SELECT FROM community_staff WHERE user_id=$1)
        OR EXISTS(SELECT FROM forum_fixture.quota WHERE bucket='account:'||$1)
        OR EXISTS(SELECT FROM forum_fixture.authorization_proof WHERE actor_id=$1)
        OR EXISTS(SELECT FROM forum_admission.bucket WHERE account_id=$1) AS present`, [subject])).rows[0].present, false);
    };
    const visibilityMatches = async (pool: HarnessDatabase) => {
      const { rows } = await pool.query(`SELECT NOT EXISTS (
        SELECT FROM forum_fixture.post WHERE (public_children>0)<>forum_fixture.has_visible_contributions(id,NULL)
        UNION ALL
        SELECT FROM forum_fixture.reply WHERE (public_children>0)<>forum_fixture.has_visible_contributions(post_id,id)
      ) AS valid`);
      assert.equal(rows[0].valid, true);
    };

    const reader = await seed("forum-independent-reader");
    const first = await seed("forum-first-reviewer", true);
    const second = await seed("forum-second-reviewer", true);

    await t.test("Forum database work scales on disposable catalogue and erasure fixtures", async (benchmark) => {
      const { qualifyForumScale } = await import("../tests/forums-scale");
      await qualifyForumScale(benchmark, source, second, reader, first);
    });

    const operator = (pool: HarnessDatabase, actor: string, action: string, fields: object) => call(pool, "account_deletion_evidence_control", [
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
      const reserve = (actor: string) => call(source, "forum_admission.reserve", ["mutation", null, actor]);
      await reserve(subject);
      await reserve(reader);
      const opened = await ordinary(source, subject);
      let permit = await arm(source, subject, opened.id, opened.proof, "ordinary");
      assert.ok(permit.plan.inventory.some(row => row.relation === "admission_bucket" && row.action === "remove-admission"));
      await reserve(subject);
      await assert.rejects(apply(source, permit), stale);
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
        const fenceStarted = performance.now();
        await eraser.query("BEGIN");
        await eraser.query(execute, [permit.plan, ...permit.proof]); // discard the response
        t.diagnostic(`Ordinary erasure under fence completed its statement in ${(performance.now() - fenceStarted).toFixed(1)} ms`);
        posting = assert.rejects(post(subject), denied);
        voting = assert.rejects(vote(subject, otherRoot, null), denied);
        reviewing = assert.rejects(moderation(first, { op: "review", postId: root, decision: "hidden" }), { code: "P0409" });
        const contentionStarted = performance.now();
        let waiting = 0;
        for (let attempt = 0; attempt < 40 && waiting !== 2; attempt++) {
          waiting = (await control.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE usename=$1 AND wait_event_type='Lock'", [login])).rows[0].count;
          if (waiting !== 2) await delay(25);
        }
        assert.equal(waiting, 2);
        t.diagnostic(`Two restricted LOGIN writers observed waiting after ${(performance.now() - contentionStarted).toFixed(1)} ms`);
        await eraser.query("COMMIT");
        t.diagnostic(`Ordinary erasure fence held through commit for ${(performance.now() - fenceStarted).toFixed(1)} ms`);
      } finally { await eraser.query("ROLLBACK"); eraser.release(); }
      await Promise.all([posting!, voting!, reviewing!]);

      const receipt = await apply(source, permit);
      assert.deepEqual(await apply(source, { ...permit, proof: [null, null, permit.proof[2]] }), receipt);
      await assert.rejects(apply(source, { ...permit, proof: [null, null, hash(randomUUID())] }), unarmed);
      assert.equal((await source.query("SELECT count(*)::int AS count FROM account_deletion_receipt_store WHERE id=$1", [opened.id])).rows[0].count, 1);
      await absent(source, subject);
      assert.deepEqual((await source.query("SELECT account_id FROM forum_admission.bucket WHERE account_id IN ($1,$2)",
        [subject, reader])).rows, [{ account_id: reader }]);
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
      await visibilityMatches(source);
    });

    await t.test("ordinary erasure preserves a surviving reporter's exact snapshot and reviews disposal for the last reporter", async () => {
      const a = await seed("forum-shared-report-a");
      const b = await seed("forum-shared-report-b");
      const root = await post(reader);
      const report = (actor: string) => moderation(actor, { op: "report", postId: root, requestId: randomUUID() });
      const snapshot = async () => (await source.query("SELECT * FROM forum_fixture.moderation_evidence WHERE post_id=$1", [root])).rows;
      const aCase = await report(a);
      const before = await snapshot();
      assert.equal(before.length, 1);
      const aRequest = await ordinary(source, a);
      let aPermit = await arm(source, a, aRequest.id, aRequest.proof, "ordinary", true);
      const bCase = await report(b);
      assert.deepEqual(await snapshot(), before);
      await assert.rejects(apply(source, aPermit), stale);
      assert.deepEqual(await snapshot(), before);
      await call(source, "account_deletion_disarm", [aRequest.id, aPermit.intent]);
      aPermit = await arm(source, a, aRequest.id, aRequest.proof, "ordinary", true);
      const receipt = await apply(source, aPermit);
      assert.deepEqual(await apply(source, aPermit), receipt);
      await absent(source, a);
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual((await source.query("SELECT id,state,actor_id FROM forum_fixture.moderation_case WHERE id=ANY($1) ORDER BY actor_id",
        [[aCase.id,bCase.id]])).rows, [{ id:aCase.id,state:"superseded",actor_id:principal }, { id:bCase.id,state:"open",actor_id:b }]);
      const queue = await call(source, "forum_fixture.moderation_read", [first,true,null,null,null]);
      assert.deepEqual(queue.cases.find((item: { id: string }) => item.id===bCase.id)?.evidence,
        { title:before[0].title,body:before[0].body });

      const bRequest = await ordinary(source, b);
      let bPermit = await arm(source, b, bRequest.id, bRequest.proof, "ordinary");
      await assert.rejects(apply(source, bPermit), stale);
      assert.deepEqual(await snapshot(), before);
      await call(source, "account_deletion_disarm", [bRequest.id, bPermit.intent]);
      bPermit = await arm(source, b, bRequest.id, bRequest.proof, "ordinary", true);
      await apply(source, bPermit);
      await absent(source, b);
      assert.deepEqual(await snapshot(), []);
    });

    await t.test("a surviving report blocks subject-authored evidence disposal until its dependency and hold are resolved", async () => {
      const subject = await seed("forum-evidence-author");
      const root = await post(subject, "Subject evidence", "Private subject-authored evidence");
      const report = await moderation(reader, { op: "report", postId: root, requestId: randomUUID() });
      const opened = await ordinary(source, subject);
      let permit: Permit;
      const rearm = async () => {
        if (permit) await call(source, "account_deletion_disarm", [opened.id, permit.intent]);
        permit = await arm(source, subject, opened.id, opened.proof, "ordinary", true);
        return permit.plan.inventory.find(row => row.relation === "moderation_evidence");
      };
      const evidence = await rearm();
      assert.equal(evidence?.action, "conflicting-evidence");
      assert.ok(evidence);
      const id = evidence.key[0];
      const snapshot = async () => (await source.query("SELECT * FROM forum_fixture.moderation_evidence WHERE id=$1", [id])).rows;
      const before = await snapshot();
      await assert.rejects(apply(source, permit!), stale);
      assert.deepEqual(await snapshot(), before);
      assert.equal((await source.query("SELECT state FROM forum_fixture.moderation_case WHERE id=$1",[report.id])).rows[0].state, "open");
      assert.equal((await source.query("SELECT author_id FROM forum_fixture.post WHERE id=$1",[root])).rows[0].author_id, subject);

      await moderation(first, { op:"resolve-report", postId:root, caseId:report.id, caseVersion:1, decision:"dismissed" });
      await assert.rejects(apply(source, permit!), stale);
      assert.equal((await rearm())?.action, "review-dispose-evidence");

      // A concurrent hold write wins first. Its committed state then invalidates the approved plan.
      const writer = await source.connect();
      try {
        await writer.query("BEGIN");
        await writer.query("INSERT INTO forum_fixture.erasure_evidence_hold VALUES($1)", [id]);
        await assert.rejects(apply(source, permit!), { code:"55P03" });
        await writer.query("COMMIT");
      } finally { await writer.query("ROLLBACK"); writer.release(); }
      await assert.rejects(apply(source, permit!), stale);
      assert.equal((await rearm())?.action, "held-evidence");
      await assert.rejects(apply(source, permit!), stale);
      await source.query("UPDATE forum_fixture.erasure_evidence_hold SET active=false WHERE evidence_id=$1", [id]);

      const obligation = randomUUID();
      await source.query("INSERT INTO forum_fixture.erasure_evidence_retention VALUES($1,$2,'Approved synthetic retention')", [id,obligation]);
      assert.equal((await rearm())?.action, "conflicting-evidence");
      await assert.rejects(apply(source, permit!), stale);
      await source.query("UPDATE forum_fixture.erasure_evidence_retention SET active=false WHERE evidence_id=$1", [id]);
      assert.equal((await rearm())?.action, "review-dispose-evidence");
      // The action stays the same. The obligation basis itself still invalidates the plan.
      await source.query("UPDATE forum_fixture.erasure_evidence_retention SET approved_basis='Revised synthetic basis' WHERE evidence_id=$1", [id]);
      await assert.rejects(apply(source, permit!), stale);
      assert.deepEqual(await snapshot(), before);
      await rearm();
      await apply(source, permit!);
      await absent(source, subject);
      assert.deepEqual(await snapshot(), []);
      assert.equal((await source.query("SELECT state FROM forum_fixture.moderation_case WHERE id=$1",[report.id])).rows[0].state, "dismissed");
    });

    await t.test("exact typed revisions and independently identified mixed subjects determine preservation", async () => {
      const subject = await seed("forum-mixed-snapshot-subject");
      const root = await post(reader);
      const item = root;
      // Post and reply UUIDs can coincide. Their typed targets must remain distinct.
      const text = "Independent synthetic reply";
      await source.query(`INSERT INTO forum_fixture.reply(id,post_id,depth,author_id,request_id,original_digest,body,visibility,policy)
        VALUES($1,$1,1,$2,gen_random_uuid(),sha256('synthetic same uuid'),$3,'visible',$4)`, [root,reader,text,forumContentReview(null,text)]);
      // Both independently surviving reports concern other typed revisions.
      await moderation(second, { op:"report", postId:root, replyId:item, requestId:randomUUID() });
      const oldReport = await moderation(second, { op:"report", postId:root, requestId:randomUUID() });
      await source.query("UPDATE forum_fixture.post SET version=2 WHERE id=$1", [root]);
      await moderation(subject, { op:"report", postId:root, revision:2, requestId:randomUUID() });
      const evidence = () => inventory(source, subject).then(rows => rows.filter(row => row.relation==="moderation_evidence"));
      const rows = await evidence();
      assert.deepEqual(rows.map(row=>row.action), ["review-dispose-evidence"]);
      const id = rows[0].key[0];
      // A case-linked audit event can refer to a different content revision.
      const edge = (await source.query(`INSERT INTO forum_fixture.moderation_event
        (post_id,case_id,actor_id,action,content_version,decision_version,reason)
        VALUES ($1,$2,$3,'close-stale',2,1,'Synthetic cross-revision audit link') RETURNING id`,
        [root,oldReport.id,first])).rows[0].id;
      assert.deepEqual((await evidence()).map(row=>row.action), ["review-preserve-evidence"]);
      await source.query("DELETE FROM forum_fixture.moderation_event WHERE id=$1", [edge]);
      const obligation = randomUUID();
      await source.query("INSERT INTO forum_fixture.erasure_evidence_retention VALUES($1,$2,'Independent retained audit')", [id,obligation]);
      assert.deepEqual((await evidence()).map(row=>row.action), ["review-preserve-evidence"]);
      const opened = await ordinary(source, subject);
      const permit = await arm(source, subject, opened.id, opened.proof, "ordinary", true);
      await source.query("INSERT INTO forum_fixture.erasure_evidence_subject VALUES($1,$2)", [id,subject]);
      await assert.rejects(apply(source, permit), stale);
      assert.deepEqual((await evidence()).map(row=>row.action), ["conflicting-evidence"]);
      await call(source, "account_deletion_disarm", [opened.id, permit.intent]);
      const conflict = await arm(source, subject, opened.id, opened.proof, "ordinary", true);
      await assert.rejects(apply(source, conflict), stale);
      await source.query("UPDATE forum_fixture.erasure_evidence_retention SET active=false WHERE evidence_id=$1", [id]);
      await call(source, "account_deletion_disarm", [opened.id, conflict.intent]);
      await apply(source, await arm(source, subject, opened.id, opened.proof, "ordinary", true));
      await absent(source, subject);
      const surviving = (await source.query("SELECT reply_id,content_version FROM forum_fixture.moderation_evidence WHERE post_id=$1 ORDER BY reply_id NULLS FIRST", [root])).rows;
      assert.deepEqual(surviving, [{reply_id:null,content_version:1}, {reply_id:item,content_version:1}]);
    });

    await t.test("an independently identified subject can enter the evidence graph without owning a case", async () => {
      const subject = await seed("forum-identified-evidence-subject");
      const root = await post(reader);
      await moderation(first, { op: "review", postId: root, decision: "held" });
      const { rows: [{ id }] } = await source.query("SELECT id FROM forum_fixture.moderation_evidence WHERE post_id=$1", [root]);
      assert.deepEqual(await inventory(source, subject), []);
      await source.query("INSERT INTO forum_fixture.erasure_evidence_subject VALUES($1,$2)", [id,subject]);
      await source.query("INSERT INTO forum_fixture.erasure_evidence_retention VALUES($1,$2,'Reviewed synthetic obligation')", [id,randomUUID()]);
      assert.deepEqual((await inventory(source, subject)).map(row => [row.relation,row.action]), [["moderation_evidence","conflicting-evidence"]]);
      await source.query("UPDATE forum_fixture.erasure_evidence_retention SET active=false WHERE evidence_id=$1", [id]);
      assert.deepEqual((await inventory(source, subject)).map(row => [row.relation,row.action]), [["moderation_evidence","review-dispose-evidence"]]);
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
        const expectedState = row.id === report.id ? "actioned" : row.id === reviewerAppeal.id ? "open" : "superseded";
        assert.equal(row.state, expectedState);
        assert.equal(row.stale_basis, expectedState === "superseded" ? "account-erasure" : null);
      }
      assert.deepEqual((await source.query("SELECT reviewer_id,visibility,body FROM forum_fixture.reply WHERE id=$1", [branch])).rows,
        [{ reviewer_id: principal, visibility: "hidden", body: "Independent descendant" }]);
      assert.equal(await call(app, "forum_fixture.replies", [root, branch, 12, null, null]), null);
      assert.equal(await call(app, "forum_fixture.thread", [hiddenRoot]), null);
      await visibilityMatches(source);
      assert.deepEqual((await source.query("SELECT author_id,deleted,visibility FROM forum_fixture.post WHERE id=$1", [hiddenRoot])).rows,
        [{ author_id: principal, deleted: true, visibility: "hidden" }]);
      assert.equal((await source.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [hiddenSurvivor])).rows[0].body, "Independent descendant");
      assert.equal((await source.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [privateDescendant])).rows[0].body, "Independent hidden descendant");
      assert.deepEqual((await source.query("SELECT post_id,reply_id,body FROM forum_fixture.moderation_evidence WHERE post_id=ANY($1)",
        [[root,reviewTarget,privateRoot]])).rows, [{ post_id:root,reply_id:branch,body:"Independent descendant" }]);
    });

    await t.test("complete ordinary and exceptional erasure through standard and maintenance budgets", async bench => {
      await control.query(`CREATE ROLE ${maintenanceRole} LOGIN NOINHERIT PASSWORD '${maintenancePassword}';
        CREATE ROLE ${erasureRole} LOGIN NOINHERIT PASSWORD '${erasurePassword}'`);
      await control.query(`ALTER ROLE ${maintenanceRole} IN DATABASE ${name} SET track_functions='pl';
        ALTER ROLE ${erasureRole} IN DATABASE ${name} SET track_functions='pl'`);
      await source.query(`REVOKE CONNECT ON DATABASE ${name} FROM PUBLIC;
        GRANT CONNECT ON DATABASE ${name} TO ${login};
        ${forumFixtureGrant(name,"maint")}; ${forumFixtureGrant(name,"erase")}`);
      const maintenanceUrl = new URL(restrictedUrl(name));
      maintenanceUrl.username = maintenanceRole;
      maintenanceUrl.password = maintenancePassword;
      const standardUrl = new URL(restrictedUrl(name));
      standardUrl.username = erasureRole;
      standardUrl.password = erasurePassword;
      const standard = "SELECT forum_fixture.erase_forum_standard($1,$2,$3,$4) AS value";
      const command = "SELECT forum_fixture.erase_forum_maintenance($1,$2,$3,$4) AS value";
      const seedScale = async (subject: string, size: number) => {
        const digest = forumContentReview("Synthetic scaled topic", "Synthetic scaled body");
        const replyReview = forumContentReview(null, "Synthetic scaled reply");
        await source.query(`WITH created AS (
          INSERT INTO forum_fixture.post(author_id,request_id,original_digest,category,title,body,visibility,policy)
          SELECT $1,gen_random_uuid(),sha256('synthetic'),'physics','Synthetic scaled topic','Synthetic scaled body','visible',$4
          FROM generate_series(1,$2::int) RETURNING id
        ) INSERT INTO forum_fixture.moderation_case(kind,post_id,actor_id,request_id,request_digest,content_version,review_version,reason,state)
          SELECT 'report',id,$3,gen_random_uuid(),sha256('synthetic'),1,1,'Synthetic dismissed report','dismissed' FROM created`,
        [subject,size,reader,digest]);
        const root = (await source.query("SELECT id FROM forum_fixture.post WHERE author_id=$1 ORDER BY id LIMIT 1", [subject])).rows[0].id;
        await source.query(`INSERT INTO forum_fixture.reply(post_id,depth,author_id,request_id,original_digest,body,visibility,policy)
          SELECT $1,1,$2,gen_random_uuid(),sha256('synthetic'),'Synthetic scaled reply','visible',$4
          FROM generate_series(1,$3::int*2)`, [root,subject,size,replyReview]);
      };
      for (const [size, kind] of [[250,"ordinary"],[2500,"exceptional"],[10000,"ordinary"],[10000,"exceptional"]] as const) {
        const subject = await seed(`forum-bench-${size}-${kind}`);
        await seedScale(subject,size);
        await source.query("ANALYZE forum_fixture.post; ANALYZE forum_fixture.reply; ANALYZE forum_fixture.moderation_case");
        const opened = kind === "ordinary" ? await ordinary(source,subject)
          : { id: await openException(source,subject), proof: [null,null,null] };
        const prepared = performance.now();
        await mkdir(join(process.cwd(),"work"),{ recursive:true });
        const custody = await mkdtemp(join(process.cwd(),"work/forums-bench-"));
        let permit: Permit;
        try {
          permit = await arm(source,subject,opened.id,opened.proof,kind,true,async plan => {
            const scope = await call(source,"account_deletion_scope",[subject]);
            const key = randomBytes(32);
            const primary = { record:join(custody,"primary.enc"),key:join(custody,"primary.key") };
            const backup = { record:join(custody,"backup.enc"),key:join(custody,"backup.key") };
            await writeFile(primary.key,key,{flag:"wx",mode:0o600});
            await writeFile(backup.key,key,{flag:"wx",mode:0o600});
            key.fill(0);
            return persistForumIntent({ version:1, source:await identifyForumDatabase(source),plan,
              subjectFingerprint:scope.subjectFingerprint,paths:scope.paths,publications:scope.publications,tallyReferences:scope.tallyReferences },{primary,backup});
          },false);
        } catch(error) {
          await rm(custody,{recursive:true,force:true});
          throw error;
        }
        const planningMs = performance.now()-prepared;
        if (kind === "exceptional") for (const actor of [first,second]) {
          await operator(source,actor,"approve-exception",{ id:permit.plan.caseId,intentSha256:permit.intent });
        }
        const maintenance = size === 10000;
        const execution = new Client({ connectionString:maintenance ? maintenanceUrl.href : standardUrl.href,
          statement_timeout:5000 });
        let fencedAt: number | undefined;
        let reconciled = false;
        try {
          await execution.connect();
          await assert.rejects(execution.query(command,[permit.plan,...permit.proof]),denied);
          await assert.rejects(execution.query(execute,[permit.plan,...permit.proof]),denied);
          if (maintenance) {
            await assert.rejects(execution.query(standard,[permit.plan,...permit.proof]),denied);
            const writer = new Client({ connectionString:restrictedUrl(name) });
            writer.on("error", () => {});
            await writer.connect();
            try {
              const { rows: [identity] } = await writer.query("SELECT pg_backend_pid() AS pid");
              await Promise.all([source.end(),app.end()]);
              db = runtime = undefined;
              fencedAt=performance.now();
              await control.query(`ALTER DATABASE ${name} ALLOW_CONNECTIONS false`);
              await control.query("SELECT pg_terminate_backend($1,5000)",[identity.pid]);
              const excluded = new Client({ connectionString:restrictedUrl(name) });
              try { await assert.rejects(excluded.connect(), { code:"55000" }); }
              finally { await excluded.end(); }
            } finally { await writer.end(); }

            await execution.query("BEGIN");
            await execution.query("SET LOCAL statement_timeout='25ms'");
            await assert.rejects(execution.query(command,[permit.plan,...permit.proof]),{ code:"57014" });
            await execution.query("ROLLBACK");
          }
          const started = performance.now();
          const { rows:[before] } = await execution.query("SELECT pg_current_wal_insert_lsn() AS lsn");
          await execution.query("BEGIN");
          if (maintenance) await execution.query("SET LOCAL statement_timeout='30s'");
          const sql = maintenance ? command : standard;
          const expected = (await execution.query(sql,[permit.plan,...permit.proof])).rows[0].value;
          const statementMs = performance.now()-started;
          const { rows: timings } = await execution.query(`
            SELECT funcname,calls,total_time AS "inclusiveMs",self_time AS "selfMs"
            FROM pg_stat_xact_user_functions WHERE funcname IN
              ('erase_reviewed_rows','erasure_inventory','account_deletion_execute_core') ORDER BY funcname`);
          assert.equal(timings.length,3);
          const commitStarted = performance.now();
          await execution.query("COMMIT");
          const committed = performance.now();
          const { rows:[wal] } = await execution.query("SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::text AS bytes",[before.lsn]);
          const replay = await execution.query(sql,[permit.plan,...permit.proof]);
          assert.deepEqual(replay.rows[0].value,expected);
          assert.equal(expected.deletionId,permit.plan.caseId);
          reconciled = true;
          bench.diagnostic(JSON.stringify({ size, kind, maintenance, entries:permit.plan.inventory.length,
            scopeBytes:Buffer.byteLength(JSON.stringify(permit.plan.inventory)), planningMs, statementMs,
            commitMs:committed-commitStarted, timings, reconcileMs:performance.now()-committed,
            fenceMs:fencedAt===undefined ? committed-started : performance.now()-fencedAt, walBytes:wal.bytes }));
        } finally {
          await execution.query("ROLLBACK").catch(() => {});
          await execution.end();
          if (fencedAt!==undefined && reconciled) {
            await control.query(`ALTER DATABASE ${name} ALLOW_CONNECTIONS true`);
            db = source = owned(name);
            runtime = app = tracked(new Pool({ connectionString:restrictedUrl(name), max:2, statement_timeout:5000 }));
          }
          if (reconciled) await rm(custody,{recursive:true,force:true});
        }
        await absent(source,subject);
        assert.equal(await call(source,"forum_fixture.verify_forum_visibility",[]),true);
      }
    });

    await t.test("a pre-erasure checkpoint stays fenced through ordinary and exceptional reconciliation", async () => {
      await mkdir(join(process.cwd(),"work"),{ recursive:true });
      const custodyDir = await mkdtemp(join(process.cwd(),"work/forums-custody-"));
      let recoveryConnection: ForumRecoveryConnection | undefined;
      try {
        const originals = [];
        const sourceIdentity = await identifyForumDatabase(source);
        const backupDir = join(custodyDir,"backup");
        await mkdir(backupDir, { mode:0o700 });
        const primaryKey = join(custodyDir,"key");
        const backupKey = join(backupDir,"key");
        const key = randomBytes(32);
        await writeFile(primaryKey,key,{ flag:"wx",mode:0o600 });
        await writeFile(backupKey,key,{ flag:"wx",mode:0o600 });
        key.fill(0);
        const approve = async (pool: HarnessDatabase, permit: Permit) => {
          for (const actor of [first, second]) {
            await operator(pool, actor, "approve-exception", { id: permit.plan.caseId, intentSha256: permit.intent });
          }
        };
        for (const kind of ["ordinary", "exceptional"] as const) {
          const subject = await seed("forum-restored-" + kind, true);
          const reporter = await seed("forum-restored-reporter-" + kind);
          await reviewCanonicalRows(subject);
          const root = await post(subject, "Restored private title", "Restored private text");
          const independent = await reply(reader, root, null);
          const otherRoot = await post(reader);
          const soleRoot = await post(reader);
          await moderation(subject, { op:"report", postId:otherRoot, requestId:randomUUID() });
          const sharedReport = await moderation(reporter, { op:"report", postId:otherRoot, requestId:randomUUID() });
          await moderation(subject, { op:"report", postId:soleRoot, requestId:randomUUID() });
          const sharedSnapshot = (await source.query("SELECT * FROM forum_fixture.moderation_evidence WHERE post_id=$1", [otherRoot])).rows;
          assert.equal(sharedSnapshot.length, 1);
          await vote(subject, otherRoot, null);
          const opened = kind === "ordinary" ? await ordinary(source, subject)
            : { id: await openException(source, subject), proof: [null,null,null] };
          const addPath = async (db: HarnessDatabase, held: boolean) => {
            const id = randomUUID(), path = `solution-evidence/${subject}/${id}.png`;
            const client = await db.connect();
            try {
              await client.query("BEGIN");
              const capability = hash(id);
              await client.query("SELECT set_config('physcratic.private_upload_token',$1,true)",[capability]);
              await client.query(`INSERT INTO public.solution_evidence(id,"userId",pathname,filename,"mediaType",bytes,sha256)
                VALUES($1,$2,$3,'synthetic.png','image/png',1,repeat('a',64))`,[id,subject,path]);
              if (!held) await client.query("SELECT account_deletion_upload_finished('author',$1,$2)",[path,capability]);
              await client.query("COMMIT");
              return path;
            } finally { await client.query("ROLLBACK"); client.release(); }
          };
          const heldPath = await addPath(source,true);
          await source.query("SELECT forum_admission.reserve('private',NULL,$1)",[subject]);
          // A rolled-back executor can leave an unconsumed account-linked proof.
          await source.query(`INSERT INTO forum_fixture.authorization_proof
            SELECT sha256(convert_to($1::text,'UTF8')),$1,'session-'||$1,sha256('synthetic'),'viewer',sha256('scope'),
             current_database()||'_member',(SELECT oid FROM pg_database WHERE datname=current_database()),pg_backend_pid(),
             pg_current_xact_id(),generation,clock_timestamp()+interval '15 seconds'
            FROM forum_fixture.proof_generation`,[subject]);
          const seal = (db: HarnessDatabase, edition: string) => async (plan: Plan) => {
            const scope = await call(db,"account_deletion_scope",[subject]);
            const copies = { primary:{ record:join(custodyDir,`${kind}-${edition}.enc`), key:primaryKey },
              backup:{ record:join(backupDir,`${kind}-${edition}.enc`), key:backupKey } };
            const digest = persistForumIntent({ version:1, source:await identifyForumDatabase(db), plan,
              subjectFingerprint:scope.subjectFingerprint, paths:scope.paths, publications:scope.publications, tallyReferences:scope.tallyReferences },copies);
            return digest;
          };
          const original = await arm(source, subject, opened.id, opened.proof, kind, true, seal(source,"checkpoint"));
          if (kind === "exceptional") await approve(source, original);
          originals.push({ original, root, independent, otherRoot, soleRoot, sharedReport, sharedSnapshot, addPath, heldPath, seal });
        }

        await Promise.all([source.end(), app.end()]);
        db = runtime = undefined;
        await control.query(`CREATE DATABASE ${recovery} WITH TEMPLATE ${name} OWNER ${ownerRole} ALLOW_CONNECTIONS false`);
        await control.query(`REVOKE CONNECT ON DATABASE ${recovery} FROM PUBLIC`);
        const { rows: [isolatedCatalogue] } = await control.query(`
          SELECT NOT datallowconn AS fenced, NOT has_database_privilege($1,oid,'CONNECT') AS denied
          FROM pg_database WHERE datname=$2`,[login,recovery]);
        assert.deepEqual(isolatedCatalogue,{ fenced:true,denied:true });
        await control.query(`ALTER DATABASE ${recovery} ALLOW_CONNECTIONS true`);
        await assertCheckpointFenced();
        const currentSource = owned(name);
        db = currentSource;
        assert.throws(() => Reflect.construct(ForumRecoveryConnection, [control, ownerRole]));
        const recoveryUrl = new URL(target);
        recoveryUrl.pathname = "/" + recovery;
        const isolated = recoveryConnection = await ForumRecoveryConnection.connect(recoveryUrl.href, ownerRole);
        const query = isolated.query.bind(isolated);
        const checkpoint: HarnessDatabase = { query, connect:async () => ({ query, release() {} }) };
        const checkpointIdentity = await identifyForumDatabase(checkpoint);
        const checkpointSha256 = hash(JSON.stringify({ identity:checkpointIdentity, source:sourceIdentity,
          scopes:originals.map(item=>item.original.intent) }));
        await control.query(`ALTER DATABASE ${recovery} ALLOW_CONNECTIONS false`);
        const rotated = await call(checkpoint, "forum_fixture.fence_restored_forums", []);
        assert.equal(await call(checkpoint,"forum_fixture.verify_forum_visibility",[]),true);
        const sampleRoot = originals[0].root;
        await checkpoint.query("UPDATE forum_fixture.post SET public_children=0 WHERE id=$1",[sampleRoot]);
        assert.equal(await call(checkpoint,"forum_fixture.verify_forum_visibility",[]),false);
        await call(checkpoint,"forum_fixture.repair_forum_visibility",[]);
        assert.equal(await call(checkpoint,"forum_fixture.verify_forum_visibility",[]),true);
        assert.notEqual(rotated.permitEpoch, sourceIdentity.permitEpoch);
        assert.notEqual(rotated.proofGeneration, sourceIdentity.proofGeneration);
        assert.equal((await checkpoint.query("SELECT count(*)::int AS count FROM forum_fixture.authorization_proof WHERE generation<>$1",[rotated.proofGeneration])).rows[0].count,2);
        const { privateKey, publicKey } = generateKeyPairSync("ed25519");

        const reviewerSha256 = createHash("sha256").update(publicKey.export({type:"spki",format:"der"})).digest("hex");
        let previous: { reviewed: VerifiedForumRecovery; permit: Permit } | undefined;
        for (const { original, root, independent, otherRoot, soleRoot, sharedReport, sharedSnapshot, addPath, heldPath, seal } of originals) {
          const { subject, caseId, kind } = original.plan;
          const late = await addPath(currentSource,false);
          await assert.rejects(apply(currentSource,original),stale);
          await call(currentSource,"account_deletion_disarm",[caseId,original.intent]);
          const committed = await arm(currentSource,subject,caseId,original.proof,kind,true,seal(currentSource,"source"));
          if (kind==="exceptional") await approve(currentSource,committed);
          // Discard the first response and reconcile exactly from the committed source.
          await apply(currentSource,committed);
          const sourceReceipt = await apply(currentSource,committed);
          await absent(currentSource, subject);
          const evidence = (pool: HarnessDatabase, postId: string) =>
            pool.query("SELECT * FROM forum_fixture.moderation_evidence WHERE post_id=$1", [postId]).then(result => result.rows);
          assert.deepEqual(await evidence(currentSource, otherRoot), sharedSnapshot);
          assert.deepEqual(await evidence(currentSource, soleRoot), []);
          assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.post WHERE id=$1", [root])).rows[0].body, "Restored private text");
          await assert.rejects(apply(checkpoint, original), stale);
          await assert.rejects(apply(checkpoint, { ...original, plan: { ...original.plan, canonicalScope: "edited" } }), unarmed);

          assert.equal(sourceReceipt.deletionId, caseId);
          const sourceProof = (await currentSource.query<{ arm_intent_sha256: string }>(`SELECT arm_intent_sha256 FROM account_deletion_receipt_store
            WHERE id=$1 AND expires_at>clock_timestamp()`, [caseId])).rows[0].arm_intent_sha256;
          assert.equal(sourceProof, committed.intent);
          const sourcePaths = (await currentSource.query(`SELECT j.provider,j.pathname,h.provider IS NOT NULL AS held,
            encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex') AS hold_sha256
            FROM account_deletion_outbox j LEFT JOIN account_deletion_pending_upload h USING(provider,pathname)
            WHERE j.deletion_id=$1 ORDER BY j.pathname`,[caseId])).rows;
          assert.deepEqual(sourcePaths.map(path=>path.pathname).sort(),[heldPath,late].sort());
          await call(checkpoint, "account_deletion_disarm", [caseId, original.intent]);
          const prior = (await checkpoint.query("SELECT reason FROM forum_fixture.moderation_case WHERE id=$1", [sharedReport.id])).rows[0];
          await checkpoint.query("UPDATE forum_fixture.moderation_case SET reason='Changed synthetic review' WHERE id=$1", [sharedReport.id]);
          await assert.rejects(preparePermit(checkpoint, subject, caseId, original.proof, kind, committed.plan), { code:"ERR_ASSERTION" });
          await checkpoint.query("UPDATE forum_fixture.moderation_case SET reason=$2 WHERE id=$1", [sharedReport.id,prior.reason]);
          const reconciled = await preparePermit(checkpoint, subject, caseId, original.proof, kind, committed.plan, seal(checkpoint,"restore"));
          assert.notEqual(reconciled.plan.canonicalScope, original.plan.canonicalScope);
          assert.notEqual(reconciled.intent, original.intent);

          const approval = { version:2, target:await identifyForumDatabase(checkpoint), checkpointSha256,
            sourceIntent:sourceProof, sourceReceipt,custodySha256:committed.plan.custodySha256,
            successorIntent:reconciled.intent, successorCanonicalScope:reconciled.plan.canonicalScope,
            sourcePaths:sourcePaths.map(path=>({ ...path, disposition:path.held ? "held" : "external-pending",
              reference:path.held ? "synthetic held generation" : "independently tracked synthetic cleanup" })),
            tallyReferences:[], expiresAt:new Date(Date.now()+60_000).toISOString() };
          const bytes = Buffer.from(JSON.stringify(approval));
          const signature = sign(null,bytes,privateKey);
          const backup = { record:join(backupDir,`${kind}-source.enc`), key:backupKey };
          // Recovery uses only the independently read-back backup.
          await rm(join(custodyDir,`${kind}-source.enc`));
          const verifyOptions = { approval:bytes,signature,reviewer:publicKey,reviewerSha256,checkpointSha256,backup };
          await assert.rejects(isolated.verify({ ...verifyOptions, approval:Buffer.from(JSON.stringify({ ...approval, sourcePaths:[] })) }));
          await assert.rejects(isolated.verify({ ...verifyOptions, checkpointSha256:hash("different checkpoint") }));
          const wrongScope = Buffer.from(JSON.stringify({ ...approval, successorCanonicalScope:hash("different successor scope") }));
          await assert.rejects(isolated.verify({ ...verifyOptions, approval:wrongScope, signature:sign(null,wrongScope,privateKey) }),
            /Approved successor scope differs/);
          const reviewed = await isolated.verify(verifyOptions);
          await assert.rejects(isolated.execute({} as VerifiedForumRecovery,reconciled.plan,reconciled.proof), /was not verified/);
          await checkpoint.query("BEGIN");
          await assert.rejects(isolated.execute(reviewed,reconciled.plan,reconciled.proof), /requires an idle connection/);
          await checkpoint.query("ROLLBACK");
          await armPrepared(checkpoint, reconciled);
          if (kind === "exceptional") {
            await assert.rejects(isolated.execute(reviewed,reconciled.plan,reconciled.proof), denied);
            await approve(checkpoint, reconciled);
          }
          await assert.rejects(isolated.execute(reviewed,{ ...reconciled.plan, custodySha256:hash("different successor custody") },reconciled.proof),
            /Approved successor intent differs/);
          await assert.rejects(isolated.execute(reviewed,{ ...reconciled.plan, canonicalScope:hash("different successor scope") },reconciled.proof),
            /Approved successor scope differs/);
          if (kind === "ordinary") {
            // Inject an unexpected obligation after the canonical executor has
            // written to the outbox, then check that the entire mutation rolls back.
            await checkpoint.query(`
              CREATE FUNCTION forum_fixture.synthetic_extra_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN
               IF pg_trigger_depth()=1 THEN
                INSERT INTO public.account_deletion_outbox(deletion_id,provider,pathname)
                VALUES(NEW.deletion_id,NEW.provider,NEW.pathname||'.unexpected');
               END IF;
               RETURN NEW;
              END $$;
              CREATE TRIGGER synthetic_extra_cleanup AFTER INSERT ON public.account_deletion_outbox
                FOR EACH ROW EXECUTE FUNCTION forum_fixture.synthetic_extra_cleanup()
            `);
            await assert.rejects(isolated.execute(reviewed,reconciled.plan,reconciled.proof), { code:"ERR_ASSERTION" });
            assert.equal((await checkpoint.query('SELECT count(*)::int AS count FROM public."user" WHERE id=$1',[subject])).rows[0].count,1);
            assert.equal((await checkpoint.query("SELECT count(*)::int AS count FROM public.account_deletion_outbox WHERE deletion_id=$1",[caseId])).rows[0].count,0);
            await checkpoint.query("DROP TRIGGER synthetic_extra_cleanup ON public.account_deletion_outbox; DROP FUNCTION forum_fixture.synthetic_extra_cleanup()");
          }
          const recoveryStarted = performance.now();
          const executing = isolated.execute(reviewed,reconciled.plan,reconciled.proof);
          await assert.rejects(isolated.execute(reviewed,reconciled.plan,reconciled.proof), /already in use/);
          const recovered = await executing;
          previous = { reviewed, permit:reconciled };
          const firstCommit = performance.now() - recoveryStarted;
          assert.deepEqual(await isolated.execute(reviewed,reconciled.plan,reconciled.proof), recovered);
          t.diagnostic(`${kind} isolated reconcile committed in ${firstCommit.toFixed(1)} ms with exact replay in ${(performance.now() - recoveryStarted - firstCommit).toFixed(1)} ms`);
          await absent(checkpoint, subject);
          assert.equal((await checkpoint.query("SELECT count(*)::int AS count FROM account_deletion_pending_upload WHERE pathname=$1",[heldPath])).rows[0].count,1);
          assert.deepEqual((await checkpoint.query("SELECT pathname,state FROM account_deletion_outbox WHERE deletion_id=$1",[recovered.deletionId])).rows,
            [{pathname:heldPath,state:"pending"}]);
          assert.equal(approval.sourcePaths.find(path=>path.pathname===late)?.disposition,"external-pending");
          assert.equal(await call(checkpoint,"forum_fixture.verify_forum_visibility",[]),true);
          assert.equal((await checkpoint.query("SELECT score FROM forum_fixture.post WHERE id=$1", [otherRoot])).rows[0].score, 0);
          const rootRow = (await checkpoint.query("SELECT author_id,body FROM forum_fixture.post WHERE id=$1", [root])).rows[0];
          assert.deepEqual(rootRow, { author_id: principal, body: null });
          assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [independent])).rows[0].body, "Independent descendant");
          assert.deepEqual(await evidence(checkpoint, otherRoot), sharedSnapshot);
          assert.deepEqual(await evidence(checkpoint, soleRoot), []);
          assert.equal((await checkpoint.query("SELECT state FROM forum_fixture.moderation_case WHERE id=$1", [sharedReport.id])).rows[0].state, "open");
        }
        await assertCheckpointFenced({ code:"55000" });
        assert.ok(previous);
        const { rows: [{ pid }] } = await checkpoint.query("SELECT pg_backend_pid() AS pid");
        await checkpoint.query("BEGIN");
        const interrupted = assert.rejects(checkpoint.query("SELECT pg_sleep(5)"));
        await control.query("SELECT pg_terminate_backend($1,5000)", [pid]);
        await interrupted;
        await assert.rejects(isolated.execute(previous.reviewed,previous.permit.plan,previous.permit.proof), /connection was lost/);
        await assertCheckpointFenced({ code:"55000" });
      } finally {
        await recoveryConnection?.close();
        await rm(custodyDir,{ recursive:true,force:true });
      }
    });
  } finally {
    await Promise.all([db?.end(), runtime?.end()]);
    for (const database of [recovery, name]) await control.query(`DROP DATABASE IF EXISTS ${database}`);
    for (const role of [erasureRole, maintenanceRole, login, ownerRole]) await control.query(`DROP ROLE IF EXISTS ${role}`);
    await control.end();
  }
  assert.deepEqual(errors, []);
  t.diagnostic(`Compared ${equivalentInventories} complete fenced inventories against the accepted reference`);
});
