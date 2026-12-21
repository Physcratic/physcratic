WITH inputs AS (SELECT :'successor_plan'::jsonb AS plan, :'replay_approval'::jsonb AS review)
SELECT encode(sha256(convert_to(:'replay_approval','UTF8')),'hex')=:'independent_approval_sha'
 AND review->>'phase'='reconcile'
 AND review->>'checkpointSha256'=:'recovery_sha'
 AND review->'target'->>'database'=current_database()
 AND review->'target'->>'oid'=:'database_oid'
 AND review->'source'->>'oid'=:'source_database_oid'
 AND review->>'expiresAt' IS NOT NULL AND (review->>'expiresAt')::timestamptz>clock_timestamp()
 AND review->>'sourceIntentSha256' ~ '^[a-f0-9]{64}$'
 AND encode(sha256(convert_to(plan::text,'UTF8')),'hex')=review->>'successorIntentSha256'
 AND plan->>'canonicalScope'=review->>'successorScopeSha256'
 AND plan->>'caseId'=review->>'deletionId' AND plan->>'custodySha256'=review->>'custodySha256'
 AND jsonb_typeof(review->'paths')='array' AND jsonb_typeof(review->'restoredScope')='object'
 AND EXISTS(SELECT FROM public.account_deletion_policy WHERE permit_epoch::text=review->>'permitEpoch')
 AS replay_plan_ok
FROM inputs \gset
\if :replay_plan_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Independent synthetic replay scope differs'; END $$;
\endif
