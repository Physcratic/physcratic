import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { ForumOverload, withForumTransaction } from "./forums-admission";
import type { ForumAuthorizedQuery } from "./forums-persistence-api";

export function forumAuthorization(issuer: Pool, member: Pool, staff: Pool, schema: "forum_fixture" | "forum_persistence" = "forum_fixture"): ForumAuthorizedQuery {
  return async (operation, args, session) => {
    const { sessionId, sessionToken } = session;
    if (!session.emailVerified || !sessionId || !sessionToken) {
      throw Object.assign(new Error("Current forum session required."), { code: "42501" });
    }
    const staffOperation = operation === "moderation_read" && args[0] === true ||
      operation === "moderation_write" && !["report", "appeal"].includes((args[1] as { op: string }).op);
    return withForumTransaction(staffOperation ? staff : member, async executor => {
      const canonical = JSON.stringify(args);
      const { rows: [target] } = await executor.query<{ pid: number; xid: string; binding_context: Buffer }>(
        `SELECT * FROM ${schema}.forum_proof_context($1,$2)`, [operation, canonical],
      );
      const proof = randomBytes(32);
      const digest = createHash("sha256").update(proof).digest();
      // Use an issue-specific binding so the Better Auth bearer never reaches either SQL connection.
      const binding = createHash("sha256").update(digest).update(target.binding_context).update(sessionToken).digest();
      const { rows: [issue] } = await issuer.query<{ retry: number }>(
        `SELECT ${schema}.issue_forum_proof($1,$2,$3,$4,$5,$6,$7) AS retry`,
        [sessionId, binding, digest, target.pid, target.xid, operation, canonical],
      );
      if (issue.retry) throw new ForumOverload(issue.retry);
      const { rows: [result] } = await executor.query<{ value: unknown }>(
        `SELECT ${schema}.use_forum_proof($1,$2,$3) AS value`, [proof, operation, canonical],
      );
      return result.value;
    });
  };
}
