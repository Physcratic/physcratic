-- Reconcile a lost or repeated acknowledgement without executing erasure again.
\set ON_ERROR_STOP on
\set applied true
\ir pins.sql
\ir idle.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='5s';
\ir check-restore.sql
\ir check-replay-approval.sql
SELECT EXISTS (
 SELECT FROM public.account_deletion_receipt_store r
 WHERE r.id=(:'replay_approval'::jsonb->>'deletionId')::uuid
 AND r.arm_intent_sha256=:'replay_approval'::jsonb->>'successorIntentSha256'
) AND NOT EXISTS (SELECT FROM public."user" WHERE id=:'successor_plan'::jsonb->>'subject')
 AND NOT EXISTS (SELECT FROM public.account WHERE "userId"=:'successor_plan'::jsonb->>'subject')
 AND NOT EXISTS (SELECT FROM public.session WHERE "userId"=:'successor_plan'::jsonb->>'subject')
 AS existing_receipt_ok \gset
\if :existing_receipt_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic replay outcome remains uncertain'; END $$;
\endif
SELECT public.account_deletion_receipt(r.nonce) AS receipt FROM public.account_deletion_receipt_store r
WHERE r.id=(:'replay_approval'::jsonb->>'deletionId')::uuid \gset
\ir check-replay-receipt.sql
ROLLBACK;
\echo FORUMS_SYNTHETIC_REPLAY_RECEIPT_VERIFIED
