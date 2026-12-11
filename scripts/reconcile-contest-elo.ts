// One local pass. See docs/engineering/CONTEST_FINALIZATION.md.
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { arenaEloAlphaEnabled } from "../lib/arena-elo";
import { reconcileEndedArenaElo } from "../lib/contest-elo-server";
import * as schema from "../lib/db/schema";

async function main() {
  if (process.env.NODE_ENV === "production" || !arenaEloAlphaEnabled()) throw new Error("Enable the local contest Elo alpha first.");
  const connection = new URL(process.env.DATABASE_URL || "");
  const target = connection.host + connection.pathname;
  if (!["postgresql:", "postgres:"].includes(connection.protocol) || connection.search || connection.hash ||
      !["127.0.0.1:55432/physcratic_local_demo", "127.0.0.1:55434/physcratic_authoring_test"].includes(target))
    throw new Error("A local Physcratic preview or disposable test database is required.");
  const pool = new Pool({ host: connection.hostname, port: Number(connection.port),
    database: connection.pathname.slice(1), user: decodeURIComponent(connection.username),
    password: decodeURIComponent(connection.password), max: 1, connectionTimeoutMillis: 3000,
    statement_timeout: 10000, lock_timeout: 2000, options: "-c search_path=public,pg_catalog" });
  try {
    const status = await reconcileEndedArenaElo(drizzle(pool, { schema }));
    console.log(`Contest Elo reconciliation: ${status}.`);
    if (status === "busy") process.exitCode = 2;
  } finally { await pool.end(); }
}

main().catch(() => {
  console.error("Contest Elo reconciliation failed. Check the local alpha flag, database target and schema, then retry.");
  process.exitCode = 1;
});
