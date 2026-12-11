import "server-only";
import type { Pool } from "pg";
import { z } from "zod";
import { profileHandleSchema } from "./community/profile-contracts";

export const rankingPreferenceInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("publish"), consentVersion: z.literal(1), handle: profileHandleSchema }),
  z.strictObject({ action: z.literal("withdraw") }),
]);

export async function rankingPublicationInstalled(pool: Pool) {
  const result = await pool.query("select to_regclass('contest_ranking_publication') is not null as installed");
  return result.rows[0]?.installed === true;
}

export async function readRankingPreference(pool: Pool, userId: string) {
  const { rows } = await pool.query("select handle from contest_ranking_publication where user_id=$1", [userId]);
  return { handle: (rows[0]?.handle ?? null) as string | null };
}

export async function saveRankingPreference(pool: Pool, userId: string, input: z.infer<typeof rankingPreferenceInput>) {
  if (input.action === "withdraw") {
    await pool.query("delete from contest_ranking_publication where user_id=$1", [userId]);
    return { handle: null };
  }
  await pool.query(`insert into contest_ranking_publication(user_id,handle,consent_version) values($1,$2,1)
    on conflict(user_id) do update set handle=excluded.handle, consent_version=excluded.consent_version`, [userId, input.handle]);
  return { handle: input.handle };
}
