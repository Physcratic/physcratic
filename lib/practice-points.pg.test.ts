import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { connectionsClosed } from "../tests/practice-points-database";
import * as schema from "./db/schema";

const database = process.env.AUTHORING_TEST_DATABASE_URL;
const tables = ["practice_point_award", "practice_point_day", "practice_point_assist", "practice_point_settings", "practice_point_rate"];
const ormTables = [schema.practicePointAwards, schema.practicePointDays, schema.practicePointAssists, schema.practicePointSettings, schema.practicePointRates];
const arenaKey = "arena:arena-mind-the-gap", version = "a".repeat(64);
const authoredKey = "authored:00000000-0000-4000-8000-000000000099", revision = "00000000-0000-4000-8000-000000000098";

test("migration 0035 on the full installed schema, disposable PostgreSQL only", { skip: !database }, async t => {
  const target = new URL(database!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  assert.equal(target.search, "");
  const name = `practice_points_${randomUUID().replaceAll("-", "")}`;
  const owner = `${name}_owner`, runtime = `${name}_runtime`, password = randomUUID();
  const admin = new Pool({ connectionString: target.href, max: 1 });
  await admin.query(`CREATE ROLE ${owner} NOLOGIN; CREATE ROLE ${runtime} LOGIN NOINHERIT PASSWORD '${password}'`);
  await admin.query(`CREATE DATABASE ${name} OWNER ${owner} TEMPLATE template0`);
  const ownerUrl = new URL(target.href), runtimeUrl = new URL(target.href);
  ownerUrl.pathname = runtimeUrl.pathname = `/${name}`;
  runtimeUrl.username = runtime;
  runtimeUrl.password = password;
  const setup = new Pool({ connectionString: ownerUrl.href, options: `-c role=${owner} -c search_path=public,pg_catalog`, max: 2 });
  const app = new Pool({ connectionString: runtimeUrl.href, max: 2 });
  const file = (path: string) => readFile(path, "utf8");
  const apply = async (path: string) => {
    const sql = await file(path);
    await setup.query(/^BEGIN;/m.test(sql) ? sql : `BEGIN; ${sql} COMMIT;`);
  };
  const up = () => apply("migrations/0035_practice_points.up.sql");
  const down = async () => {
    const client = await setup.connect();
    try {
      await client.query("BEGIN");
      await client.query(await file("migrations/0035_practice_points.down.sql"));
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
  const award = (pool: Pool, values: Record<string, unknown> = {}) => {
    const row = { user_id: "a", problem_key: arenaKey, version, problem_rating: 1200, student_level: null, points: 120,
      wrong_answers: 0, hints_opened: 0, solution_opened: false, local_day: "2026-12-22", ...values };
    const keys = Object.keys(row);
    return pool.query(`INSERT INTO practice_point_award(${keys.join(",")}) VALUES(${keys.map((_, index) => `$${index + 1}`).join(",")})`, Object.values(row));
  };
  const rows = async (user: string) => Object.fromEntries(await Promise.all(tables.map(async table =>
    [table, (await setup.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id=$1`, [user])).rows[0].n])));
  const fill = async (pool: Pool, user: string) => {
    await award(pool, { user_id: user });
    await pool.query("INSERT INTO practice_point_day VALUES($1,'2026-12-22',1,120,30)", [user]);
    await pool.query("INSERT INTO practice_point_assist(user_id,problem_key,scope,hints_opened) VALUES($1,$2,'a.radius',1)", [user, arenaKey]);
    await pool.query("INSERT INTO practice_point_assist(user_id,problem_key,scope,solution_opened_at) VALUES($1,$2,'*',now())", [user, authoredKey]);
    await pool.query("INSERT INTO practice_point_settings(user_id,time_zone) VALUES($1,'Asia/Jakarta')", [user]);
    await pool.query("INSERT INTO practice_point_rate VALUES($1,now(),1)", [user]);
  };
  const full = { practice_point_award: 1, practice_point_day: 1, practice_point_assist: 2, practice_point_settings: 1, practice_point_rate: 1 };
  try {
    const { fixtureDDL } = await import("../scripts/authoring-release-production/package/test-fixture.mjs");
    await setup.query(fixtureDDL().join(";\n"));
    const existing = (await readdir("migrations")).filter(item => /^\d{4}_.+\.up\.sql$/.test(item) && item < "0035_").sort();
    assert.ok(existing.some(item => item.startsWith("0034_")));
    for (const item of existing) await apply(`migrations/${item}`);
    const snapshot = async () => (await setup.query(`SELECT c.relname,c.relkind::text AS kind,c.relacl::text AS acl FROM pg_class c WHERE c.relnamespace='public'::regnamespace
      UNION ALL SELECT p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proacl::text FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
      UNION ALL SELECT t.tgrelid::regclass::text,pg_get_triggerdef(t.oid),t.tgenabled::text FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
        WHERE NOT t.tgisinternal AND c.relnamespace='public'::regnamespace ORDER BY 1,2,3`)).rows;
    const before = await snapshot();

    await t.test("up, down and up again leave every earlier object unchanged", async () => {
      await up();
      const added = (await snapshot()).filter(item => !/^practice_point_/.test(item.relname));
      assert.deepEqual(added, before);
      await down();
      assert.deepEqual(await snapshot(), before);
      await up();
    });

    await t.test("the ORM tables match the installed columns, keys, checks and index", async () => {
      const dialect = new PgDialect();
      for (const table of ormTables) {
        const config = getTableConfig(table);
        const { rows: columns } = await setup.query(`SELECT a.attname AS name,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS required,
          pg_get_expr(d.adbin,d.adrelid) AS fallback FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
          WHERE a.attrelid=$1::regclass AND a.attnum>0 ORDER BY a.attnum`, [config.name]);
        const type = (value: string) => value.replace(/^timestamp( ?\(3\))? with time zone$/, (_, precision) => `timestamp${precision ? "(3)" : ""} with time zone`);
        assert.deepEqual(config.columns.map(column => [column.name, type(column.getSQLType()), column.notNull, column.hasDefault]),
          columns.map(column => [column.name, type(column.type), column.required, column.fallback !== null]), config.name);
        const { rows: constraints } = await setup.query(`SELECT conname AS name,contype::text AS type,pg_get_constraintdef(oid) AS definition
          FROM pg_constraint WHERE conrelid=$1::regclass AND contype IN ('c','f','p') ORDER BY conname`, [config.name]);
        assert.deepEqual(config.checks.map(item => item.name).sort(), constraints.filter(item => item.type === "c").map(item => item.name));
        assert.deepEqual(constraints.filter(item => item.type === "f").map(item => item.definition), ['FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE']);
        assert.deepEqual(config.foreignKeys.map(key => key.onDelete), ["cascade"]);
        const key = config.primaryKeys[0]?.columns.map(column => column.name) ?? config.columns.filter(column => column.primary).map(column => column.name);
        assert.equal(constraints.find(item => item.type === "p")!.definition, `PRIMARY KEY (${key.join(", ")})`);
        // The ORM check text must compile to the same expression PostgreSQL stored.
        await setup.query(`CREATE TABLE orm_copy (LIKE ${config.name})`);
        for (const item of config.checks) {
          const sql = dialect.sqlToQuery(item.value).sql.replaceAll(`"${config.name}".`, "");
          await setup.query(`ALTER TABLE orm_copy ADD CONSTRAINT "${item.name}" CHECK (${sql})`);
        }
        const { rows: copied } = await setup.query("SELECT conname AS name,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='orm_copy'::regclass AND contype='c' ORDER BY conname");
        assert.deepEqual(copied, constraints.filter(item => item.type === "c").map(({ name: label, definition }) => ({ name: label, definition })));
        await setup.query("DROP TABLE orm_copy");
      }
      const { rows: indexes } = await setup.query("SELECT indexdef FROM pg_indexes WHERE indexname='practice_point_award_time_idx'");
      assert.match(indexes[0].indexdef, /\(user_id, awarded_at\)$/);
    });

    const grants = (await file("scripts/practice-points/runtime-grants.review.sql")).replaceAll(':"runtime_role"', runtime);
    const audit = (await file("scripts/practice-points/runtime-delta.readonly.sql"))
      .replaceAll(":'runtime_role'", `'${runtime}'`).replaceAll(":'points_owner'", `'${owner}'`);
    await setup.query(`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt")
      SELECT id,'Synthetic '||id,id||'@example.invalid',true,now(),now() FROM (VALUES('a'),('b')) AS people(id)`);

    await t.test("nothing is readable before the grants and the audit accepts exactly the proposal", async () => {
      for (const table of tables) await assert.rejects(app.query(`SELECT * FROM ${table}`), { code: "42501" });
      assert.ok((await setup.query(audit)).rows.length > 0);
      await setup.query(`BEGIN; ${grants} COMMIT;`);
      assert.deepEqual((await setup.query(audit)).rows, []);
      await setup.query(`GRANT UPDATE(points) ON practice_point_award TO ${runtime}; GRANT DELETE ON practice_point_day TO ${runtime}; GRANT SELECT ON practice_point_rate TO PUBLIC`);
      assert.deepEqual([...new Set((await setup.query(audit)).rows.map(row => `${row.kind} ${row.object}`))],
        ["column_privilege practice_point_award.points", "public_grant practice_point_rate", "table_privilege practice_point_day"]);
      await setup.query(`REVOKE UPDATE(points) ON practice_point_award FROM ${runtime}; REVOKE DELETE ON practice_point_day FROM ${runtime}; REVOKE SELECT ON practice_point_rate FROM PUBLIC`);
      assert.deepEqual((await setup.query(audit)).rows, []);
    });

    await t.test("the runtime can write scores but never change an award or delete a row", async () => {
      await fill(app, "a");
      await fill(app, "b");
      await assert.rejects(award(app), { code: "23505" });
      for (const sql of [
        "UPDATE practice_point_award SET points=400", "UPDATE practice_point_award SET awarded_at=now()",
        "UPDATE practice_point_day SET daily_goal=120", "UPDATE practice_point_assist SET scope='b'",
        ...tables.flatMap(table => [`DELETE FROM ${table}`, `TRUNCATE ${table}`]),
      ]) await assert.rejects(app.query(sql), { code: "42501" }, sql);
      await app.query("UPDATE practice_point_day SET parts_solved=parts_solved+1,points=points+1 WHERE user_id='a'");
      await app.query("UPDATE practice_point_assist SET hints_opened=2 WHERE user_id='a' AND scope='a.radius'");
      await app.query("UPDATE practice_point_settings SET daily_goal=60,previous_goal=30,goal_from='2026-12-23' WHERE user_id='a'");
      await app.query("UPDATE practice_point_rate SET requests=requests+1 WHERE user_id='a'");
      assert.deepEqual(await rows("a"), full);
    });

    await t.test("bad values are refused", async () => {
      const refused = async (promise: Promise<unknown>, label: string) => assert.rejects(promise, { code: "23514" }, label);
      for (const values of [
        { points: 401 }, { points: -1 }, { problem_rating: 4001 }, { student_level: -1 }, { wrong_answers: -1 }, { hints_opened: -1 },
        { version: revision }, { problem_key: authoredKey }, { problem_key: "practice:motion" }, { problem_key: "arena:Mind" },
        { problem_key: `arena:arena-${"a".repeat(120)}` },
      ]) await refused(award(app, { problem_key: "arena:arena-other", ...values }), JSON.stringify(values));
      for (const values of ["-1,0,30", "0,-1,30", "0,0,45"]) await refused(app.query(`INSERT INTO practice_point_day VALUES('a','2026-12-01',${values})`), values);
      for (const values of ["'*',1,now()", "'*',0,NULL", "'a',0,NULL", "'a',101,NULL", "'A',1,NULL", "'a b',1,NULL"])
        await refused(app.query(`INSERT INTO practice_point_assist VALUES('a','arena:arena-other',${values})`), values);
      await refused(app.query("UPDATE practice_point_settings SET time_zone='UTC''; --'"), "zone");
      await refused(app.query("UPDATE practice_point_settings SET daily_goal=31"), "goal");
      await refused(app.query("UPDATE practice_point_rate SET requests=62"), "rate");
      await assert.rejects(award(app, { user_id: "missing", problem_key: "arena:arena-other" }), { code: "23503" });
      await award(app, { problem_key: authoredKey, version: revision, points: 0, solution_opened: true });
      await setup.query("DELETE FROM practice_point_award WHERE problem_key=$1", [authoredKey]);
    });

    await t.test("down refuses while any score record exists and changes nothing", async () => {
      await assert.rejects(down(), /Preserve practice point records/);
      assert.deepEqual(await rows("a"), full);
    });

    await t.test("the installed eraser removes every row of one account and no other", async () => {
      await setup.query(`INSERT INTO account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES('account-a','a','credential','a','NONFUNCTIONAL-HASH',now(),now());
        INSERT INTO session(id,"userId",token,"createdAt","updatedAt","expiresAt") VALUES('session-a','a','synthetic-session',now(),now(),now()+interval '1 hour');
        INSERT INTO account_deletion_policy VALUES(true,true,'Synthetic','Synthetic','Synthetic','Synthetic','Synthetic','Synthetic',
          interval '30 days',interval '90 days',interval '7 days',interval '90 days','TEST-ONLY',clock_timestamp())`);
      const nonce = "d".repeat(64), intent = "e".repeat(64);
      const { rows: [request] } = await setup.query("SELECT account_deletion_open_request('a','synthetic-session','NONFUNCTIONAL-HASH',$1) AS id", [nonce]);
      const { rows: [review] } = await setup.query("SELECT account_deletion_arm_scope($1) AS value", [request.id]);
      await setup.query("SELECT account_deletion_arm($1,'a',$2,$3,now()+interval '10 minutes')", [request.id, review.value.scopeSha256, intent]);
      const others = await rows("b");
      await setup.query("SELECT account_deletion_execute('a','synthetic-session','NONFUNCTIONAL-HASH',$1)", [nonce]);
      assert.equal((await setup.query("SELECT count(*)::int AS n FROM \"user\" WHERE id='a'")).rows[0].n, 0);
      assert.deepEqual(await rows("a"), Object.fromEntries(tables.map(table => [table, 0])));
      assert.deepEqual(await rows("b"), others);
      // A save that was already running for the erased account cannot bring a row back.
      await assert.rejects(award(app), { code: "23503" });
    });
  } finally {
    await app.end();
    await setup.end();
    await connectionsClosed(admin, name);
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`DROP ROLE IF EXISTS ${runtime}; DROP ROLE IF EXISTS ${owner}`);
    await admin.end();
  }
});
