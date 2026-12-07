import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Pool } from "pg";
import arena from "./arena/index.json";
import { problemKeySchema } from "./unified-arena";
import { achievementFixtures } from "../tests/community-achievement-fixtures";

// 0031 replaces the fixed list of 18 Arena comment keys from 0013 with the pattern 0021 gave favourites.
// The API stays the catalogue gate.
const up = () => readFile("migrations/0031_arena_comment_key_pattern.up.sql", "utf8");
const down = () => readFile("migrations/0031_arena_comment_key_pattern.down.sql", "utf8");
const original = () => readFile("migrations/0013_community_comments.up.sql", "utf8");
const arenaKeysIn = (sql: string) => [...sql.matchAll(/'arena:(arena-[a-z0-9-]+)'/g)].map((m) => m[1]);
const catalogue = arena.problems.map((p) => p.id);
const authored = "'^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'";
const arenaPattern = "'^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'";
const patternOf = async () => new RegExp((await up()).match(/OR problem_key ~ '(\^arena:[^']+)'/)![1]);
const malformed = ["foo:arena-mind-the-gap", "arena:mind-the-gap", "arena:arena-", "arena:arena--x", "arena:arena-X", "arena:arena-a b", "arena:arena-a-", "arena:arena-a\n", "arena-the-infinite-v", "authored:arena-mind-the-gap", ""];

test("0031 pattern accepts every catalogue key and every key 0013 allowed", async () => {
  const pattern = await patternOf();
  const old = arenaKeysIn(await original());
  assert.equal(old.length, 18);
  assert.ok(catalogue.length > old.length);
  for (const id of [...catalogue, ...old]) assert.ok(pattern.test(`arena:${id}`), id);
  for (const id of catalogue) assert.ok(problemKeySchema.safeParse(`arena:${id}`).success, id);
});

test("0031 pattern rejects other prefixes and malformed Arena slugs", async () => {
  const pattern = await patternOf();
  for (const key of malformed) assert.ok(!pattern.test(key), JSON.stringify(key));
});

test("0031 matches the 0021 favourite pattern, keeps the authored pattern and restores the 0013 list on down", async () => {
  const favourite = await readFile("migrations/0021_arena_favourite_key_pattern.up.sql", "utf8");
  assert.ok(favourite.includes(arenaPattern));
  assert.ok((await up()).includes(authored));
  assert.ok((await up()).includes(arenaPattern));
  assert.ok((await down()).includes(authored));
  assert.deepEqual(arenaKeysIn(await down()).slice(0, 18), arenaKeysIn(await original()));
  assert.deepEqual(arenaKeysIn(await down()).slice(18), arenaKeysIn(await original()));
  assert.doesNotMatch(await up(), /INSERT|UPDATE|DELETE|DROP TABLE|DROP FUNCTION/);
  // Existing rows are checked under the lock before the constraint is dropped.
  const sql = await up();
  assert.ok(sql.indexOf("LOCK TABLE community_comment") < sql.indexOf("RAISE EXCEPTION"));
  assert.ok(sql.indexOf("RAISE EXCEPTION") < sql.indexOf("DROP CONSTRAINT community_comment_key_check"));
});

