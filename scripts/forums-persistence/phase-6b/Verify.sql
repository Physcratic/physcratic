\set ON_ERROR_STOP on
\set applied true
\ir pins.sql
\ir idle.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
SET LOCAL idle_in_transaction_session_timeout='15s';
SET LOCAL transaction_timeout='45s';
\ir target.sql
\ir check-predecessor.sql
\ir check-attribution.sql
\ir check-owner.sql
\ir catalogue.sql
SELECT :'actual_schema_sha'=:'schema_sha' AND :'schema_fact_count'::integer=:'schema_facts'::integer
 AS installed_verified \gset
\if :installed_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums installed catalogue differs'; END $$;
\endif
\ir check-receipt.sql
\ir check-exposure-off.sql
SELECT true AS database_exposure_off,:'actual_schema_sha' AS schema_sha256,:'schema_fact_count'::integer AS schema_facts,
 id,sha256,source_commit,applied_at FROM public.physcratic_production_migrations WHERE id='0035_forums_persistence';
ROLLBACK;
\echo FORUMS_0035_SCHEMA_ONLY_VERIFIED
