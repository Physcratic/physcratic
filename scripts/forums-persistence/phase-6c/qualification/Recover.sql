-- Synthetic copy only, after independent checkpoint and isolation approval.
-- Run on the verified operator connection while the copy is hard-fenced.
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
WITH approval AS (SELECT :'rotation_approval'::jsonb AS value)
SELECT encode(sha256(convert_to(:'rotation_approval','UTF8')),'hex')=:'independent_approval_sha'
 AND value->>'phase'='rotate' AND value->>'checkpointSha256'=:'recovery_sha'
 AND value->'source'->>'oid'=:'source_database_oid' AND value->'target'->>'oid'=:'database_oid'
 AND value->'target'->>'database'=current_database()
 AND value->>'permitEpoch'=:'previous_permit_epoch' AND value->>'proofGeneration'=:'previous_proof_generation'
 AND (value->>'expiresAt')::timestamptz>clock_timestamp() AS rotation_approval_ok
FROM approval \gset
\if :rotation_approval_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Independent synthetic rotation approval differs'; END $$;
\endif

SELECT count(*)=1 AND bool_and(permit_epoch::text=:'previous_permit_epoch') AS previous_permit_ok
FROM public.account_deletion_policy \gset
\if :previous_permit_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic permit epoch differs, reconcile the previous outcome'; END $$;
\endif
GRANT physcratic_forums_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE physcratic_forums_owner;
SELECT count(*)=1 AND bool_and(generation::text=:'previous_proof_generation') AS previous_proof_ok
FROM forum_persistence.proof_generation \gset
\if :previous_proof_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic proof generation differs, reconcile the previous outcome'; END $$;
\endif
SELECT forum_persistence.fence_restored_forums() AS epochs \gset
SELECT forum_persistence.repair_forum_visibility();
RESET ROLE;
REVOKE physcratic_forums_owner FROM neondb_owner GRANTED BY neondb_owner;
\ir fence.sql
\ir check-window.sql
COMMIT;
SELECT :'epochs' AS rotated_synthetic_epochs;
\echo FORUMS_SYNTHETIC_RESTORE_FENCED
