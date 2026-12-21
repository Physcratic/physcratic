\set ON_ERROR_STOP on
\set applied true
\ir pins.sql
\ir idle.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
\ir target.sql
\ir check-predecessor.sql
\ir check-attribution.sql
\ir check-receipt.sql
\ir role-contract.sql
\ir check-granted-catalogue.sql
ROLLBACK;
\echo FORUMS_SYNTHETIC_GRANTS_VERIFIED
