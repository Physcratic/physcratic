-- Load the exact successor plan and fresh proof privately after verifying the
-- detached independent approval. No psql echo, secrets on argv or shared logs.
\set ON_ERROR_STOP on
\set applied true
\ir pins.sql
\ir idle.sql
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='5s';
SET LOCAL transaction_timeout='45s';
\ir check-restore.sql

\ir check-replay-approval.sql

-- The independently signed canonical scope includes all restored paths,
-- continuing publication rights, Tally references and the subject fingerprint.
-- Reuse the already rearmed canonical authorization and fresh subject proof.
WITH current_scope AS (
 SELECT public.account_deletion_scope(:'successor_plan'::jsonb->>'subject') AS value
)
SELECT value=:'replay_approval'::jsonb->'restoredScope' AND
 public.account_deletion_arm_scope((:'successor_plan'::jsonb->>'caseId')::uuid)->>'scopeSha256' =
   :'replay_approval'::jsonb->>'successorScopeSha256' AS replay_scope_ok
FROM current_scope \gset
\if :replay_scope_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Fresh restored account scope differs'; END $$;
\endif

GRANT physcratic_forums_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE physcratic_forums_owner;
SELECT count(*)=1 AND bool_and(generation::text=:'replay_approval'::jsonb->>'proofGeneration') AS epoch_ok
FROM forum_persistence.proof_generation \gset
\if :epoch_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic replay proof generation differs'; END $$;
\endif
SELECT forum_persistence.erase_account(:'successor_plan'::jsonb,
 nullif(:'fresh_session',''),nullif(:'fresh_credential',''),nullif(:'capability','')) AS receipt \gset
RESET ROLE;
REVOKE physcratic_forums_owner FROM neondb_owner GRANTED BY neondb_owner;

\ir check-replay-receipt.sql
\ir fence.sql
COMMIT;
\echo FORUMS_SYNTHETIC_RECEIPT_RECONCILED
