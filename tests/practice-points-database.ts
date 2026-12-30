import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { Pool } from "pg";

/**
 * A closed pool can still have a connection saying goodbye. Forcing the drop then would raise an error in a client
 * nobody waits for, so wait for them first.
 */
export async function connectionsClosed(admin: Pool, database: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const { rows: [{ open }] } = await admin.query("SELECT count(*)::int AS open FROM pg_stat_activity WHERE datname=$1", [database]);
    if (open === 0) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

/**
 * A new database on the disposable PostgreSQL server with every migration installed. `app` signs in as a restricted
 * role that has the proposed practice point grants and nothing more on those five tables.
 */
export async function practicePointsDatabase(url: string) {
  const target = new URL(url);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  assert.equal(target.search, "");
  const name = `practice_api_${randomUUID().replaceAll("-", "")}`, runtime = `${name}_runtime`, password = randomUUID();
  const admin = new Pool({ connectionString: target.href, max: 1 });
  await admin.query(`CREATE ROLE ${runtime} LOGIN NOINHERIT PASSWORD '${password}'`);
  await admin.query(`CREATE DATABASE ${name} TEMPLATE template0`);
  const setupUrl = new URL(target.href), appUrl = new URL(target.href);
  setupUrl.pathname = appUrl.pathname = `/${name}`;
  appUrl.username = runtime;
  appUrl.password = password;
  const setup = new Pool({ connectionString: setupUrl.href, max: 2, options: "-c search_path=public,pg_catalog" });
  const app = new Pool({ connectionString: appUrl.href, max: 6 });
  const { fixtureDDL } = await import("../scripts/authoring-release-production/package/test-fixture.mjs");
  await setup.query(fixtureDDL().join(";\n"));
  for (const file of (await readdir("migrations")).filter(item => /^\d{4}_.+\.up\.sql$/.test(item)).sort()) {
    const sql = await readFile(`migrations/${file}`, "utf8");
    await setup.query(/^BEGIN;/m.test(sql) ? sql : `BEGIN; ${sql} COMMIT;`);
  }
  // The sign-in rate limit has no numbered migration. Better Auth needs it in the running app.
  if (!(await setup.query(`SELECT to_regclass('public."rateLimit"') AS name`)).rows[0].name) await setup.query(await readFile("migrations/20261031_auth_rate_limit.sql", "utf8"));
  await setup.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${runtime};
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${runtime};
    REVOKE ALL ON practice_point_award,practice_point_day,practice_point_assist,practice_point_settings,practice_point_rate FROM ${runtime}`);
  await setup.query((await readFile("scripts/practice-points/runtime-grants.review.sql", "utf8")).replaceAll(':"runtime_role"', runtime));
  return {
    setup, app, url: appUrl.href,
    async close() {
      await app.end();
      await setup.end();
      await connectionsClosed(admin, name);
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.query(`DROP ROLE IF EXISTS ${runtime}`);
      await admin.end();
    },
  };
}

/** Publishes a synthetic community problem with checked numeric parts and returns its ids. */
export async function publishAuthored(setup: Pool, owner: string, options: { rating?: string; parts?: number; problemId?: string; number?: number; topicTags?: string[] } = {}) {
  const problemId = options.problemId ?? randomUUID(), revisionId = randomUUID();
  const parts = Array.from({ length: options.parts ?? 1 }, () => randomUUID());
  const client = await setup.connect();
  try {
    await client.query("BEGIN");
    if (!options.problemId) await client.query("INSERT INTO authored_problem(id,slug,owner_id) VALUES($1,$2,$3)", [problemId, `synthetic-${problemId}`, owner]);
    for (const part of parts) {
      await client.query("INSERT INTO authored_revision_part(revision_id,part_id,answer_mode) VALUES($1,$2,'numeric')", [revisionId, part]);
      await client.query("INSERT INTO authored_revision_private_part(revision_id,part_id,answer_mode,data) VALUES($1,$2,'numeric',$3)", [revisionId, part, { partId: part, key: { kind: "numeric" } }]);
    }
    await client.query("INSERT INTO authored_revision(id,problem_id,number,content) VALUES($1,$2,$3,$4)", [revisionId, problemId, options.number ?? 1, {
      title: "Synthetic motion", ...(options.rating !== undefined && { estimatedDifficulty: options.rating }),
      ...(options.topicTags && { topicTags: options.topicTags }),
      sections: [{ parts: parts.map(id => ({ id, answerMode: "numeric" })) }],
    }]);
    await client.query("UPDATE authored_problem SET state='published',published_revision_id=$1 WHERE id=$2", [revisionId, problemId]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { problemId, revisionId, parts };
}
