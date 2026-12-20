-- No SET ROLE or relation access is needed by the operator verifier.
SELECT forum_canonical_bridge.schema_only_exposure_off() IS TRUE AS exposure_off \gset
\if :exposure_off
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums schema-only exposure is not off'; END $$;
\endif
