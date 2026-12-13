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
  let equivalentInventories = 0;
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
      // Rehearse with canonical 0031 alongside 0029. The pending 0030 proposal is separate.
      for (const file of (await readdir("migrations")).filter(file => /^00(?:[012]\d|31)_.*\.up\.sql$/.test(file)).toSorted()) {
        const sql = await readFile("migrations/" + file, "utf8");
        await bootstrap.query(/^BEGIN;/m.test(sql) ? sql : "BEGIN;\n" + sql + "\nCOMMIT;");
      }
      await bootstrap.query(await readFile("tests/fixtures/forums-admission.sql", "utf8"));
      const sql = await readFile("tests/fixtures/forums-persistence.sql", "utf8");
      const moderation = await readFile("tests/fixtures/forums-moderation.sql", "utf8");
      const erasure = await readFile("tests/fixtures/forums-erasure.sql", "utf8");
      await bootstrap.query(sql.replace("/* FORUM_MODERATION */", () => moderation).replace("/* FORUM_ERASURE */", () => erasure));
      // Preserve the accepted discovery algorithm. Apply only the orthogonal
      // admission scope and the projection that omits derived visibility counts.
      const accepted = await readFile("tests/fixtures/forums-erasure-reference.sql", "utf8");
      const reference = accepted
        .replace("CREATE FUNCTION erasure_inventory(", "CREATE FUNCTION forum_fixture.erasure_inventory_reference(")
        .replace("erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject\n  IN",
          "erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject,forum_admission.window,forum_admission.bucket\n  IN")
        .replace("to_jsonb(p) AS data", "to_jsonb(p)-'public_children' AS data")
        .replace("jsonb_build_array(r.id),to_jsonb(r),", "jsonb_build_array(r.id),to_jsonb(r)-'public_children',")
        .replace("  UNION ALL SELECT 'moderation_case'",
          "  UNION ALL SELECT 'admission_bucket',jsonb_build_array(b.lane),jsonb_build_array(to_jsonb(b),w.started),'remove-admission'\n" +
          "   FROM forum_admission.bucket b JOIN forum_admission.window w USING(lane) WHERE b.account_id=subject\n" +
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
    const call = async (pool: Pool, routine: string, args: unknown[]) =>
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
    const inventory = async (pool: Pool, subject: string): Promise<Entry[]> => {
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
    const arm = async (pool: Pool, subject: string, id: string, proof: (string | null)[], kind: Plan["kind"],
      approval: boolean | Pick<Plan, "inventory" | "reviewedRows"> = false): Promise<Permit> => {
      const scope = await call(pool, "account_deletion_arm_scope", [id]);
      const rows = await inventory(pool, subject);
      if (typeof approval === "object") assert.deepEqual(rows, approval.inventory);
      const plan: Plan = { subject, caseId: id, kind, inventory: rows,
        reviewedRows: typeof approval === "object" ? approval.reviewedRows
          : approval ? rows.filter(row => row.action.startsWith("review-")) : [],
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
    const visibilityMatches = async (pool: Pool) => {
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
        const original = await arm(source, subject, opened.id, opened.proof, kind, true);
        if (kind === "exceptional") await approve(source, original);
        originals.push({ original, root, independent, otherRoot, soleRoot, sharedReport, sharedSnapshot });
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

      for (const { original, root, independent, otherRoot, soleRoot, sharedReport, sharedSnapshot } of originals) {
        const { subject, caseId, kind } = original.plan;
        const sourceReceipt = await apply(currentSource, original);
        await absent(currentSource, subject);
        const evidence = (pool: Pool, postId: string) =>
          pool.query("SELECT * FROM forum_fixture.moderation_evidence WHERE post_id=$1", [postId]).then(result => result.rows);
        assert.deepEqual(await evidence(currentSource, otherRoot), sharedSnapshot);
        assert.deepEqual(await evidence(currentSource, soleRoot), []);
        assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.post WHERE id=$1", [root])).rows[0].body, "Restored private text");
        await assert.rejects(apply(checkpoint, original), stale);
        await assert.rejects(apply(checkpoint, { ...original, plan: { ...original.plan, canonicalScope: "edited" } }), unarmed);

        // Model approval outside both databases. The existing recovery package
        // cannot consume a Forum disposition or reconcile exceptional 0029.
        assert.equal(sourceReceipt.deletionId, caseId);
        const sourceProof = (await currentSource.query<{ arm_intent_sha256: string }>(`SELECT arm_intent_sha256 FROM account_deletion_receipt_store
          WHERE id=$1 AND expires_at>clock_timestamp()`, [caseId])).rows[0].arm_intent_sha256;
        assert.equal(sourceProof, original.intent);
        const approval = { database: recovery, epoch, sourceIntent: sourceProof, sourceReceipt,
          inventory: original.plan.inventory, reviewedRows: original.plan.reviewedRows };
        const approvalBytes = (payload: typeof approval) => Buffer.from(JSON.stringify(payload));
        const signature = sign(null, approvalBytes(approval), privateKey);
        const checkApproval = async (record: typeof approval) => {
          assert.ok(verify(null, approvalBytes(record), publicKey, signature));
          assert.equal(record.database, recovery);
          assert.equal((await checkpoint.query("SELECT permit_epoch FROM account_deletion_policy")).rows[0].permit_epoch, record.epoch);
          assert.deepEqual(await inventory(checkpoint, subject), record.inventory);
        };
        await assert.rejects(checkApproval({ ...approval, epoch: randomUUID() }));
        await assert.rejects(checkApproval({ ...approval, reviewedRows: [] }));
        await checkApproval(approval);
        await call(checkpoint, "account_deletion_disarm", [caseId, original.intent]);
        const shared = (await checkpoint.query("SELECT reason FROM forum_fixture.moderation_case WHERE id=$1", [sharedReport.id])).rows[0];
        await checkpoint.query("UPDATE forum_fixture.moderation_case SET reason='Changed synthetic review' WHERE id=$1", [sharedReport.id]);
        await assert.rejects(arm(checkpoint, subject, caseId, original.proof, kind, approval), { code:"ERR_ASSERTION" });
        await checkpoint.query("UPDATE forum_fixture.moderation_case SET reason=$2 WHERE id=$1", [sharedReport.id,shared.reason]);
        const reconciled = await arm(checkpoint, subject, caseId, original.proof, kind, approval);
        assert.notEqual(reconciled.plan.canonicalScope, original.plan.canonicalScope);
        assert.notEqual(reconciled.intent, original.intent);
        if (kind === "exceptional") {
          await assert.rejects(apply(checkpoint, reconciled), denied);
          await approve(checkpoint, reconciled);
        }
        const recoveryStarted = performance.now();
        const recovered = await apply(checkpoint, reconciled);
        const firstCommit = performance.now() - recoveryStarted;
        assert.deepEqual(await apply(checkpoint, reconciled), recovered);
        t.diagnostic(`${kind} isolated reconcile committed in ${firstCommit.toFixed(1)} ms with exact replay in ${(performance.now() - recoveryStarted - firstCommit).toFixed(1)} ms`);
        await absent(checkpoint, subject);
        await visibilityMatches(checkpoint);
        assert.equal((await checkpoint.query("SELECT score FROM forum_fixture.post WHERE id=$1", [otherRoot])).rows[0].score, 0);
        const rootRow = (await checkpoint.query("SELECT author_id,body FROM forum_fixture.post WHERE id=$1", [root])).rows[0];
        assert.deepEqual(rootRow, { author_id: principal, body: null });
        assert.equal((await checkpoint.query("SELECT body FROM forum_fixture.reply WHERE id=$1", [independent])).rows[0].body, "Independent descendant");
        assert.deepEqual(await evidence(checkpoint, otherRoot), sharedSnapshot);
        assert.deepEqual(await evidence(checkpoint, soleRoot), []);
        assert.equal((await checkpoint.query("SELECT state FROM forum_fixture.moderation_case WHERE id=$1", [sharedReport.id])).rows[0].state, "open");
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
  t.diagnostic(`Compared ${equivalentInventories} complete fenced inventories against the accepted reference`);
});