test("schema.ts declares the 0031 comment key pattern", async () => {
  const schema = await readFile("lib/db/schema.ts", "utf8");
  const check = schema.match(/check\('community_comment_key_check',sql`([^`]+)`\)/)![1];
  assert.ok(check.includes(`\${t.problemKey} ~ ${authored}`));
  assert.ok(check.includes(`\${t.problemKey} ~ ${arenaPattern}`));
  assert.doesNotMatch(check, /ANY|arenaRegistry/);
});

const url = process.env.AUTHORING_TEST_DATABASE_URL;
test("0031 up, down, up on disposable PostgreSQL accepts new Arena comments and rejects bad keys", { skip: !url }, async () => {
  const target = new URL(url!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  const schema = "comment_keys_" + randomUUID().replaceAll("-", "");
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema},public`, max: 4 });
  try {
    await pool.query('CREATE TABLE "user"(id text PRIMARY KEY,"emailVerified" boolean NOT NULL DEFAULT true)');
    for (const name of ["0001_problem_authoring", "0002_authored_write_limit", "0003_author_media", "0004_authored_attempts", "0005_authored_solution_access", "0006_authored_discovery", "0013_community_comments"]) {
      await pool.query(`BEGIN;${await readFile(`migrations/${name}.up.sql`, "utf8")}COMMIT;`);
    }
    // A dedicated client, so a refused migration rolls back and never leaves a pooled connection in a failed transaction.
    const apply = async (sql: string) => {
      const client = await pool.connect();
      try {
        await client.query(`BEGIN;${sql}COMMIT;`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    };
    const f = achievementFixtures(pool);
    const owner = await f.user(undefined, false);
    const student = await f.user(undefined, false);
    const oldKeys = arenaKeysIn(await original()).map((id) => `arena:${id}`);
    const newKeys = catalogue.map((id) => `arena:${id}`).filter((key) => !oldKeys.includes(key));
    assert.ok(newKeys.length >= 15);
    const insert = (key: string, who = student) => pool.query(
      "INSERT INTO community_comment(id,problem_key,user_id,parent_id,request_id,body) VALUES($1,$2,$3,NULL,$4,'A comment')",
      [randomUUID(), key, who, randomUUID()],
    );
    // 23514 is the CHECK or the guard. 22P02 is the generated authored id refusing text that is not a uuid, as in 0013.
    const rejects = (key: string, who = student) => assert.rejects(insert(key, who), (error: { code?: string }) => ["23514", "22P02"].includes(error.code ?? ""), key);
    const count = async (keys: string[]) => Number((await pool.query("SELECT count(*) FROM community_comment WHERE problem_key=ANY($1::text[])", [keys])).rows[0].count);
    // Comments are never hard deleted at runtime. Only this disposable test bypasses the guard to clear rows.
    const purge = async (keys: string[]) => {
      await pool.query("ALTER TABLE community_comment DISABLE TRIGGER community_comment_guard");
      await pool.query("DELETE FROM community_comment WHERE problem_key=ANY($1::text[])", [keys]);
      await pool.query("ALTER TABLE community_comment ENABLE TRIGGER community_comment_guard");
    };

    // Before 0031 the newer Arena problems are rejected and the 18 old ones work. This is Production today.
    await rejects(newKeys[0]);
    await insert(oldKeys[0]);

    // Existing old-key rows pass the up check, so the constraint is replaced and the row survives.
    await apply(await up());
    assert.equal(await count([oldKeys[0]]), 1);
    for (const key of [...oldKeys, ...newKeys]) await insert(key);
    assert.equal(await count(newKeys), newKeys.length);
    for (const key of [...malformed, "authored:not-a-uuid"]) await rejects(key, owner);

    // Authored keys keep the exact pattern and the published-problem guard.
    const published = await f.problem(owner);
    await insert(`authored:${published.id}`);
    await rejects(`authored:${published.id.toUpperCase()}`);
    await rejects(`authored:${randomUUID()}`);

    // A soft-deleted comment on a newer key still blocks down, so history is never lost to a rollback.
    const soft = (await pool.query("SELECT id FROM community_comment WHERE problem_key=$1 LIMIT 1", [newKeys[0]])).rows[0].id;
    await pool.query("UPDATE community_comment SET deleted_at=clock_timestamp(),body='',version=version+1 WHERE id=$1", [soft]);
    await assert.rejects(apply(await down()), /Preserve comments on newer Arena problems/);
    await rejects("arena:arena-", owner);
    await insert(newKeys[1], owner);

    // Down restores the fixed list once no newer-key comment remains.
    await purge(newKeys);
    await apply(await down());
    await rejects(newKeys[0], owner);
    await insert(oldKeys[1], owner);
    await rejects("authored:not-a-uuid", owner);

    // A row that the new pattern would refuse makes up raise and roll back, so no constraint is changed.
    await pool.query("ALTER TABLE community_comment DROP CONSTRAINT community_comment_key_check");
    await insert("arena:Bad Key", owner);
    await assert.rejects(apply(await up()), (error: { code?: string; message?: string }) => error.code === "23514" && /1 rows outside the new key pattern/.test(error.message ?? ""));
    assert.equal(Number((await pool.query("SELECT count(*) FROM pg_constraint WHERE conname='community_comment_key_check' AND conrelid=to_regclass('community_comment')")).rows[0].count), 0);
    await purge(["arena:Bad Key"]);
    // Put the 0013 constraint back, exactly as down leaves it, before the final up.
    await pool.query((await down()).match(/ALTER TABLE community_comment ADD CONSTRAINT[^\n]+/)![0]);

    await apply(await up());
    await insert(newKeys[0], owner);
    await rejects("arena:Bad Key", owner);
    assert.ok(await count([newKeys[0]]) >= 1);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`).catch(() => undefined);
    await admin.end();
  }
});
