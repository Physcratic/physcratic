import "server-only";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { trustedCommentIp } from "./community/comments-ip";

export const rankingsReadsPerMinute = 120;
export const rankingsClientReadsPerMinute = 30;

// Keep the storage footprint bounded. The platform client key is already HMACed
// and a matched slot only shares a quota, never user data.
const slot = (key: string) => createHash("sha256").update(key).digest().readUInt16BE(0) % 4096;

const reserve = `
    INSERT INTO "rateLimit" ("id", "key", "count", "lastRequest")
    SELECT $1::text, $1::text, 1, (floor(extract(epoch from statement_timestamp()) / 60) * 60000)::bigint
    SOURCE
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rateLimit"."lastRequest" < excluded."lastRequest" THEN 1 ELSE "rateLimit"."count" + 1 END,
      "lastRequest" = excluded."lastRequest"
    WHERE "rateLimit"."lastRequest" < excluded."lastRequest"
      OR ("rateLimit"."lastRequest" = excluded."lastRequest" AND "rateLimit"."count" < $2)
    RETURNING 1`;

export async function reserveRankingsRead(pool: Pool, request?: Request) {
  const client = request ? trustedCommentIp(request) : "unknown";
  const key = "physcratic:rankings:client:" + (client === "unknown" ? "unknown" : slot(client));
  const result = await pool.query(`WITH client_slot AS (${reserve.replace("SOURCE", "")})
    ${reserve.replace("SOURCE", "FROM client_slot WHERE true").replaceAll("$1", "$3").replaceAll("$2", "$4")}`,
    [key, rankingsClientReadsPerMinute, "physcratic:rankings:reads:v1", rankingsReadsPerMinute]);
  return result.rowCount === 1;
}

export async function reserveRankingPreferenceWrite(pool: Pool, userId: string) {
  const result = await pool.query(reserve.replace("SOURCE", ""), ["physcratic:rankings:preference:" + slot(userId), 10]);
  return result.rowCount === 1;
}
