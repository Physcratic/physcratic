import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { createAuthOptions } from "../../lib/auth-config";

async function main() {
  const url = new URL(process.env.ARENA_ELO_TEST_DATABASE_URL ?? "");
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "127.0.0.1" &&
    url.port === "55434" && url.pathname === "/physcratic_authoring_test" && !url.search && !url.hash,
  "Use the disposable competition test database");
  const pool = new Pool({ connectionString: url.href, max: 1, options: "-c search_path=public" });
  async function apply(path: string) {
    await pool.query(await readFile(path, "utf8"));
  }
  try {
    const { rows } = await pool.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'");
    assert.equal(rows[0].count, 0, "Use a fresh disposable database");
    await apply("migrations/20261031_auth_rate_limit.sql");
    const options = createAuthOptions({ pool, defer: () => {} });
    await (await getMigrations(options)).runMigrations();
    await apply("tests/fixtures/competition-legacy-schema.sql");
    await apply("migrations/0016_contest_participation.up.sql");
    await apply("migrations/0032_contest_ranking_publication.up.sql");
    await apply("migrations/0033_scheduled_contest_cancellation.up.sql");
    await apply("tests/fixtures/competition-release.sql");
  } finally {
    await pool.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
