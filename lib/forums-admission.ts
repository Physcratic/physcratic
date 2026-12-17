import "server-only";
import { createHash } from "node:crypto";
import type { ForumSession } from "./forums-persistence-api";
import type { Pool, PoolClient } from "pg";

export type ForumWork = "public" | "private" | "mutation";

export class ForumOverload extends Error {
  constructor(readonly retryAfter?: number) {
    super("Forum work could not be admitted.");
  }
}

export function forumAdmission(pool: Pool, networkOnly = false) {
  return async (kind: ForumWork, network: string | null, actor: string | null) => {
    let wait: number;
    try {
      const result = networkOnly
        ? await pool.query<{ wait: number }>("SELECT forum_admission.reserve_network($1,$2) AS wait", [kind, network])
        : await pool.query<{ wait: number }>("SELECT forum_admission.reserve($1,$2,$3) AS wait", [kind, network, actor]);
      wait = result.rows[0].wait;
    } catch {
      throw new ForumOverload();
    }
    if (wait) throw new ForumOverload(wait);
  };
}

export function forumAccountAdmission(pool: Pool) {
  return async (kind: "private" | "mutation", { sessionId, sessionToken }: ForumSession) => {
    if (!sessionId || !sessionToken) throw new ForumOverload();
    const wait = await withForumTransaction(pool, async connection => {
      const { rows: [context] } = await connection.query<{ database: string; xid: string }>(
        "SELECT current_database() AS database, pg_current_xact_id()::text AS xid",
      );
      const binding = createHash("sha256")
        .update(`forum-admission-v1:${context.database}:${context.xid}:${kind}:${sessionToken}`).digest();
      const { rows: [reservation] } = await connection.query<{ wait: number }>(
        "SELECT forum_admission.reserve_account($1,$2,$3) AS wait", [kind, sessionId, binding],
      );
      return reservation.wait;
    });
    if (wait) throw new ForumOverload(wait);
  };
}

const slots = { public: [1, 3], private: [4, 5], mutation: [6, 7] } as const;

export async function withForumWork<T>(pool: Pool, kind: ForumWork, work: (client: PoolClient) => Promise<T>) {
  return withForumTransaction(pool, async client => {
    const { rowCount } = await client.query(`
      SELECT 1 FROM generate_series($1::int,$2::int) slot
      WHERE pg_try_advisory_xact_lock(75322141,slot) LIMIT 1`, [...slots[kind]]);
    if (rowCount !== 1) throw new ForumOverload(1);
    return work(client);
  });
}

export async function withForumTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch { releaseError = new Error("Forum transaction cleanup failed."); }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
