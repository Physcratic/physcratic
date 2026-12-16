import "server-only";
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
