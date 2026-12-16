import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { TestContext } from "node:test";
import { forumContentReview } from "../lib/forums-moderation-policy";

const issueSql = "SELECT forum_fixture.issue_forum_proof($1,$2,$3,$4,$5,$6,$7) AS retry";
const consumeSql = "SELECT forum_fixture.use_forum_proof($1,$2,$3) AS value";
const denied = { code: "42501" };

export async function qualifyForumAuthority(t: TestContext, owner: Pool, issuer: Pool, member: Pool,
  staff: Pool, reader: Pool, admission: Pool, actors: { alice: string; bob: string; carol: string }) {
  const session = "proof-test-" + randomUUID();
  const token = randomUUID();
  const target = randomUUID();
  const { alice, bob, carol } = actors;
  await owner.query('INSERT INTO public."session"(id,"userId",token,"expiresAt","createdAt","updatedAt") VALUES($1,$2,$3,now()+interval \'1 hour\',now(),now())',
    [session, carol, token]);
  await owner.query("INSERT INTO public.community_staff(user_id,role) VALUES($1,'admin') ON CONFLICT (user_id) DO UPDATE SET role='admin'", [carol]);
  const challenge = async (executor: PoolClient, operation: string, args: unknown[], bearer: string = token) => {
    const canonical = JSON.stringify(args);
    const { rows: [identity] } = await executor.query<{ pid: number; xid: string; binding_context: Buffer }>(
      "SELECT * FROM forum_fixture.forum_proof_context($1,$2)", [operation, canonical],
    );
    const proof = randomBytes(32);
    const digest = createHash("sha256").update(proof).digest();
    const binding = createHash("sha256").update(digest).update(identity.binding_context).update(bearer).digest();
    return { proof, digest, args: [proof, operation, canonical],
      issue: [session, binding, digest, identity.pid, identity.xid, operation, canonical] };
  };
  const issue = async (executor: PoolClient, operation: string, args: unknown[], bearer: string = token) => {
    const proof = await challenge(executor, operation, args, bearer);
    const result = await issuer.query(issueSql, proof.issue);
    assert.equal(result.rows[0].retry, 0);
    return proof;
  };
  const reservations = async () => (await owner.query(
    "SELECT coalesce(sum(used),0)::int AS count FROM forum_admission.bucket WHERE account_id=$1",[carol],
  )).rows[0].count;

  await t.test("restricted LOGINs deny actor-only, cross-role and raw access", async () => {
    for (const role of [member, staff, issuer, reader, admission]) {
      await assert.rejects(role.query("SELECT forum_fixture.moderation_read($1,true,NULL,NULL,NULL)", [carol]), denied);
      await assert.rejects(role.query("SELECT forum_fixture.viewer($1,$2,NULL)", [alice, target]), denied);
      await assert.rejects(role.query('SELECT token FROM public."session"'), denied);
      await assert.rejects(role.query("SELECT * FROM forum_fixture.authorization_proof"), denied);
      await assert.rejects(role.query("SELECT body FROM forum_fixture.moderation_evidence"), denied);
      await assert.rejects(role.query("SELECT forum_admission.reserve('private',NULL,$1)", [bob]), denied);
    }
    for (const role of [member, staff, issuer, reader]) {
      await assert.rejects(role.query("SELECT forum_admission.reserve_account('private',$1,$2)",[session,randomBytes(32)]),denied);
    }
    await assert.rejects(member.query(issueSql, [session, randomBytes(32), randomBytes(32), 1, "1", "viewer", '[]']), denied);
    await assert.rejects(issuer.query(consumeSql, [randomBytes(32), "viewer", JSON.stringify([target, null])]), denied);
    await assert.rejects(staff.query(consumeSql, [randomBytes(32), "viewer", JSON.stringify([target, null])]), denied);
    assert.ok(Array.isArray((await reader.query("SELECT forum_fixture.feed('all','new',1,NULL,NULL,NULL) AS value")).rows[0].value));
  });

  await t.test("account admission verifies session possession and commits one reservation independently", async () => {
    const connection = await admission.connect();
    const reserve = "SELECT forum_admission.reserve_account($1,$2,$3) AS wait";
    const original = await reservations();
    try {
      await connection.query("BEGIN");
      const { rows:[context] } = await connection.query("SELECT current_database() AS database, pg_current_xact_id()::text AS xid");
      const binding = createHash("sha256").update(`forum-admission-v1:${context.database}:${context.xid}:mutation:${token}`).digest();
      for (const args of [["mutation", bob, binding], ["private", session, binding], ["mutation", session,randomBytes(32)]]) {
        await connection.query("SAVEPOINT invalid");
        await assert.rejects(connection.query(reserve,args), denied);
        await connection.query("ROLLBACK TO SAVEPOINT invalid");
      }
      assert.equal((await connection.query(reserve,["mutation",session,binding])).rows[0].wait,0);
      assert.equal(await reservations(),original);
      await connection.query("SAVEPOINT duplicate");
      await assert.rejects(connection.query(reserve,["mutation",session,binding]), denied);
      await connection.query("ROLLBACK TO SAVEPOINT duplicate");
      await connection.query("COMMIT");
      assert.equal(await reservations(),original+1);
      await connection.query("BEGIN");
      await connection.query("SELECT pg_current_xact_id()");
      await assert.rejects(connection.query(reserve,["mutation",session,binding]), denied);
    } finally {
      await connection.query("ROLLBACK");
      connection.release();
    }
  });

  await t.test("mutation rollback restores consumption and a new transaction requires a fresh proof", async () => {
    const writer = await member.connect();
    const request = randomUUID(), title = "Synthetic proof-bound post", body = "Synthetic content";
    const args = [request, "physics", title, body, forumContentReview(title, body), "local"];
    const charges = await reservations();
    try {
      await writer.query("BEGIN");
      const first = await issue(writer, "create_post", args);
      await writer.query(consumeSql, first.args);
      await writer.query("ROLLBACK");
      assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.post WHERE request_id=$1", [request])).rows[0].count, 0);
      const expired = await owner.query("UPDATE forum_fixture.authorization_proof SET expires_at=clock_timestamp() WHERE digest=$1", [first.digest]);
      assert.equal(expired.rowCount, 1);
      await writer.query("BEGIN");
      await writer.query("SAVEPOINT old_proof");
      await assert.rejects(writer.query(consumeSql, first.args), denied);
      await writer.query("ROLLBACK TO SAVEPOINT old_proof");
      const next = await issue(writer, "create_post", args);
      await writer.query(consumeSql, next.args);
      await writer.query("COMMIT");
      assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.post WHERE request_id=$1 AND author_id=$2",
        [request, carol])).rows[0].count, 1);
      assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.authorization_proof WHERE digest=ANY($1)",
        [[first.digest, next.digest]])).rows[0].count, 0);
      assert.equal(await reservations(),charges,"proof issuance and execution never reserve account admission");
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
    }
  });
  const executor = await staff.connect();
  try {
    await t.test("issuer commits independently and exact proof is pinned to one top-level transaction", async () => {
      await executor.query("BEGIN");
      await assert.rejects(issue(executor, "moderation_read", [true, null, null, null], "wrong token"), denied);
      const proof = await issue(executor, "moderation_read", [true, null, null, null]);
      assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.authorization_proof WHERE digest=$1", [proof.digest])).rows[0].count, 1);
      await assert.rejects(staff.query(consumeSql, proof.args), denied);
      await assert.rejects(member.query(consumeSql, proof.args), denied);
      for (const changed of [JSON.stringify([true, target, null, null]), JSON.stringify([false, null, null, null])]) {
        await executor.query("SAVEPOINT changed");
        await assert.rejects(executor.query(consumeSql, [proof.proof, "moderation_read", changed]), denied);
        await executor.query("ROLLBACK TO SAVEPOINT changed");
      }
      await executor.query("SAVEPOINT own_call");
      assert.equal((await executor.query(consumeSql, proof.args)).rows[0].value.role, "admin");
      await executor.query("ROLLBACK TO SAVEPOINT own_call");
      assert.equal((await executor.query(consumeSql, proof.args)).rows[0].value.role, "admin");
      await executor.query("COMMIT");
      assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.authorization_proof WHERE digest=$1", [proof.digest])).rows[0].count, 0);
      await assert.rejects(executor.query(consumeSql, proof.args), denied);
    });

    await t.test("the issuer rejects argument, audience and generation substitution before creating a proof", async () => {
      await executor.query("BEGIN");
      try {
        const ticket = await challenge(executor, "moderation_read", [true,null,null,null]);
        for (const args of [[true,target,null,null], [false,null,null,null]]) {
          await assert.rejects(issuer.query(issueSql,[...ticket.issue.slice(0,6),JSON.stringify(args)]),denied);
        }
        const { rows:[wrong] } = await owner.query<{ context: Buffer }>(`
          SELECT forum_fixture.proof_context_digest(d.oid,g.generation,(current_database()||'_member')::name,
            $1,$2,'moderation_read',sha256(convert_to($3::jsonb::text,'UTF8'))) AS context
          FROM pg_database d CROSS JOIN forum_fixture.proof_generation g WHERE d.datname=current_database()`,
        [ticket.issue[3],ticket.issue[4],ticket.issue[6]]);
        const wrongAudience = [...ticket.issue];
        wrongAudience[1] = createHash("sha256").update(ticket.digest).update(wrong.context).update(token).digest();
        await assert.rejects(issuer.query(issueSql,wrongAudience),denied);
        await assert.rejects(issuer.query(issueSql,[...ticket.issue.slice(0,5),"set_vote",ticket.issue[6]]),denied);
        const { rows:[generation] } = await owner.query("SELECT generation FROM forum_fixture.proof_generation");
        await owner.query("UPDATE forum_fixture.proof_generation SET generation=gen_random_uuid()");
        await assert.rejects(issuer.query(issueSql,ticket.issue),denied);
        await owner.query("UPDATE forum_fixture.proof_generation SET generation=$1",[generation.generation]);
        assert.equal((await owner.query("SELECT count(*)::int AS count FROM forum_fixture.authorization_proof WHERE digest=$1",
          [ticket.digest])).rows[0].count,0);
        assert.equal((await issuer.query(issueSql,ticket.issue)).rows[0].retry,0);
        assert.equal((await executor.query(consumeSql,ticket.args)).rows[0].value.role,"admin");
        await executor.query("COMMIT");
      } finally {
        await executor.query("ROLLBACK");
      }
    });

    await t.test("issuer refuses a caller that already holds its account lock", async () => {
      const locker = await owner.connect();
      try {
        await locker.query("BEGIN");
        await locker.query('SELECT id FROM public."user" WHERE id=$1 FOR UPDATE', [carol]);
        await executor.query("BEGIN");
        await assert.rejects(issue(executor, "moderation_read", [true, null, null, null]), { code: "55P03" });
      } finally {
        await executor.query("ROLLBACK");
        await locker.query("ROLLBACK");
        locker.release();
      }
    });

    await t.test("expiry, role revocation, account restriction, rotation and changed session linearize before execution", async () => {
      const scenarios = [
        {
          revoke: () => owner.query("UPDATE forum_fixture.authorization_proof SET expires_at=clock_timestamp() WHERE actor_id=$1", [carol]),
          reset: async () => {},
        },
        {
          revoke: () => owner.query("UPDATE public.community_staff SET role='none' WHERE user_id=$1", [carol]),
          reset: () => owner.query("UPDATE public.community_staff SET role='admin' WHERE user_id=$1", [carol]),
        },
        {
          revoke: () => owner.query("INSERT INTO public.community_restriction(kind,user_id,restricted) VALUES('user',$1,true) ON CONFLICT(kind,user_id) DO UPDATE SET restricted=true", [carol]),
          reset: () => owner.query("DELETE FROM public.community_restriction WHERE kind='user' AND user_id=$1", [carol]),
        },
        {
          revoke: () => owner.query("UPDATE forum_fixture.proof_generation SET generation=gen_random_uuid()"),
          reset: async () => {},
        },
        {
          revoke: () => owner.query('UPDATE public."session" SET token=$2 WHERE id=$1', [session, randomUUID()]),
          reset: () => owner.query('UPDATE public."session" SET token=$2 WHERE id=$1', [session, token]),
        },
      ];
      for (const { revoke, reset } of scenarios) {
        await executor.query("BEGIN");
        const proof = await issue(executor, "moderation_read", [true, null, null, null]);
        await revoke();
        await assert.rejects(executor.query(consumeSql, proof.args), denied);
        await executor.query("ROLLBACK");
        await reset();
      }
    });

    await t.test("successful protected read holds revocation locks until commit", async () => {
      await executor.query("BEGIN");
      const proof = await issue(executor, "moderation_read", [true, null, null, null]);
      await executor.query(consumeSql, proof.args);
      const revoker = await owner.connect();
      try {
        for (const [sql, key] of [
          ['DELETE FROM public."session" WHERE id=$1', session],
          ["UPDATE public.community_staff SET role='none' WHERE user_id=$1", carol],
        ]) {
          await revoker.query("BEGIN");
          await revoker.query("SET LOCAL lock_timeout='100ms'");
          await assert.rejects(revoker.query(sql, [key]), { code: "55P03" });
          await revoker.query("ROLLBACK");
        }
        await executor.query("COMMIT");
        await revoker.query('DELETE FROM public."session" WHERE id=$1', [session]);
        await executor.query("BEGIN");
        await assert.rejects(issue(executor, "moderation_read", [true, null, null, null]), denied);
        await executor.query("ROLLBACK");
      } finally { revoker.release(); }
    });
  } finally {
    await executor.query("ROLLBACK");
    executor.release();
    await owner.query("DELETE FROM forum_fixture.authorization_proof WHERE session_id=$1", [session]);
    await owner.query('DELETE FROM public."session" WHERE id=$1', [session]);
  }
}
