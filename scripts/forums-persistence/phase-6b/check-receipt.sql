-- Count every receipt for 0035 before matching its fields. A conflicting
-- second ID or duplicate must fail even when one receipt matches the plan.
SELECT count(*)=1 AND bool_and((
 id='0035_forums_persistence' AND sha256=:'payload_sha'
 AND source_commit=:'source_commit' AND applied_by=session_user
 AND applied_at IS NOT NULL AND result='verified'
) IS TRUE) AS receipt_verified
FROM public.physcratic_production_migrations WHERE id ~ '^0035(_|$)' \gset
\if :receipt_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums installation receipt differs or conflicts'; END $$;
\endif
