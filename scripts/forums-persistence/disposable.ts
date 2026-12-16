import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PoolClient } from "pg";

const fixture = (name: string) => new URL(`../../tests/fixtures/forums-${name}.sql`, import.meta.url);
export const forumFixtureRoutines = {
  read: ["forum_fixture.feed(text,text,integer,integer,timestamptz,uuid)", "forum_fixture.thread(uuid)",
    "forum_fixture.replies(uuid,uuid,integer,timestamptz,uuid)"],
  member: ["forum_fixture.use_forum_proof(bytea,text,jsonb)", "forum_fixture.forum_proof_context(text,jsonb)"],
  staff: ["forum_fixture.use_forum_proof(bytea,text,jsonb)", "forum_fixture.forum_proof_context(text,jsonb)"],
  issuer: ["forum_fixture.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)"],
  admit: ["forum_admission.reserve_network(text,text)", "forum_admission.reserve_account(text,text,bytea)"],
  erase: ["forum_fixture.erase_forum_standard(jsonb,text,text,text)"],
  maint: ["forum_fixture.erase_forum_maintenance(jsonb,text,text,text)"],
} as const;

export async function installForumFixture(client: PoolClient) {
  const { rows: [target] } = await client.query(`
    SELECT current_database() AS name, NOT r.rolcanlogin AS owned,
           inet_server_addr() IS NOT NULL AS loopback,
           to_regclass('public.session') IS NOT NULL AS sessions,
           to_regprocedure('public.account_deletion_fence_restored_permits()') IS NOT NULL AS custody,
           to_regprocedure('public.account_deletion_execute_exception(uuid,text,text)') IS NOT NULL AS exception,
           to_regnamespace('forum_fixture') IS NULL AND to_regnamespace('forum_admission') IS NULL AS fresh
    FROM pg_roles r WHERE r.rolname=current_user
  `);
  assert.match(target.name,/^forum_fixture_[a-f0-9]{32}$/);
  for (const check of ["owned","loopback","sessions","custody","exception","fresh"] as const) assert.equal(target[check],true,check);
  const [admission,persistence,moderation,proofs,erasure,repair] = await Promise.all(
    ["admission","persistence","moderation","proofs","erasure","visibility-repair"].map(name => readFile(fixture(name),"utf8")),
  );
  // These are fixture scripts with a single enclosing transaction. A failed
  // persistence install also rolls back admission. Schema setup grants nothing.
  try {
    await client.query(persistence
      .replace("BEGIN;", "BEGIN; SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='15s';")
      .replace(/^COMMIT;$/m,"")
      .replace("/* FORUM_ADMISSION */", () => admission.replace(/^BEGIN;$/m,"").replace(/^COMMIT;$/m,""))
      .replace("/* FORUM_MODERATION */", () => moderation)
      .replace("/* FORUM_PROOFS */", () => proofs)
      .replace("/* FORUM_ERASURE */", () => erasure + "\n" + repair));
    const { rows: [verified] } = await client.query(`
      SELECT count(DISTINCT n.oid)::int AS schemas,
        bool_and(pg_get_userbyid(n.nspowner)=current_user AND c.relowner=n.nspowner) AS owners,
        bool_and(NOT EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee<>n.nspowner)) AS private
      FROM pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
      WHERE n.nspname IN ('forum_fixture','forum_admission') AND c.relkind IN ('r','S')
    `);
    assert.deepEqual(verified,{ schemas:2,owners:true,private:true });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export function forumFixtureGrant(database: string, role: keyof typeof forumFixtureRoutines) {
  assert.match(database,/^forum_fixture_[a-f0-9]{32}$/);
  const login = `${database}_${role}`;
  const schema = role==="admit" ? "forum_admission" : "forum_fixture";
  return `GRANT CONNECT ON DATABASE ${database} TO ${login};
    GRANT USAGE ON SCHEMA ${schema} TO ${login};
    GRANT EXECUTE ON FUNCTION ${forumFixtureRoutines[role].join(", ")} TO ${login}`;
}
