import type { Pool } from 'pg';

export async function accountDeletionSchemaReady(pool: Pick<Pool, 'query'>, schema = 'public') {
  // Both service roles can check these signatures without receiving EXECUTE or ledger access.
  const { rows } = await pool.query<{ ready: boolean }>(`SELECT
    to_regprocedure(format('%I.account_deletion_arm(uuid,text,text,text,timestamptz)', $1::text)) IS NOT NULL
    AND obj_description(to_regprocedure(format('%I.account_deletion_fence_restored_permits()', $1::text)), 'pg_proc')
      = '0028_account_deletion_custody' AS ready`, [schema]);
  return rows[0]?.ready === true;
}
