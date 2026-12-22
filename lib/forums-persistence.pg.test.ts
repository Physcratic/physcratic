import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { forumContentReview } from "./forums-moderation-policy";
import { approvedMedalSource } from "./community/external-medals";
import { createCommunityProfileApi } from "./community/profile-api";
import { PROFILE_PUBLICATION_POLICY_VERSION } from "./community/profile-contracts";
import { publicProfileDisplayName, publicProfileEligible } from "./community/profile-publication";

function disposableTarget(raw: string) {
  const url = new URL(raw);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/physcratic_authoring_test");
  assert.equal(url.search + url.hash, "");
  return url;
}

test("forum fixture refuses shared and overridden database targets", () => {
  for (const url of [
    "postgresql://db.example/physcratic_authoring_test",
    "postgresql://127.0.0.1/production",
    "postgresql://127.0.0.1/physcratic_authoring_test?host=db.example",
    "postgresql://127.0.0.1/physcratic_authoring_test#extra",
  ]) assert.throws(() => disposableTarget(url));
});

const target = process.env.AUTHORING_TEST_DATABASE_URL;
test("forum persistence uses only a disposable database and a restricted LOGIN", { skip: !target }, async t => {
  const control = new Pool({ connectionString: disposableTarget(target!).href, max: 1 });
  const name = "forum_fixture_" + randomUUID().replaceAll("-", "");
  const role = name + "_app";
  const ownerRole = name + "_owner";
  const authRole = name + "_auth";
  const admissionRole = name + "_admit";
  const url = disposableTarget(target!);
  url.pathname = "/" + name;
  let created = false, roleCreated = false, ownerCreated = false, authCreated = false, admissionCreated = false, closing = false;
  const poolErrors: Error[] = [];
  const onPoolError = (error: Error) => { if (!closing) poolErrors.push(error); };
  control.on("error", onPoolError);
  let owner: Pool | undefined, runtime: Pool | undefined;
  const proofRoles: string[] = [];
  const credentials = "fixture-" + randomUUID();
  const alice = "synthetic-forum-alice", bob = "synthetic-forum-bob", carol = "synthetic-forum-carol";
  try {
    await control.query(`CREATE ROLE ${ownerRole} NOLOGIN NOINHERIT`);
    ownerCreated = true;
    await control.query(`CREATE DATABASE ${name} OWNER ${ownerRole}`);
    created = true;
    owner = new Pool({ connectionString: url.href, options: `-c role=${ownerRole}`, max: 4 });
    owner.on("error", onPoolError);
    assert.equal((await owner.query("SELECT current_database() AS name")).rows[0].name, name);
    const authOptions = { database: owner, emailAndPassword: { enabled: true }, secret: "synthetic-forums-auth-secret-for-local-tests", baseURL: "http://127.0.0.1:3198" };
    await (await getMigrations(authOptions)).runMigrations();
    for (const [id, verified] of [[alice, true], [bob, true], [carol, true], ["unverified", false]] as const) {
      await owner.query('INSERT INTO public."user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$1,$2,$3,now(),now())', [id, id + "@example.invalid", verified]);
    }
    // Match the mutation-facing columns and identity lock in canonical 0019.
    await owner.query('CREATE TABLE public.community_restriction (kind text NOT NULL, user_id text REFERENCES public."user"(id), restricted boolean NOT NULL, UNIQUE(kind,user_id))');
    await owner.query(`ALTER TABLE public."user" ADD COLUMN "profileSignupHandle" text, ADD COLUMN "profileSignupPolicyVersion" text;
      CREATE TABLE public.community_profile (
        user_id text PRIMARY KEY REFERENCES public."user"(id), handle text UNIQUE NOT NULL, display_name text NOT NULL,
        bio text NOT NULL DEFAULT '', education_level text NOT NULL DEFAULT 'prefer-not-to-say', favorite_topic_ids text[] NOT NULL DEFAULT '{}',
        deactivated_at timestamptz, publication_recorded_at timestamptz, publication_policy_version text, publication_basis text
      )`);
    await owner.query('CREATE TABLE public.community_staff (user_id text PRIMARY KEY REFERENCES public."user"(id), role text NOT NULL)');
    await owner.query(`CREATE TABLE public.community_badge_selection (user_id text PRIMARY KEY REFERENCES public."user"(id),badge_ids text[]);
      CREATE TABLE public.forum_test_medals (user_id text REFERENCES public."user"(id),id text PRIMARY KEY,
       competition text,award text,year integer,country text,"competitionName" text,approved boolean,private_marker text);
      CREATE VIEW public.community_external_approved_medal AS
       SELECT user_id,id,competition,award,year,country,"competitionName" FROM public.forum_test_medals WHERE approved`);
    const medalSource = approvedMedalSource(false, true);
    assert.equal(medalSource, "community_external_approved_medal");
    const medals = `coalesce((SELECT jsonb_agg(to_jsonb(selected)-'position' ORDER BY selected.position) FROM (
      SELECT m.id,m.competition,m.award,m.year,m.country,m."competitionName",choice.position
      FROM public.community_badge_selection b
      CROSS JOIN LATERAL unnest(b.badge_ids) WITH ORDINALITY AS choice(id,position)
      JOIN public.${medalSource} m ON m.id=choice.id AND m.user_id=b.user_id
      WHERE b.user_id=subject ORDER BY choice.position LIMIT 2
    ) selected),'[]'::jsonb)`;
    const moderationSql = await readFile(new URL("../tests/fixtures/forums-moderation.sql", import.meta.url), "utf8");
    await owner.query(await readFile(new URL("../tests/fixtures/forums-admission.sql", import.meta.url), "utf8"));
    const sql = await readFile(new URL("../tests/fixtures/forums-persistence.sql", import.meta.url), "utf8");
    const proofs = await readFile(new URL("../tests/fixtures/forums-proofs.sql", import.meta.url), "utf8");
    await owner.query(sql.replace("/* PROFILE_NAME */ cp.handle", publicProfileDisplayName("cp"))
      .replace("/* PROFILE_ELIGIBLE */ false", publicProfileEligible("cp").replace('FROM "user"', 'FROM public."user"')).replace("/* PUBLIC_MEDALS */ '[]'::jsonb", () => medals).replace("/* FORUM_MODERATION */", () => moderationSql).replace("/* FORUM_PROOFS */", () => proofs));
    await control.query(`CREATE ROLE ${role} LOGIN NOINHERIT PASSWORD '${credentials}'`);
    roleCreated = true;
    await control.query(`ALTER ROLE ${role} IN DATABASE ${name} SET statement_timeout='5s'`);
    await owner.query(`GRANT USAGE ON SCHEMA forum_fixture TO ${role}`);
    await owner.query(`GRANT EXECUTE ON FUNCTION
      forum_fixture.create_post(text,uuid,text,text,text,jsonb,text), forum_fixture.create_reply(text,uuid,uuid,uuid,text,jsonb,text),
      forum_fixture.change_post(text,uuid,integer,text,text,jsonb,text,integer), forum_fixture.change_reply(text,uuid,uuid,integer,text,jsonb,text,integer),
      forum_fixture.set_vote(text,uuid,uuid,boolean,text),
      forum_fixture.feed(text,text,integer,integer,timestamptz,uuid),
      forum_fixture.thread(uuid), forum_fixture.replies(uuid,uuid,integer,timestamptz,uuid),
      forum_fixture.viewer(text,uuid,uuid), forum_fixture.moderation_read(text,boolean,uuid,uuid,uuid), forum_fixture.moderation_write(text,text,jsonb)
      TO ${role}`);
    const login = new URL(url);
    login.username = role;
    login.password = credentials;
    runtime = new Pool({ connectionString: login.href, max: 8, connectionTimeoutMillis: 3000 });
    runtime.on("error", onPoolError);
    const app = runtime;
    await control.query(`CREATE ROLE ${admissionRole} LOGIN NOINHERIT PASSWORD '${credentials}'`);
    admissionCreated = true;
    const admissionLogin = new URL(login.href);
    admissionLogin.username = admissionRole;
    await owner.query(`GRANT USAGE ON SCHEMA forum_admission TO ${admissionRole};
      GRANT EXECUTE ON FUNCTION forum_admission.reserve(text,text,text) TO ${admissionRole}`);
    const admin = owner;
    await t.test("admission LOGIN, shared budgets, expiration and work slots", async () => {
      const { forumAdmission, withForumWork } = await import("./forums-admission");
      const admission = new Pool({ connectionString: admissionLogin.href, max: 4, statement_timeout: 5000 });
      try {
        const reserve = forumAdmission(admission);
        for (const sql of ["SELECT * FROM forum_admission.bucket", "SELECT forum_admission.prune_expired()", "SELECT forum_fixture.thread(NULL)"]) {
          await assert.rejects(admission.query(sql), { code: "42501" });
        }
        await assert.rejects(app.query("SELECT forum_admission.reserve('public','local',NULL)"), { code: "42501" });
        await assert.rejects(reserve("public", "arbitrary-counter", null), { message: "Forum work could not be admitted." });
        await assert.rejects(reserve("private", null, "missing-account"), { message: "Forum work could not be admitted." });
        await reserve("mutation", "local", null);
        await reserve("mutation", null, alice);
        await reserve("mutation", null, bob);
        await admin.query("UPDATE forum_admission.bucket SET used=100 WHERE lane='mutation:account' AND account_id=$1", [alice]);
        await assert.rejects(reserve("mutation", null, alice), (error: unknown) => (error as { retryAfter?: number }).retryAfter! > 0);
        await reserve("mutation", null, bob);
        await admin.query("UPDATE forum_admission.window SET started=now()-interval '2 minute'");
        await reserve("mutation", null, alice);
        const { rows } = await admin.query("SELECT account_id,used FROM forum_admission.bucket WHERE lane='mutation:account'");
        assert.deepEqual(rows, [{ account_id: alice, used: 1 }]);
        assert.equal((await admin.query("SELECT forum_admission.prune_expired() AS deleted")).rows[0].deleted, 1);
        await assert.rejects(admin.query('DELETE FROM public."user" WHERE id=$1', [alice]), /bucket_account_id_fkey/);

        const blocked = await admin.connect();
        try {
          await blocked.query("BEGIN; LOCK TABLE forum_admission.window IN ACCESS EXCLUSIVE MODE");
          await admission.query("SET lock_timeout='100ms'");
          await assert.rejects(reserve("public", "local", null), { message: "Forum work could not be admitted." });
        } finally {
          await blocked.query("ROLLBACK");
          blocked.release();
        }
        let release!: () => void;
        const unblock = new Promise<void>(resolve => { release = resolve; });
        let ready!: () => void;
        const bothActive = new Promise<void>(resolve => { ready = resolve; });
        let concurrent = 0;
        const contenders = [0, 1].map(() => withForumWork(app, "private", async () => {
          if (++concurrent === 2) ready();
          await unblock;
          throw new Error("Fixture rollback");
        }));
        const completed = Promise.allSettled(contenders);
        try {
          await Promise.race([bothActive, Promise.any(contenders), delay(2000).then(() => assert.fail("Work slots did not acquire"))]);
          await assert.rejects(withForumWork(app, "private", async () => assert.fail("Busy work ran")), { retryAfter: 1 });
        } finally {
          release();
          await completed;
        }
        assert.equal(await withForumWork(app, "private", async () => "released"), "released");
      } finally {
        await admission.end();
        await admin.query("TRUNCATE forum_admission.window, forum_admission.bucket");
      }
    });

    const call = async <T>(functionName: string, raw: unknown[]): Promise<T> => {
      const args = [...raw];
      if (["create_post", "create_reply", "change_post", "change_reply"].includes(functionName) && args.length === 5) {
        const body = args.at(-1) as string | null;
        const title = functionName.endsWith("_post") ? args[3] as string | null : null;
        args.push(body === null ? null : forumContentReview(title, body), "local");
      }
      if (functionName === "set_vote" && args.length === 4) args.push("local");
      return (await app.query(`SELECT forum_fixture.${functionName}(${args.map((_, index) => "$" + (index + 1)).join(",")}) AS value`, args)).rows[0].value;
    };
    const post = (actor = alice, request = randomUUID(), title = "Pendulum timing") =>
      call<string>("create_post", [actor, request, "physics", title, "A body $$T = 2$$"]);
    const reply = (root: string, parent: string | null, actor = bob, request = randomUUID()) =>
      call<string>("create_reply", [actor, request, root, parent, "A synthetic reply"]);
    const vote = (actor: string, root: string, item: string | null, desired: boolean) =>
      call<number>("set_vote", [actor, root, item, desired]);
    const assertCode = (pending: Promise<unknown>, code: string) => assert.rejects(pending, { code });
    const waitForRuntimeLock = async () => {
      const started = performance.now();
      for (let attempt = 0; attempt < 80; attempt++) {
        const pending = await control.query("SELECT 1 FROM pg_stat_activity WHERE usename=$1 AND wait_event_type='Lock'", [role]);
        if (pending.rowCount) {
          t.diagnostic(`Competing Forum lock observed after ${(performance.now() - started).toFixed(1)} ms`);
          return;
        }
        await delay(15);
      }
      assert.fail("The runtime mutation did not wait for the competing transaction.");
    };

    await t.test("content review is required, exact and fail-closed", async () => {
      const args = [alice, randomUUID(), "physics", "Safe title", "Safe body"];
      await assertCode(call("create_post", [...args, null, "local"]), "23514");
      await assertCode(call("create_post", [...args, forumContentReview("Safe title", "Different body"), "local"]), "23514");
      const title = "https://unreviewed.example";
      const held = await call<string>("create_post", [alice, randomUUID(), "physics", title, "Safe body", forumContentReview(title, "Safe body"), "local"]);
      assert.equal(await call("thread", [held]), null);
      await call("change_post", [alice, held, 1, "Revised safe title", "Safe body", forumContentReview("Revised safe title", "Safe body"), "local"]);
      assert.equal(await call("thread", [held]), null);
    });

    await t.test("runtime cannot read raw rows, mutate directly or call internal functions", async () => {
      for (const sql of [
        "SELECT * FROM forum_fixture.post",
        "SELECT * FROM forum_fixture.post_vote",
        "SELECT title,body FROM forum_fixture.moderation_evidence",
        "SELECT * FROM forum_fixture.moderation_case",
        'SELECT token FROM public."session"',
        'SELECT password FROM public."account"',
        "UPDATE forum_fixture.reply SET visibility='visible'",
        "DELETE FROM forum_fixture.moderation_evidence",
        "CREATE TABLE forum_fixture.runtime_injection(id text)",
        `SET ROLE ${ownerRole}`,
        'SELECT email FROM public."user"',
        "SELECT forum_fixture.lock_actor('synthetic-forum-alice')",
      ]) await assertCode(app.query(sql), "42501");
      assert.deepEqual((await app.query("SELECT session_user AS name, rolsuper, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname=session_user")).rows[0],
        { name: role, rolsuper: false, rolcreaterole: false, rolbypassrls: false });
      assert.equal((await app.query("SELECT pg_has_role(session_user,$1,'MEMBER') AS member", [ownerRole])).rows[0].member, false);
      const privileges = await app.query(`SELECT proname FROM pg_proc JOIN pg_namespace n ON n.oid=pronamespace
        WHERE nspname='forum_fixture' AND has_function_privilege(session_user,pg_proc.oid,'EXECUTE') ORDER BY proname`);
      assert.deepEqual(privileges.rows.map(row => row.proname), ["change_post", "change_reply", "create_post", "create_reply",
        "feed", "moderation_read", "moderation_write", "replies", "set_vote", "thread", "viewer"]);
    });

    const request = randomUUID();
    const results = await Promise.all(Array.from({ length: 7 }, () => post(alice, request)));
    const root = results[0];
    assert.equal(new Set(results).size, 1);
    assert.equal(await post(alice, request), root, "a lost acknowledgement returns the original ID");
    await assertCode(post(alice, request, "Changed title"), "P0409");
    const other = await post(carol, request);
    assert.notEqual(other, root, "request IDs are actor-scoped");
    await assertCode(post("unverified"), "42501");

    const first = await reply(root, null);
    await assertCode(reply(other, first), "P0002");
    await assert.rejects(admin.query(`INSERT INTO forum_fixture.reply(post_id,parent_id,depth,author_id,request_id,original_digest,body)
      VALUES($1,$2,2,$3,gen_random_uuid(),sha256('invalid'), 'Wrong thread')`, [other, first, bob]), /reply_post_id_parent_id_parent_depth_fkey/);
    const second = await reply(root, first, carol);
    const third = await reply(root, second);
    const fourth = await reply(root, third);
    await assertCode(reply(root, fourth), "23514");
    await assertCode(admin.query("UPDATE forum_fixture.reply SET parent_id=$1 WHERE id=$2", [third, first]), "23514");
    const replyRequest = randomUUID();
    const repeatedReplies = await Promise.all(Array.from({ length: 5 }, () => reply(root, null, carol, replyRequest)));
    assert.equal(new Set(repeatedReplies).size, 1);
    await assertCode(reply(root, first, carol, replyRequest), "P0409");

    await assertCode(vote(alice, root, null, true), "23514");
    await assertCode(vote(bob, root, first, true), "23514");
    assert.deepEqual(await Promise.all(Array.from({ length: 6 }, () => vote(bob, root, null, true))), [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(await Promise.all(Array.from({ length: 6 }, () => vote(bob, root, null, false))), [0, 0, 0, 0, 0, 0]);
    const mixed = await Promise.all([true, false, true, false, true].map(desired => vote(bob, root, null, desired)));
    assert.ok(mixed.every(score => score === 0 || score === 1));
    const afterRace = await admin.query(`SELECT score, (SELECT count(*)::int FROM forum_fixture.post_vote WHERE post_id=$1) AS votes
      FROM forum_fixture.post WHERE id=$1`, [root]);
    assert.equal(afterRace.rows[0].score, afterRace.rows[0].votes);
    await vote(bob, root, null, false);
    await Promise.all([vote(bob, root, null, true), vote(carol, root, null, true), vote(alice, root, first, true), vote(carol, root, first, true)]);
    const totals = await admin.query(`SELECT
      (SELECT score FROM forum_fixture.post WHERE id=$1) AS post,
      (SELECT count(*)::int FROM forum_fixture.post_vote WHERE post_id=$1) AS posts,
      (SELECT score FROM forum_fixture.reply WHERE id=$2) AS reply,
      (SELECT count(*)::int FROM forum_fixture.reply_vote WHERE reply_id=$2) AS replies`, [root, first]);
    assert.deepEqual(totals.rows[0], { post: 2, posts: 2, reply: 2, replies: 2 });

    await assertCode(call("change_post", [bob, root, 1, "Not mine", "Denied"]), "42501");
    const edits = await Promise.allSettled([
      call("change_post", [alice, root, 1, "Edited", "Updated"]),
      call("change_post", [alice, root, 1, "Competing edit", "Updated"]),
    ]);
    assert.equal(edits.filter(result => result.status === "fulfilled" && result.value === 2).length, 1);
    const stale = edits.find(result => result.status === "rejected");
    assert.equal(stale?.reason.code, "P0409");
    await assertCode(call("change_post", [alice, root, 1, null, null]), "P0409");
    assert.equal(await post(alice, request), root, "an edit preserves the original digest");
    await assertCode(call("change_reply", [carol, root, first, 1, "Not mine"]), "42501");
    assert.equal(await call("change_reply", [bob, root, first, 1, "Edited reply"]), 2);
    await assertCode(call("change_reply", [bob, root, first, 1, null]), "P0409");

    await t.test("visibility, restriction and locking are checked at transaction time", async () => {
      const moderation = await admin.connect();
      try {
        await moderation.query("BEGIN");
        await moderation.query("UPDATE forum_fixture.post SET locked=true WHERE id=$1", [root]);
        const outcome = assertCode(reply(root, null, carol), "P0409");
        await waitForRuntimeLock();
        await moderation.query("COMMIT");
        await outcome;
        await assertCode(call("change_post", [alice, root, 2, "Locked", "Denied"]), "P0409");
        await assertCode(vote(bob, root, null, false), "P0409");
        assert.equal(await call("change_reply", [bob, root, first, 2, null]), 3, "owner deletion survives a lock");
        await moderation.query("BEGIN");
        await moderation.query('SELECT id FROM public."user" WHERE id=$1 FOR UPDATE', [carol]);
        await moderation.query("INSERT INTO public.community_restriction VALUES('user',$1,true)", [carol]);
        const banned = assertCode(post(carol), "42501");
        await waitForRuntimeLock();
        await moderation.query("COMMIT");
        await banned;
        await admin.query("UPDATE public.community_restriction SET restricted=false WHERE user_id=$1", [carol]);
      } finally {
        await moderation.query("ROLLBACK");
        moderation.release();
      }
      const visible = await call<{ id: string; deleted: boolean; body: string | null }[]>("replies", [root, null, 10, null, null]);
      assert.ok(visible.some(item => item.id === first && item.deleted && item.body === null));
      assert.equal((await call<{ id: string }[]>("replies", [root, first, 10, null, null]))[0].id, second);
      await admin.query("UPDATE forum_fixture.reply SET visibility='held' WHERE id=$1", [first]);
      assert.equal(await call("replies", [root, first, 10, null, null]), null);
      assert.equal(await call("replies", [root, second, 10, null, null]), null);
      assert.ok(!(await call<{ id: string }[]>("replies", [root, null, 10, null, null])).some(row => row.id === first));
      await admin.query("UPDATE forum_fixture.post SET visibility='hidden' WHERE id=$1", [root]);
      assert.equal(await call("thread", [root]), null);
      assert.equal(await call("replies", [root, null, 10, null, null]), null);
    });

    await t.test("bounded projections and keyset paging leave out owner internals", async () => {
      const items = await Promise.all(Array.from({ length: 5 }, () => post(carol)));
      const page1 = await call<{ id: string; createdAt: string; score: number }[]>("feed", ["all", "new", 2, null, null, null]);
      const cursor = page1.at(-1)!;
      const page2 = await call<{ id: string }[]>("feed", ["all", "new", 2, null, cursor.createdAt, cursor.id]);
      assert.equal(page1.length + page2.length, 4);
      assert.equal(new Set([...page1, ...page2].map(item => item.id)).size, 4);
      assert.ok(page1.every(row => items.includes(row.id)));
      assert.doesNotMatch(JSON.stringify([...page1, ...page2]), /synthetic-forum|email|requestId|digest|authorId/i);
      await assertCode(call("feed", ["all", "new", 51, null, null, null]), "23514");
      assert.equal(await call("change_post", [carol, other, 1, null, null]), 2);
      assert.equal(await call("thread", [other]), null, "an empty deleted root is unavailable");

      const emptyRoot = await post(alice);
      const emptyReply = await reply(emptyRoot, null, bob);
      const emptyChild = await reply(emptyRoot, emptyReply, carol);
      await call("change_reply", [carol, emptyRoot, emptyChild, 1, null]);
      await call("change_reply", [bob, emptyRoot, emptyReply, 1, null]);
      assert.deepEqual(await call("replies", [emptyRoot, null, 10, null, null]), [], "a deleted subtree with no contribution is pruned");
      assert.equal(await call("replies", [emptyRoot, emptyReply, 10, null, null]), null);
      await call("change_post", [alice, emptyRoot, 1, null, null]);
      assert.equal(await call("thread", [emptyRoot]), null, "a deleted root survives only for visible contributions");
    });

    await t.test("visibility summaries follow both moderation directions and roll back with content", async () => {
      const scope = await post(alice, randomUUID(), "Visibility summary transitions");
      const parent = await reply(scope, null, bob);
      const leaf = await reply(scope, parent, bob);
      await admin.query("INSERT INTO public.community_staff VALUES($1,'admin'),($2,'moderator')", [carol, alice]);
      const review = (actor: string, decision: string, version: number) => call<{ reviewVersion: number }>("moderation_write", [actor, "local", {
        op: "review", postId: scope, replyId: leaf, revision: 1, reviewVersion: version, reason: "Synthetic review", decision,
      }]);
      const verify = async (visible: boolean) => {
        const result = await admin.query(`SELECT public_children,
          forum_fixture.has_visible_contributions(id,NULL) AS reference FROM forum_fixture.post WHERE id=$1`, [scope]);
        assert.deepEqual(result.rows[0], { public_children: Number(visible), reference: visible });
        assert.deepEqual((await call<{id: string}[]>("replies", [scope, null, 10, null, null])).map(row => row.id), visible ? [parent] : []);
      };
      try {
        await call("change_reply", [bob, scope, parent, 1, null]);
        await verify(true);
        let version = (await review(alice, "held", 1)).reviewVersion;
        await verify(false);
        version = (await review(carol, "visible", version)).reviewVersion;
        await verify(true);
        version = (await review(alice, "hidden", version)).reviewVersion;
        await verify(false);
        version = (await review(carol, "visible", version)).reviewVersion;
        await verify(true);
        const tx = await admin.connect();
        try {
          await tx.query("BEGIN");
          await tx.query("UPDATE forum_fixture.reply SET visibility='hidden' WHERE id=$1", [leaf]);
          assert.equal((await tx.query("SELECT public_children FROM forum_fixture.post WHERE id=$1", [scope])).rows[0].public_children, 0);
        } finally {
          await tx.query("ROLLBACK");
          tx.release();
        }
        await verify(true);
        const decisions = await Promise.allSettled([review(alice, "hidden", version), review(carol, "held", version)]);
        assert.equal(decisions.filter(result => result.status === "fulfilled").length, 1);
        assert.equal(decisions.find(result => result.status === "rejected")?.reason.code, "P0409");
        await verify(false);
        await admin.query("UPDATE forum_fixture.reply SET visibility='visible' WHERE id=$1", [leaf]);
        await verify(true);
        await call("change_reply", [bob, scope, leaf, 1, null]);
        await verify(false);
      } finally {
        await admin.query("DELETE FROM public.community_staff WHERE user_id IN ($1,$2)", [carol, alice]);
      }
      const blocker = await admin.connect();
      const limited = new Pool({ connectionString: login.href, statement_timeout: 100 });
      try {
        const { createForumPersistenceApi } = await import("./forums-persistence-api");
        const read = createForumPersistenceApi({ pool: limited, origin: "http://127.0.0.1", cursorSecret: "local-fixture",
          user: async () => null });
        await blocker.query("BEGIN; LOCK TABLE forum_fixture.reply IN ACCESS EXCLUSIVE MODE");
        const response = await read(new Request("http://127.0.0.1/api/forums/" + scope + "/replies"));
        assert.equal(response.status, 503, "a work deadline never looks like a hidden or missing thread");
      } finally {
        await blocker.query("ROLLBACK");
        blocker.release();
        await limited.end();
      }
    });

    await t.test("large thread prunes hidden and empty branches before paging", async t => {
      const large = await post(alice);
      const parentSeed = await admin.query(`INSERT INTO forum_fixture.reply(post_id,depth,author_id,request_id,original_digest,body,deleted,visibility,policy)
        SELECT $1,1,$2,gen_random_uuid(),sha256('wide sibling'),CASE WHEN n>700 THEN 'Visible sibling' WHEN n>600 THEN 'Hidden marker' END,
         n<=600,CASE WHEN n>600 AND n<=700 THEN 'hidden' ELSE 'visible' END,$3::jsonb
        FROM generate_series(1,750) n RETURNING id,deleted,visibility`, [large, bob, forumContentReview(null, "Visible sibling")]);
      await admin.query(`INSERT INTO forum_fixture.reply(post_id,parent_id,depth,author_id,request_id,original_digest,body,deleted,visibility,policy)
        SELECT $1,id,2,$2,gen_random_uuid(),sha256('wide descendant'),
         CASE WHEN visibility='hidden' THEN 'Hidden descendant marker' END,visibility='visible','visible',$3::jsonb
        FROM forum_fixture.reply WHERE post_id=$1 AND depth=1 AND (deleted OR visibility='hidden')`, [large, carol, forumContentReview(null, 'Hidden descendant marker')]);
      const empty = parentSeed.rows.find(row => row.deleted).id;
      const preserved = parentSeed.rows.filter(row => row.deleted).at(-1).id;
      const hidden = parentSeed.rows.find(row => row.visibility === "hidden").id;
      const live = await admin.query(`INSERT INTO forum_fixture.reply(post_id,parent_id,depth,author_id,request_id,original_digest,body,visibility,policy)
        VALUES($1,$2,2,$3,gen_random_uuid(),sha256('preserved'),'Surviving branch','visible',$4) RETURNING id`, [large, preserved, carol, forumContentReview(null, 'Surviving branch')]);
      await admin.query("ANALYZE forum_fixture.reply");

      const firstPage = await call<{ id: string; positionCreatedAt: string }[]>("replies", [large, null, 24, null, null]);
      assert.equal(firstPage.length, 24);
      const last = firstPage.at(-1)!;
      const secondPage = await call<{ id: string }[]>("replies", [large, null, 24, last.positionCreatedAt, last.id]);
      assert.equal(secondPage.length, 24);
      assert.equal(new Set([...firstPage, ...secondPage].map(row => row.id)).size, 48);
      assert.doesNotMatch(JSON.stringify([...firstPage, ...secondPage]), /Hidden marker|Hidden descendant/);
      assert.equal(await call("replies", [large, empty, 24, null, null]), null);
      assert.equal(await call("replies", [large, hidden, 24, null, null]), null);
      const surviving = await call<{ id: string }[]>("replies", [large, preserved, 24, null, null]);
      assert.deepEqual(surviving.map(row => row.id), [live.rows[0].id]);

      const plan = await admin.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
        SELECT id FROM forum_fixture.reply WHERE post_id=$1 AND parent_id=$2 AND visibility='visible'
        ORDER BY created_at,id LIMIT 25`, [large, preserved]);
      const nodes = plan.rows[0]["QUERY PLAN"][0];
      const scan = nodes.Plan.Plans[0];
      t.diagnostic(`Sibling lookup on 1,451 replies: ${scan["Node Type"]} ${scan["Index Name"] ?? ""}, ${nodes.Plan["Shared Hit Blocks"]} shared buffer hits`);
      const definition = (await admin.query(`SELECT prosrc FROM pg_proc WHERE oid='forum_fixture.has_visible_contributions(uuid,uuid)'::regprocedure`)).rows[0].prosrc as string;
      const recursiveQuery = definition.replaceAll(/(?<![.\w])root_id\b/g, "$1::uuid")
        .replaceAll(/(?<![.\w])parent_key\b/g, "$2::uuid");
      const connection = await admin.connect();
      try {
        await connection.query("BEGIN");
        await connection.query("SET LOCAL search_path=pg_catalog,forum_fixture");
        for (const key of [null, empty, preserved, hidden]) {
          const explanation = await connection.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + recursiveQuery, [large, key]);
          const node = explanation.rows[0]["QUERY PLAN"][0].Plan;
          t.diagnostic(`Contribution walk (${key === null ? "root" : key === empty ? "empty" : key === preserved ? "preserved" : "pruned"}): ${node["Shared Hit Blocks"]} shared buffer hits, ${node["Shared Read Blocks"]} physical reads`);
        }
        const negative = await connection.query("SELECT forum_fixture.has_visible_contributions($1,$2) AS found", [large, empty]);
        assert.equal(negative.rows[0].found, false);
        await connection.query("UPDATE forum_fixture.reply SET body=NULL,deleted=true WHERE post_id=$1 AND visibility='visible' AND NOT deleted", [large]);
        const worst = await connection.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + recursiveQuery, [large, null]);
        const node = worst.rows[0]["QUERY PLAN"][0].Plan;
        t.diagnostic(`All-tombstone root walk: ${node["Shared Hit Blocks"]} shared buffer hits, ${node["Shared Read Blocks"]} physical reads`);
        assert.equal((await connection.query("SELECT forum_fixture.has_visible_contributions($1,NULL) AS found", [large])).rows[0].found, false);
      } finally {
        await connection.query("ROLLBACK");
        connection.release();
      }
    });

    await t.test("account and IP quotas serialize, roll over and skip successful retries", async () => {
      const ip = "a".repeat(64);
      const key = randomUUID();
      const args = [alice, key, "physics", "Quota test", "A safe body", forumContentReview("Quota test", "A safe body"), ip];
      await admin.query("DELETE FROM forum_fixture.quota WHERE action='post'");
      await admin.query("INSERT INTO forum_fixture.quota VALUES('post',$1,date_trunc('minute',clock_timestamp()),19)", ["account:" + alice]);
      const results = await Promise.all([call("create_post", args), call("create_post", args)]);
      assert.equal(results[0], results[1]);
      assert.equal((await admin.query("SELECT used FROM forum_fixture.quota WHERE action='post' AND bucket=$1", ["account:" + alice])).rows[0].used, 20);
      await assertCode(call("create_post", [alice, randomUUID(), ...args.slice(2)]), "P0429");
      await admin.query("UPDATE forum_fixture.quota SET window_start=window_start-interval '1 minute'");
      await call("create_post", [alice, randomUUID(), ...args.slice(2)]);
      assert.equal((await admin.query("SELECT used FROM forum_fixture.quota WHERE action='post' AND bucket=$1", ["account:" + alice])).rows[0].used, 1);
      await admin.query("UPDATE forum_fixture.quota SET used=79 WHERE action='post' AND bucket=$1", ["ip:" + ip]);
      const parallel = await Promise.allSettled([
        call("create_post", [alice, randomUUID(), ...args.slice(2)]),
        call("create_post", [bob, randomUUID(), ...args.slice(2)]),
      ]);
      assert.equal(parallel.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(parallel.find(result => result.status === "rejected")?.reason.code, "P0429");
    });

    await t.test("unqualified erasure fails closed and ownership cannot be moved", async () => {
      await assert.rejects(admin.query('DELETE FROM public."user" WHERE id=$1', [alice]), /post_author_id_fkey/);
      await assertCode(admin.query("UPDATE forum_fixture.post SET author_id=$1 WHERE id=$2", [carol, root]), "23514");
      await assertCode(post("absent-account"), "42501");
    });
    await t.test("an edit and a deletion cannot both commit at the same revision", async () => {
      const target = await post(alice, randomUUID(), "Concurrent edit and deletion");
      const independent = await reply(target, null, bob);
      const changed = await Promise.allSettled([
        call("change_post", [alice, target, 1, "Edited synthetic title", "Edited synthetic body"]),
        call("change_post", [alice, target, 1, null, null]),
      ]);
      assert.equal(changed.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(changed.find(result => result.status === "rejected")?.reason.code, "P0409");
      const { rows: [postRow] } = await admin.query("SELECT version,deleted,body FROM forum_fixture.post WHERE id=$1", [target]);
      assert.deepEqual(postRow, changed[0].status === "fulfilled"
        ? { version: 2, deleted: false, body: "Edited synthetic body" } : { version: 2, deleted: true, body: null });
      const { rows } = await admin.query("SELECT author_id,deleted FROM forum_fixture.reply WHERE id=$1", [independent]);
      assert.deepEqual(rows, [{ author_id: bob, deleted: false }]);
    });
    await t.test("repeated policy refusals roll back account and network quota increments", async () => {
      const buckets = ["account:" + alice, "ip:local"];
      const quotas = () => admin.query("SELECT bucket,used,window_start FROM forum_fixture.quota WHERE action='post' AND bucket=ANY($1) ORDER BY bucket", [buckets]);
      const before = (await quotas()).rows;
      const title = "I will hurt you";
      const body = "Synthetic rejected request";
      const review = forumContentReview(title, body);
      const started = performance.now();
      for (let index = 0; index < 16; index++) {
        await assertCode(call("create_post", [alice, randomUUID(), "physics", title, body, review, "local"]), "P0422");
      }
      assert.deepEqual((await quotas()).rows, before);
      t.diagnostic(`16 rejected policy operations in ${(performance.now() - started).toFixed(1)} ms with both quotas unchanged`);
    });
    await t.test("fixture HTTP contract uses real Better Auth sessions and a separate write gate", async http => {
      const { createForumPersistenceApi, forumAccountMatch } = await import("./forums-persistence-api");
      const auth = betterAuth(authOptions);
      const origin = authOptions.baseURL;
      const tokenSecret = "local-forum-cursor-secret-only";
      let lookups = 0;
      const deps = {
        pool: app, origin, cursorSecret: tokenSecret,
        user: async (request: Request) => {
          lookups++;
          return (await auth.api.getSession({ headers: request.headers }))?.user;
        },
      };
      const api = createForumPersistenceApi({ ...deps, writes: true });
      const off = createForumPersistenceApi({ ...deps, pool: control });
      const accountByCookie = new Map<string, string>();
      const callApi = (path: string, method = "GET", body?: unknown, cookie = "", from = origin, expected = accountByCookie.get(cookie)) =>
        new Request(origin + path, {
          method, headers: { origin: from, "content-type": "application/json", ...(cookie ? { cookie } : {}),
            ...(expected ? { "x-community-account": expected } : {}) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      const expect = async (response: Response, status: number) => {
        const data = await response.json();
        assert.equal(response.status, status, JSON.stringify(data));
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        return data;
      };
      const addUser = async (email: string, verified: boolean) => {
        const password = "synthetic-forums-password-only";
        const signUp = await auth.handler(callApi("/api/auth/sign-up/email", "POST", { email, name: email, password }));
        const { user } = await signUp.json();
        assert.equal(signUp.status, 200);
        await admin.query('UPDATE public."user" SET "emailVerified"=$1 WHERE id=$2', [verified, user.id]);
        const signIn = await auth.handler(callApi("/api/auth/sign-in/email", "POST", { email, password }));
        assert.equal(signIn.status, 200);
        const cookie = signIn.headers.getSetCookie().map(value => value.split(";")[0]).find(value => value.startsWith("better-auth.session_token="));
        assert.ok(cookie);
        accountByCookie.set(cookie, forumAccountMatch(tokenSecret, user.id));
        return cookie;
      };
      const submission = { requestId: randomUUID(), category: "general", title: "A new topic", body: "A public body" };
      await expect(await off(callApi("/api/forums", "POST", submission)), 503);
      await expect(await api(callApi("/api/forums")), 200);
      assert.equal(lookups, 0, "guest reads and disabled writes do not load sessions");
      await expect(await api(callApi("/api/forums", "POST", submission)), 401);
      for (const malformed of [
        "/api/FORUMS", "/api/forums/", "/api/forums//viewer", "/api/forums/%31" + "1".repeat(35),
        "/api/forums/" + "-".repeat(36),
        "/api/forums/123e4567-e89b-12d3-a456-426614174000/REPLIES",
        "/api/forums/123e4567-e89b-12d3-a456-426614174000/replies/viewer",
      ]) {
        await expect(await api(callApi(malformed)), 404);
        await expect(await api(callApi(malformed, "POST", submission)), 404);
      }
      const ownerCookie = await addUser("signedin@example.invalid", true);
      const ownerUser = await auth.api.getSession({ headers: new Headers({ cookie: ownerCookie }) });
      assert.ok(ownerUser);
      await admin.query(`INSERT INTO public.community_profile(user_id,handle,display_name,bio,publication_basis,publication_recorded_at,publication_policy_version)
        VALUES($1,'pendulum_author','Fixture author','profile-only marker','legacy_acknowledgement',now(),$2)`, [ownerUser.user.id, PROFILE_PUBLICATION_POLICY_VERSION]);
      const otherCookie = await addUser("other@example.invalid", true);
      const unverified = await addUser("unverified-http@example.invalid", false);
      const ownerMatch = accountByCookie.get(ownerCookie);
      assert.ok(ownerMatch);
      assert.notEqual(ownerMatch, ownerUser.user.id);
      assert.match(ownerMatch, /^[a-zA-Z0-9_-]{43}$/);
      const missingMatch = callApi("/api/forums", "POST", submission, ownerCookie);
      missingMatch.headers.delete("x-community-account");
      await expect(await api(missingMatch), 409);
      const mixedAccount = await expect(await api(callApi("/api/forums", "POST", submission, otherCookie, origin, ownerMatch)), 409);
      assert.match(mixedAccount.error, /account changed/);
      assert.equal((await admin.query("SELECT count(*)::int AS count FROM forum_fixture.post WHERE request_id=$1", [submission.requestId])).rows[0].count, 0);
      await expect(await api(callApi("/api/forums", "POST", submission, unverified)), 403);
      await expect(await api(callApi("/api/forums", "POST", submission, ownerCookie, "https://untrusted.example")), 403);
      await expect(await api(callApi("/api/forums", "POST", { ...submission, actor: carol }, ownerCookie)), 400);
      await http.test("malformed and oversized request batches do not write or consume SQL quota", async () => {
        const count = () => admin.query("SELECT (SELECT count(*) FROM forum_fixture.post) AS posts,(SELECT sum(used) FROM forum_fixture.quota) AS quota");
        const before = (await count()).rows;
        const valid = callApi("/api/forums", "POST", submission, ownerCookie);
        for (const [body, code] of [["{", 400], [JSON.stringify({ ...submission, body: "x".repeat(53000) }), 413]] as const)
          for (let index = 0; index < 8; index++)
            await expect(await api(new Request(valid.url, { method: "POST", headers: valid.headers, body })), code);
        await expect(await api(callApi("/api/forums?after=invalid-token")), 400);
        assert.deepEqual((await count()).rows, before);
      });
      const created = await expect(await api(callApi("/api/forums", "POST", submission, ownerCookie)), 200);
      assert.deepEqual(await expect(await api(callApi("/api/forums", "POST", submission, ownerCookie)), 200), created);
      const path = "/api/forums/" + created.id;
      const publicThread = await expect(await api(callApi(path)), 200);
      assert.equal(publicThread.body, submission.body);
      assert.deepEqual(publicThread.author, { handle: "pendulum_author", displayName: "Fixture author", medals: [] });
      const medals = [`medal:${randomUUID()}`, `medal:${randomUUID()}`, `medal:${randomUUID()}`, `medal:${randomUUID()}`];
      await admin.query(`INSERT INTO public.forum_test_medals
        SELECT $1,id,'IPhO','gold',2025,'','IPhO',ordinal<>1,'private medal evidence'
        FROM unnest($2::text[]) WITH ORDINALITY AS rows(id,ordinal)`, [ownerUser.user.id, medals]);
      await admin.query("INSERT INTO public.community_badge_selection VALUES($1,$2)", [ownerUser.user.id, [medals[0], medals[3], medals[2], medals[1]]]);
      const withMedals = await expect(await api(callApi(path)), 200);
      assert.deepEqual(withMedals.author.medals.map((medal: { id: string }) => medal.id), [medals[3], medals[2]]);
      assert.doesNotMatch(JSON.stringify(withMedals), /private medal evidence|user_id/);
      await admin.query("UPDATE public.forum_test_medals SET approved=false WHERE id=$1", [medals[3]]);
      assert.deepEqual((await expect(await api(callApi(path)), 200)).author.medals.map((medal: { id: string }) => medal.id), [medals[2], medals[1]]);
      assert.doesNotMatch(JSON.stringify(publicThread), /profile-only marker/);
      await admin.query("UPDATE public.community_profile SET deactivated_at=now() WHERE user_id=$1", [ownerUser.user.id]);
      assert.equal((await expect(await api(callApi(path)), 200)).author, null);
      await admin.query("UPDATE public.community_profile SET deactivated_at=NULL WHERE user_id=$1", [ownerUser.user.id]);
      assert.doesNotMatch(JSON.stringify(publicThread), /signedin|canEdit|voted|authorId|version/i);
      await expect(await api(callApi(path + "/viewer")), 401);
      const viewer = await expect(await api(callApi(path + "/viewer", "GET", undefined, ownerCookie)), 200);
      assert.deepEqual(viewer, { canEdit: true, canDelete: true, canVote: false, version: 1, voted: false,
        edit: { version: 1, title: submission.title, body: submission.body } });
      assert.equal((await expect(await api(callApi(path + "/viewer", "GET", undefined, otherCookie)), 200)).edit, null);
      await expect(await api(callApi(path + "/viewer", "GET", undefined, otherCookie, origin, ownerMatch)), 409);
      await expect(await api(callApi(path + "/vote", "PUT", { desired: true }, otherCookie, origin, ownerMatch)), 409);
      await expect(await api(callApi(path, "OPTIONS")), 405);
      const deadlineRequest = { ...submission, requestId: randomUUID(), title: "Timed out before commit" };
      const runtimeWithDeadline = new Pool({ connectionString: login.href, max: 1, statement_timeout: 125 });
      const blocker = await admin.connect();
      try {
        await blocker.query("BEGIN");
        await blocker.query('SELECT id FROM public."user" WHERE id=$1 FOR UPDATE', [ownerUser.user.id]);
        const shortDeadline = createForumPersistenceApi({ ...deps, pool: runtimeWithDeadline, writes: true });
        const timedOut = await expect(await shortDeadline(callApi("/api/forums", "POST", deadlineRequest, ownerCookie)), 503);
        assert.match(timedOut.error, /timed out/);
      } finally {
        await blocker.query("ROLLBACK");
        blocker.release();
        await runtimeWithDeadline.end();
      }
      assert.equal((await admin.query("SELECT count(*)::int AS count FROM forum_fixture.post WHERE request_id=$1", [deadlineRequest.requestId])).rows[0].count, 0);
      const deadlineRetry = await expect(await api(callApi("/api/forums", "POST", deadlineRequest, ownerCookie)), 200);
      assert.deepEqual(await expect(await api(callApi("/api/forums", "POST", deadlineRequest, ownerCookie)), 200), deadlineRetry);
      const nested = await expect(await api(callApi(path + "/replies", "POST", { requestId: randomUUID(), body: "A reply" }, otherCookie)), 200);
      assert.equal((await expect(await api(callApi(path + "/replies")), 200)).items[0].id, nested.id);
      await expect(await api(callApi(path + "/vote", "PUT", { desired: true }, ownerCookie)), 400);
      assert.deepEqual(await expect(await api(callApi(path + "/vote", "PUT", { desired: true }, otherCookie)), 200), { score: 1 });
      await expect(await api(callApi(path, "PATCH", { version: 1, title: "Edited title", body: "Edited body" }, ownerCookie)), 200);
      await expect(await api(callApi(path, "DELETE", { version: 1 }, ownerCookie)), 409);
      await expect(await api(callApi(path, "DELETE", { version: 2 }, ownerCookie)), 200);
      const tombstone = await expect(await api(callApi(path)), 200);
      assert.equal(tombstone.deleted, true);
      assert.equal(tombstone.body, null);
      assert.equal(tombstone.createdAt, null);
      assert.equal(tombstone.author, null);
      const page = await expect(await api(callApi("/api/forums?sort=top&limit=1")), 200);
      assert.ok(page.nextCursor);
      // Moving a row ahead of a served boundary leaves the existing cursor usable.
      await vote(bob, page.items[0].id, null, true);
      const next = await expect(await api(callApi("/api/forums?sort=top&limit=1&after=" + page.nextCursor)), 200);
      assert.notEqual(next.items[0].id, page.items[0].id);
      await expect(await api(callApi("/api/forums?sort=new&after=" + page.nextCursor)), 400);
      await expect(await api(callApi("/api/forums?sort=top&after=" + page.nextCursor + "a")), 400);
      await expect(await api(callApi("/api/forums?limit=1&limit=2")), 400);
      assert.equal(await call("thread", [root]), null, "the hidden fixture marker stays out of HTTP reads");
      await expect(await api(callApi("/api/forums/" + root)), 404);
      await expect(await api(callApi("/api/forums/" + root + "/replies")), 404);

      const moderator = await addUser("moderator@example.invalid", true);
      const firstAdmin = await addUser("admin-one@example.invalid", true);
      const secondAdmin = await addUser("admin-two@example.invalid", true);
      const account = async (cookie: string) => {
        const result = await auth.api.getSession({ headers: new Headers({ cookie }) });
        assert.ok(result);
        return result.user.id;
      };
      const modId = await account(moderator);
      await admin.query("INSERT INTO public.community_staff VALUES($1,'moderator'),($2,'admin'),($3,'admin')", [modId, await account(firstAdmin), await account(secondAdmin)]);

      await http.test("moderation and appeals bind authority, target, revisions and private evidence", async () => {
        const moderation = "/api/forums/moderation";
        const safety = (data: object, cookie: string, status: number, handler = api) =>
          handler(callApi(moderation, "POST", data, cookie)).then(result => expect(result, status));
        const rejectedKey = randomUUID();
        await expect(await api(callApi("/api/forums", "POST", {
          ...submission, requestId: rejectedKey, title: "I will hurt you",
        }, ownerCookie)), 422);
        assert.equal((await admin.query("SELECT count(*)::int AS count FROM forum_fixture.post WHERE request_id=$1", [rejectedKey])).rows[0].count, 0);
        const target = { kind: "post", postId: (await expect(await api(callApi("/api/forums", "POST", {
          ...submission, requestId: randomUUID(), title: "https://unreviewed.example", body: "Private held snapshot",
        }, ownerCookie)), 200)).id };
        const targetPath = "/api/forums/" + target.postId;
        await expect(await api(callApi(targetPath)), 404);
        let staffQueue = await expect(await api(callApi(moderation + "?scope=staff", "GET", undefined, moderator)), 200);
        while (!staffQueue.held.some((row: { postId: string }) => row.postId === target.postId)) {
          assert.ok(staffQueue.restrictedNext);
          staffQueue = await expect(await api(callApi(moderation + "?scope=staff&restrictedAfter=" + staffQueue.restrictedNext, "GET", undefined, moderator)), 200);
        }
        await expect(await api(callApi(moderation + "?scope=staff", "GET", undefined, ownerCookie)), 403);
        const review = { op: "review", target, decision: "visible", revision: 1, reviewVersion: 1, reason: "Reviewed synthetic content" };
        await safety(review, moderator, 403);
        await safety(review, firstAdmin, 200);
        await expect(await api(callApi(targetPath)), 200);
        const lock = { op: "lock", target, decision: "locked", revision: 1, reviewVersion: 0, reason: "Synthetic lock" };
        await safety(lock, ownerCookie, 403);
        const racing = await admin.connect();
        try {
          await racing.query("BEGIN");
          await racing.query("UPDATE public.community_staff SET role='member' WHERE user_id=$1", [modId]);
          const pending = safety(lock, moderator, 403);
          await waitForRuntimeLock();
          await racing.query("COMMIT");
          await pending;
        } finally {
          await racing.query("ROLLBACK");
          racing.release();
        }
        await admin.query("UPDATE public.community_staff SET role='moderator' WHERE user_id=$1", [modId]);
        await safety(lock, moderator, 200);
        await expect(await api(callApi(targetPath + "/vote", "PUT", { desired: true }, otherCookie)), 409);
        await expect(await api(callApi(targetPath + "/replies", "POST", { body: "Rejected by lock", requestId: randomUUID() }, otherCookie)), 409);
        await expect(await api(callApi(targetPath, "PATCH", { title: "New title", body: "New body", version: 1 }, ownerCookie)), 409);

        const report = { op: "report", target, revision: 1, requestId: randomUUID(), reason: "Private report details" };
        await safety(report, ownerCookie, 403);
        await safety({ ...report, revision: 2 }, otherCookie, 409);
        const reported = await safety(report, otherCookie, 200);
        assert.deepEqual(await safety(report, otherCookie, 200), reported);
        await safety({ ...report, requestId: randomUUID() }, otherCookie, 409);
        const unrelated = { ...report, requestId: randomUUID(), target: { kind: "reply", postId: target.postId, replyId: first } };
        await safety(unrelated, otherCookie, 404);
        await safety({ ...lock, reviewVersion: 1, decision: "open" }, moderator, 403);
        await safety({ ...lock, reviewVersion: 1, decision: "open" }, secondAdmin, 200);
        const decision = { ...review, op: "resolve-report", caseId: reported.id, caseVersion: 1, reviewVersion: 2, decision: "actioned" };
        await safety({ ...decision, reviewVersion: 1 }, moderator, 409);
        await safety({ ...decision, caseVersion: 2 }, moderator, 409);
        await safety(decision, moderator, 200);
        await expect(await api(callApi(targetPath)), 404);
        await expect(await api(callApi(targetPath + "/viewer", "GET", undefined, otherCookie)), 404);
        const mine = await expect(await api(callApi(moderation + "?scope=mine", "GET", undefined, otherCookie)), 200);
        assert.equal(mine.cases.find((row: { id: string }) => row.id === reported.id).evidence, null);
        assert.doesNotMatch(JSON.stringify(mine), /Private held snapshot|reporterId|actorId|request_digest/);
        const appeal = { op: "appeal", target, revision: 1, reviewVersion: 3, reason: "Private appeal reason", requestId: randomUUID() };
        await safety(appeal, otherCookie, 403);
        await safety({ ...appeal, reviewVersion: 2 }, ownerCookie, 409);
        const appealed = await safety(appeal, ownerCookie, 200);
        const appeals = await expect(await api(callApi(moderation + "?scope=staff", "GET", undefined, secondAdmin)), 200);
        assert.equal(appeals.cases.find((row: { id: string }) => row.id === appealed.id).evidence.body, "Private held snapshot");
        const resolve = { ...review, op: "resolve-appeal", caseId: appealed.id, caseVersion: appealed.version, reviewVersion: 3, decision: "accepted" };
        await safety(resolve, moderator, 403);
        await safety(resolve, ownerCookie, 403);
        await safety({ ...resolve, caseVersion: 2 }, secondAdmin, 409);
        await safety({ ...review, reviewVersion: 3 }, secondAdmin, 409);
        await safety(resolve, secondAdmin, 200);
        await expect(await api(callApi(targetPath)), 200);
        const blockedEdit = await api(callApi(targetPath, "PATCH", { version: 1, title: "I will hurt you", body: "Blocked" }, ownerCookie));
        await expect(blockedEdit, 422);
        assert.equal((await expect(await api(callApi(targetPath)), 200)).revision, 1);
        await safety({ ...lock, reviewVersion: 2 }, moderator, 200);
        await expect(await api(callApi(targetPath, "DELETE", { version: 1 }, ownerCookie)), 200);
        await safety({ ...review, revision: 2, reviewVersion: 5 }, firstAdmin, 409);

        const replyRoot = (await expect(await api(callApi("/api/forums", "POST", {
          ...submission, requestId: randomUUID(), title: "Moderation tree",
        }, ownerCookie)), 200)).id;
        const replyUrl = "/api/forums/" + replyRoot;
        const parent = await expect(await api(callApi(replyUrl + "/replies", "POST", {
          requestId: randomUUID(), body: "Visible parent",
        }, otherCookie)), 200);
        const heldChild = await expect(await api(callApi(replyUrl + "/replies", "POST", {
          requestId: randomUUID(), body: "https://unreviewed.example",
          parent: parent.id,
        }, ownerCookie)), 200);
        assert.equal(heldChild.held, true);
        assert.deepEqual((await expect(await api(callApi(replyUrl + "/replies?parent=" + parent.id)), 200)).items, []);
        await expect(await api(callApi(replyUrl + "/replies/" + heldChild.id + "/viewer", "GET", undefined, ownerCookie)), 404);
        await expect(await api(callApi(replyUrl + "/replies", "POST", {
          requestId: randomUUID(), parent: parent.id, body: "I will hurt you",
        }, ownerCookie)), 422);
        const parentTarget = { kind: "reply", postId: replyRoot, replyId: parent.id };
        await safety({ ...review, target: parentTarget, decision: "hidden" }, firstAdmin, 200);
        const childTarget = { kind: "reply", postId: replyRoot, replyId: heldChild.id };
        await safety({ ...review, target: childTarget }, secondAdmin, 409);
        await expect(await api(callApi(replyUrl + "/replies?parent=" + parent.id)), 404);
        const parentAppeal = await safety({ op: "appeal", target: parentTarget, revision: 1, reviewVersion: 2,
          requestId: randomUUID(), reason: "Review the parent decision" }, otherCookie, 200);
        const parentResolve = { ...resolve, target: parentTarget, caseId: parentAppeal.id, reviewVersion: 2 };
        await safety(parentResolve, firstAdmin, 403);
        await safety(parentResolve, secondAdmin, 200);
        const moderatorReport = await safety({ ...report, target: parentTarget, requestId: randomUUID() }, moderator, 200);
        await safety({ ...decision, target: parentTarget, caseId: moderatorReport.id, reviewVersion: 3 }, moderator, 403);
        await safety({ ...review, target: childTarget }, secondAdmin, 200);
        assert.equal((await expect(await api(callApi(replyUrl + "/replies?parent=" + parent.id)), 200)).items[0].id, heldChild.id);
      });

      const moderationPath = "/api/forums/moderation";
      const writeCase = (data: object, cookie: string, status = 200) =>
        api(callApi(moderationPath, "POST", data, cookie)).then(result => expect(result, status));
      const readQueue = (cookie: string, scope: "mine" | "staff", params: Record<string, string> = {}, status = 200) =>
        api(callApi(moderationPath + "?" + new URLSearchParams({ scope, ...params }), "GET", undefined, cookie))
          .then(result => expect(result, status));
      const newTarget = async (title: string, body: string) => {
        const created = await expect(await api(callApi("/api/forums", "POST", {
          ...submission, requestId: randomUUID(), title, body,
        }, ownerCookie)), 200);
        return { kind: "post", postId: created.id };
      };
      const audit = async (caseId: string) => (await admin.query(
        "SELECT action,content_version,decision_version FROM forum_fixture.moderation_event WHERE case_id=$1 ORDER BY id", [caseId],
      )).rows;
      const reportOn = (target: object, reason: string) =>
        writeCase({ op: "report", target, revision: 1, requestId: randomUUID(), reason }, otherCookie);
      const caseAction = (target: object, caseId: string, fields: object) => ({
        target, caseId, caseVersion: 1, revision: 1, reason: "Closing fixture decision", ...fields,
      });

      await http.test("obsolete reports retain evidence and close separately from decisions on later revisions", async () => {
        await admin.query("TRUNCATE forum_fixture.quota");
        const target = await newTarget("Closing lifecycle", "Evidence before the edit");
        const path = "/api/forums/" + target.postId;
        const reported = await reportOn(target, "Report before edit");
        const close = caseAction(target, reported.id, {
          op: "close-stale", reviewVersion: 1, currentRevision: 1, currentReviewVersion: 1,
        });
        await writeCase(close, moderator, 409);
        await expect(await api(callApi(path, "PATCH", { version: 1, title: "Updated lifecycle", body: "A superseding edit" }, ownerCookie)), 200);
        const obsolete = (await readQueue(moderator, "staff")).cases.find((row: { id: string }) => row.id === reported.id);
        assert.equal(obsolete.staleBasis, "content-changed");
        assert.equal(obsolete.evidence.body, "Evidence before the edit");
        await writeCase(caseAction(target, reported.id, { op: "resolve-report", decision: "actioned", reviewVersion: 2, revision: 2 }), moderator, 409);
        const stale = { ...close, currentRevision: 2, currentReviewVersion: 2 };
        await writeCase(stale, ownerCookie, 403);
        await writeCase(stale, otherCookie, 403);
        assert.equal((await readQueue(otherCookie, "mine")).cases.find((row: { id: string }) => row.id === reported.id).evidence, null);

        const competing = await admin.connect();
        try {
          await competing.query("BEGIN");
          await competing.query("SELECT forum_fixture.moderation_write($1,'unknown',$2)", [await account(firstAdmin), {
            ...target, op: "review", revision: 2, reviewVersion: 2, decision: "held", reason: "New hold during stale closure",
          }]);
          const pending = writeCase(stale, moderator, 409);
          await waitForRuntimeLock();
          await competing.query("COMMIT");
          await pending;
        } finally {
          await competing.query("ROLLBACK");
          competing.release();
        }
        assert.deepEqual(await writeCase({ ...stale, currentReviewVersion: 3 }, moderator), { state: "superseded", version: 2 });
        await writeCase({ ...stale, currentReviewVersion: 3 }, moderator, 409);
        assert.deepEqual(await audit(reported.id), [{ action: "close-stale", content_version: 1, decision_version: 1 }]);
        assert.deepEqual((await admin.query(
          "SELECT visibility,review_version FROM forum_fixture.post WHERE id=$1", [target.postId],
        )).rows, [{ visibility: "held", review_version: 3 }]);
        await expect(await api(callApi(path)), 404);

        const removed = await newTarget("Deleted report target", "Evidence before owner deletion");
        const deletedReport = await reportOn(removed, "Report stays open after deletion");
        await expect(await api(callApi("/api/forums/" + removed.postId, "DELETE", { version: 1 }, ownerCookie)), 200);
        const deleted = (await readQueue(moderator, "staff")).cases.find((row: { id: string }) => row.id === deletedReport.id);
        assert.equal(deleted.staleBasis, "deleted");
        assert.equal(deleted.evidence.body, "Evidence before owner deletion");
        await writeCase(caseAction(removed, deletedReport.id, {
          op: "close-stale", reviewVersion: 1, currentRevision: 2, currentReviewVersion: 2,
        }), moderator);
        await readQueue(ownerCookie, "staff", {}, 403);
        assert.ok(!(await readQueue(ownerCookie, "mine")).cases.some((row: { id: string }) => row.id === deletedReport.id));
      });

      await http.test("superseded appeals and owner removal preserve independent descendants and exact review evidence", async () => {
        const target = await newTarget("Owner removal root", "Original parent evidence");
        const path = "/api/forums/" + target.postId;
        const branch = await expect(await api(callApi(path + "/replies", "POST", {
          requestId: randomUUID(), body: "Owner removed reply evidence",
        }, ownerCookie)), 200);
        const child = await expect(await api(callApi(path + "/replies", "POST", {
          requestId: randomUUID(), body: "Independent descendant", parent: branch.id,
        }, otherCookie)), 200);
        const review = { target, op: "review", revision: 1, reviewVersion: 1, reason: "Initial hold", decision: "held" };
        await writeCase(review, moderator);
        await writeCase({ ...review, target: { ...target, kind: "reply", replyId: branch.id } }, moderator);
        const appeal = { target, op: "appeal", revision: 1, reviewVersion: 2, requestId: randomUUID(), reason: "Appeal the hold" };
        const appealed = await writeCase(appeal, ownerCookie);
        await expect(await api(callApi(path, "PATCH", { version: 1, title: "Owner removal root", body: "Edited held content" }, ownerCookie)), 200);
        const close = caseAction(target, appealed.id, { op: "close-stale", reviewVersion: 2, currentRevision: 2, currentReviewVersion: 3 });
        await writeCase(close, moderator, 403);
        await writeCase(caseAction(target, appealed.id, { op: "resolve-appeal", decision: "accepted", reviewVersion: 2 }), secondAdmin, 409);
        await writeCase(close, firstAdmin);

        const latest = await writeCase({ ...appeal, requestId: randomUUID(), revision: 2, reviewVersion: 3 }, ownerCookie);
        await writeCase({ ...review, revision: 2, reviewVersion: 3, reason: "Subsequent decision", decision: "hidden" }, secondAdmin);
        const later = caseAction(target, latest.id, { op: "close-stale", revision: 2, reviewVersion: 3, currentRevision: 2, currentReviewVersion: 4 });
        await writeCase(later, secondAdmin, 403);
        await writeCase(later, firstAdmin);
        const mine = await readQueue(ownerCookie, "mine");
        assert.equal(mine.cases.find((row: { id: string }) => row.id === latest.id).staleBasis, "review-changed");
        assert.ok(mine.cases.every((row: { evidence: unknown }) => row.evidence === null));

        const held = await newTarget("Held owner target", "https://owner-removal.example");
        const heldPath = "/api/forums/" + held.postId;
        const heldAppeal = await writeCase({ ...appeal, target: held, reviewVersion: 1, requestId: randomUUID() }, ownerCookie);
        const holder = await account(ownerCookie);
        await admin.query("INSERT INTO public.community_restriction VALUES('user',$1,true)", [holder]);
        try {
          assert.ok((await readQueue(ownerCookie, "mine")).held.some((row: { postId: string }) => row.postId === held.postId));
          await readQueue(ownerCookie, "staff", {}, 403);
          await expect(await api(callApi(path, "PATCH", { version: 2, title: "Denied", body: "Participation stays blocked" }, ownerCookie)), 403);
          await expect(await api(callApi(path, "DELETE", { version: 2, reviewVersion: 3 }, ownerCookie)), 409);
          await expect(await api(callApi(path, "DELETE", { version: 2, reviewVersion: 4 }, otherCookie)), 403);
          await expect(await api(callApi(path, "DELETE", { version: 2, reviewVersion: 4 }, otherCookie, origin, ownerMatch)), 409);
          await expect(await api(callApi(path, "DELETE", { version: 2, reviewVersion: 4 }, ownerCookie)), 200);
          await expect(await api(callApi(heldPath, "DELETE", { version: 1, reviewVersion: 1 }, ownerCookie)), 200);
          await expect(await api(callApi(path + "/replies/" + branch.id, "DELETE", { version: 1, reviewVersion: 2 }, ownerCookie)), 200);
        } finally {
          await admin.query("DELETE FROM public.community_restriction WHERE user_id=$1", [holder]);
        }
        await expect(await api(callApi(path)), 404);
        await expect(await api(callApi(heldPath)), 404);
        assert.deepEqual((await admin.query(
          "SELECT body,deleted,visibility FROM forum_fixture.reply WHERE id=$1", [child.id],
        )).rows, [{ body: "Independent descendant", deleted: false, visibility: "visible" }]);
        assert.deepEqual((await admin.query(
          "SELECT title,body,deleted,visibility FROM forum_fixture.post WHERE id=$1", [target.postId],
        )).rows, [{ title: null, body: null, deleted: true, visibility: "hidden" }]);
        assert.deepEqual((await admin.query(
          "SELECT body FROM forum_fixture.moderation_evidence WHERE post_id=$1 AND reply_id IS NULL ORDER BY content_version", [target.postId],
        )).rows.map(row => row.body), ["Original parent evidence", "Edited held content"]);
        assert.deepEqual((await admin.query(
          "SELECT body,visibility,deleted FROM forum_fixture.reply WHERE id=$1", [branch.id],
        )).rows, [{ body: null, visibility: "held", deleted: true }]);
        assert.equal((await admin.query(
          "SELECT body FROM forum_fixture.moderation_evidence WHERE reply_id=$1", [branch.id],
        )).rows[0].body, "Owner removed reply evidence");
        assert.equal((await admin.query(
          "SELECT count(*)::int AS count FROM forum_fixture.moderation_event WHERE action='owner-delete' AND post_id=ANY($1)", [[target.postId, held.postId]],
        )).rows[0].count, 3);
        assert.equal((await readQueue(firstAdmin, "staff")).cases.find((row: { id: string }) => row.id === heldAppeal.id).staleBasis, "deleted");
        await writeCase(caseAction(held, heldAppeal.id, {
          op: "close-stale", reviewVersion: 1, currentRevision: 2, currentReviewVersion: 2,
        }), firstAdmin);
      });

      await http.test("both moderation queues traverse more than 24 cases and restricted targets with independent scoped cursors", async () => {
        const author = await account(ownerCookie);
        const reporter = await account(otherCookie);
        const parent = await newTarget("Queue parent", "Pagination fixture");
        const seeded = (await admin.query(`
          INSERT INTO forum_fixture.reply(post_id,depth,author_id,request_id,original_digest,body,visibility)
          SELECT $1,1,$2,gen_random_uuid(),sha256('queue'::bytea),'Paged reply '||n,
            CASE WHEN n%2=0 THEN 'hidden' ELSE 'held' END
          FROM generate_series(1,27) n RETURNING id`, [parent.postId, author])).rows.map(row => row.id as string);
        const caseIds = (await admin.query(`
          INSERT INTO forum_fixture.moderation_case(kind,post_id,reply_id,actor_id,request_id,request_digest,content_version,review_version,reason)
          SELECT 'report',$1,id,$2,gen_random_uuid(),sha256('queue'::bytea),1,1,'Paged case '||row_number() OVER (ORDER BY id)
          FROM unnest($3::uuid[]) id RETURNING id`, [parent.postId, reporter, seeded])).rows.map(row => row.id as string);
        await admin.query("UPDATE forum_fixture.post SET visibility='held' WHERE id=$1", [parent.postId]);
        for (const [cookie, scope] of [[firstAdmin, "staff"], [otherCookie, "mine"], [ownerCookie, "mine"]] as const) {
          const firstPage = await readQueue(cookie, scope);
          if (cookie !== ownerCookie) {
            assert.equal(firstPage.cases.length, 24);
            assert.ok(firstPage.caseNext);
            const seen = new Set<string>();
            for (let current = firstPage;; current = await readQueue(cookie, scope, { caseAfter: current.caseNext })) {
              assert.ok(current.cases.length <= 24);
              for (const row of current.cases) { assert.ok(!seen.has(row.id)); seen.add(row.id); }
              if (!current.caseNext) break;
            }
            assert.ok(caseIds.every(id => seen.has(id)));
            await readQueue(cookie, scope, { restrictedAfter: firstPage.caseNext }, 400);
          }
          if (cookie === otherCookie) continue;
          assert.equal(firstPage.held.length, 24);
          const keys: (string | null)[] = [];
          for (let current = firstPage;; current = await readQueue(cookie, scope, { restrictedAfter: current.restrictedNext })) {
            assert.ok(current.held.length <= 24);
            keys.push(...current.held.filter((row: { postId: string }) => row.postId === parent.postId)
              .map((row: { replyId: string | null }) => row.replyId));
            if (!current.restrictedNext) break;
          }
          assert.deepEqual(keys, [null, ...seeded.toSorted()]);
          await readQueue(secondAdmin, "staff", { restrictedAfter: firstPage.restrictedNext }, 400);
        }
      });

      const browserTools = process.env.FORUM_PERSISTENCE_BROWSER_TOOLS;
      if (browserTools) await http.test("loopback browser serves the persistent composer and real session journeys", async () => {
        const { verifyForumPersistenceBrowser } = await import("../tests/forums-persistence.browser.mjs");
        const profiles = createCommunityProfileApi({ pool: admin, user: async () => null, origin: () => false });
        const browserHidden = await newTarget("Moderation browser hide target", "https://projection.example");
        const browserHeld = await newTarget("Moderation browser held target", "https://owner.example");
        const browserStale = await newTarget("Moderation browser case target", "Browser evidence before edit");
        await reportOn(browserStale, "Browser obsolete report");
        await expect(await api(callApi("/api/forums/" + browserStale.postId, "PATCH", {
          title: "Moderation browser edited case", body: "Browser evidence after edit", version: 1,
        }, ownerCookie)), 200);
        await verifyForumPersistenceBrowser({
          api, origin, ownerCookie, otherCookie, browserTools, staffCookie: moderator, browserHeld, browserHidden,
          accountMatch: async (headers: Headers) => {
            const user = (await auth.api.getSession({ headers }))?.user;
            return user?.emailVerified ? forumAccountMatch(tokenSecret, user.id) : null;
          },
          profile: (request: Request, handle: string) => profiles("public", request, handle),
        });
      });
    });
    // Earlier regression cases use the legacy fixture identity. Remove its
    // actor-taking surface before qualifying the proposed App Router wiring.
    await admin.query(`REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA forum_fixture FROM ${role};
      REVOKE USAGE ON SCHEMA forum_fixture FROM ${role}`);
    const setupProofRole = async (suffix: string, signature: string) => {
      const loginRole = `${name}_${suffix}`;
      const password = randomUUID();
      await control.query(`CREATE ROLE ${loginRole} LOGIN NOINHERIT PASSWORD '${password}' CONNECTION LIMIT 8`);
      proofRoles.push(loginRole);
      await owner!.query(`GRANT CONNECT ON DATABASE ${name} TO ${loginRole};
        GRANT USAGE ON SCHEMA forum_fixture TO ${loginRole};
        GRANT EXECUTE ON FUNCTION ${signature} TO ${loginRole}`);
      const target = new URL(login.href);
      target.username = loginRole;
      target.password = password;
      return target.href;
    };
    const consume = "forum_fixture.use_forum_proof(bytea,text,jsonb), forum_fixture.forum_proof_context(text,jsonb)";
    const readerUrl = await setupProofRole("read", "forum_fixture.feed(text,text,integer,integer,timestamptz,uuid), forum_fixture.thread(uuid), forum_fixture.replies(uuid,uuid,integer,timestamptz,uuid)");
    const memberUrl = await setupProofRole("member", consume);
    const staffUrl = await setupProofRole("staff", consume);
    const issuerUrl = await setupProofRole("issuer", "forum_fixture.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)");
    await admin.query(`REVOKE EXECUTE ON FUNCTION forum_admission.reserve(text,text,text) FROM ${admissionRole};
      GRANT EXECUTE ON FUNCTION forum_admission.reserve_network(text,text), forum_admission.reserve_account(text,text,bytea) TO ${admissionRole}`);
    await t.test("live session and transaction-bound proof qualification", async subtest => {
      const { qualifyForumAuthority } = await import("../tests/forums-authority.pg");
      const pools = [issuerUrl, memberUrl, staffUrl, readerUrl, admissionLogin.href].map(connectionString =>
        new Pool({ connectionString, max: 3, statement_timeout: 5000 }).on("error", onPoolError));
      try {
        await qualifyForumAuthority(subtest, admin, pools[0], pools[1], pools[2], pools[3], pools[4], { alice, bob, carol });
      } finally { await Promise.all(pools.map(pool => pool.end())); }
    });

    await t.test("cold LOGIN checks recover after a revoke and preserve short execution budgets", async () => {
      const { attestForumLogin } = await import("./forums-local-server");
      const { rows: [target] } = await control.query<{ oid: string }>("SELECT oid::text FROM pg_database WHERE datname=$1", [name]);
      const admissionEntries = ["forum_admission.reserve_network(text,text)", "forum_admission.reserve_account(text,text,bytea)"];
      const issuerRole = `${name}_issuer`;
      const issuerEntry = "forum_fixture.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)";
      await admin.query(`REVOKE TEMP ON DATABASE ${name} FROM PUBLIC`);
      await control.query(`ALTER ROLE ${admissionRole} IN DATABASE ${name} SET statement_timeout='200ms';
        ALTER ROLE ${issuerRole} IN DATABASE ${name} SET statement_timeout='350ms';`);
      const coldAdmission = () => attestForumLogin(admissionLogin.href, name, admissionRole, "forum_admission", admissionEntries, target.oid, 200);
      const coldIssuer = () => attestForumLogin(issuerUrl, name, issuerRole, "forum_fixture", [issuerEntry], target.oid, 350);
      await admin.query(`REVOKE EXECUTE ON FUNCTION ${admissionEntries[0]} FROM ${admissionRole}`);
      try {
        await assert.rejects(coldAdmission(), /LOGIN unavailable/);
      } finally {
        await admin.query(`GRANT EXECUTE ON FUNCTION ${admissionEntries[0]} TO ${admissionRole}`);
      }
      await Promise.all([coldAdmission(), coldIssuer(), coldAdmission(), coldIssuer()]);
      await assert.rejects(attestForumLogin(admissionLogin.href, name, admissionRole, "forum_admission", admissionEntries, target.oid, 199),
        /execution budget differs/);
      for (const [connectionString, budget] of [[admissionLogin.href, "200ms"], [issuerUrl, "350ms"]]) {
        const runtime = new Pool({ connectionString, max: 1 });
        try {
          assert.equal((await runtime.query("SHOW statement_timeout")).rows[0].statement_timeout, budget);
          await assertCode(runtime.query("SELECT pg_sleep(0.5)"), "57014");
        } finally {
          await runtime.end();
        }
      }
    });

    if (process.env.FORUM_APP_BROWSER_TOOLS) await t.test("built App Router uses actual Better Auth and the restricted runtime LOGIN", async () => {
      const { hashPassword } = await import("better-auth/crypto");
      const { verifyBuiltForums } = await import("../tests/forums-app.browser.mjs");
      await admin.query("TRUNCATE forum_fixture.post, forum_fixture.quota CASCADE; TRUNCATE forum_admission.window, forum_admission.bucket");
      await admin.query(await readFile(new URL("../migrations/20261031_auth_rate_limit.sql", import.meta.url), "utf8"));
      await admin.query('ALTER TABLE public."user" ADD COLUMN "termsAcceptedVersion" text, ADD COLUMN "termsAcceptedAt" timestamptz');
      const password = "local-synthetic-forums-app-only";
      const hashed = await hashPassword(password);
      for (const id of [alice, bob, carol, "unverified"]) await admin.query(`INSERT INTO public."account"
        (id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES ($1,$2,'credential',$2,$3,now(),now())`,
        [randomUUID(), id, hashed]);
      await admin.query("INSERT INTO public.community_staff(user_id,role) VALUES ($1,'admin') ON CONFLICT (user_id) DO UPDATE SET role='admin'", [carol]);
      await control.query(`CREATE ROLE ${authRole} LOGIN NOINHERIT PASSWORD '${credentials}'`);
      authCreated = true;
      await admin.query(`REVOKE CONNECT, TEMP ON DATABASE ${name} FROM PUBLIC;
        GRANT CONNECT ON DATABASE ${name} TO ${role}, ${authRole}, ${admissionRole};
        GRANT SELECT ON public."user", public."account", public.community_restriction TO ${authRole};
        GRANT SELECT, INSERT, UPDATE, DELETE ON public."session" TO ${authRole};
        GRANT SELECT, INSERT, UPDATE, DELETE ON public."rateLimit" TO ${authRole}`);
      await assertCode(app.query('SELECT * FROM public."rateLimit"'), "42501");
      const authUrl = new URL(login.href);
      authUrl.username = authRole;
      await verifyBuiltForums({ authUrl: authUrl.href, forumUrl: readerUrl, issuerUrl, memberUrl, staffUrl, admissionUrl: admissionLogin.href, password, alice, bob, carol,
        admissionLimit: async (mode: string) => {
          if (mode === "nearly-full") await admin.query(`UPDATE forum_admission.window
            SET used=3596,started=date_trunc('minute',now())+interval '1 minute' WHERE lane='public:network'`);
          else await admin.query("UPDATE forum_admission.window SET started=now()-interval '2 minute' WHERE lane='public:network'");
        },
        admissionCount: async () => (await admin.query("SELECT used FROM forum_admission.window WHERE lane='public:network'")).rows[0].used,
        mutationCount: async (id: string) => (await admin.query("SELECT used FROM forum_admission.bucket WHERE lane='mutation:account' AND account_id=$1", [id])).rows[0]?.used ?? 0,
        privateCount: async (id: string) => (await admin.query("SELECT used FROM forum_admission.bucket WHERE lane='private:account' AND account_id=$1", [id])).rows[0]?.used ?? 0,
        privateNearLimit: async (id: string) => {
          await admin.query("UPDATE forum_admission.window SET used=176,started=date_trunc('minute',now())+interval '1 minute' WHERE lane='private:account'");
          await admin.query("UPDATE forum_admission.bucket SET used=176 WHERE lane='private:account' AND account_id=$1",[id]);
        },
        expirePrivateWindow: () => admin.query("UPDATE forum_admission.window SET started=now()-interval '2 minute' WHERE lane='private:account'"),
        reserveAvailable: (present: boolean) => admin.query(`${present ? "GRANT" : "REVOKE"} EXECUTE ON FUNCTION forum_admission.reserve_network(text,text) ${present ? "TO" : "FROM"} ${admissionRole}`),
        rawEvidenceGrant: (grant: boolean) => admin.query(`${grant ? "GRANT" : "REVOKE"} SELECT (body) ON forum_fixture.moderation_evidence ${grant ? "TO" : "FROM"} ${name}_read`),
        expireSignInWindow: () => admin.query(`UPDATE public."rateLimit" SET "lastRequest"=0 WHERE "key" LIKE '%|/sign-in/email'`),
        verify: (id: string, verified: boolean) => admin.query('UPDATE public."user" SET "emailVerified"=$2 WHERE id=$1', [id, verified]),
        restrictOwner: () => admin.query("INSERT INTO public.community_restriction(kind,user_id,restricted) VALUES ('user',$1,true) ON CONFLICT (kind,user_id) DO UPDATE SET restricted=true", [alice]),
        checkRemoval: async (rootId: string, replyId: string) => {
          const { rows } = await admin.query(`SELECT p.deleted,p.visibility,p.body,r.deleted AS "replyDeleted",
            r.author_id AS "replyOwner", EXISTS(SELECT FROM forum_fixture.moderation_evidence e WHERE e.post_id=p.id) AS "evidenceRetained"
            FROM forum_fixture.post p JOIN forum_fixture.reply r ON r.post_id=p.id WHERE p.id=$1 AND r.id=$2`, [rootId, replyId]);
          assert.deepEqual(rows, [{ deleted: true, visibility: "hidden", body: null, replyDeleted: false, replyOwner: bob, evidenceRetained: true }]);
        },
      });
    });
  } finally {
    closing = true;
    await runtime?.end();
    await owner?.end();
    if (created) {
      // pg.Pool.end() may resolve before its clients have finished disconnecting.
      const until = Date.now() + 3000;
      for (;;) {
        const { rowCount } = await control.query("SELECT 1 FROM pg_stat_activity WHERE datname=$1 AND backend_type='client backend' LIMIT 1", [name]);
        if (!rowCount) break;
        if (Date.now() >= until) {
          poolErrors.push(new Error("Forum fixture clients did not drain before cleanup"));
          break;
        }
        await delay(25);
      }
      await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
    }
    for (const loginRole of proofRoles) await control.query(`DROP ROLE ${loginRole}`);
    if (roleCreated) await control.query(`DROP ROLE ${role}`);
    if (admissionCreated) await control.query(`DROP ROLE ${admissionRole}`);
    if (authCreated) await control.query(`DROP ROLE ${authRole}`);
    if (ownerCreated) await control.query(`DROP ROLE ${ownerRole}`);
    await control.end();
  }
  assert.deepEqual(poolErrors, []);
});
