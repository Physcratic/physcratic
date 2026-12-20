\set ON_ERROR_STOP on
\set applied false
\ir pins.sql
\ir idle.sql
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
SET LOCAL idle_in_transaction_session_timeout='15s';
SET LOCAL transaction_timeout='90s';
\ir target.sql
\ir fence.sql
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0)) AS migration_lock \gset
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
\ir check-predecessor.sql
\ir check-attribution.sql

SELECT current_setting('transaction_read_only')='off'
 AND :'migration_sha'=:'payload_sha'
 AND :'source_commit' ~ '^[a-f0-9]{40}$'
 AND :'plan_sha' ~ '^[a-f0-9]{64}$' AND :'recovery_sha' ~ '^[a-f0-9]{64}$'
 AND :'number_approval' ~ '^[A-Za-z0-9][-A-Za-z0-9._/]{0,127}$'
 AND :'window_starts'::timestamptz<=clock_timestamp()
 AND clock_timestamp()<:'window_ends'::timestamptz
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^0035(_|$)')
 AND NOT EXISTS(SELECT FROM pg_namespace WHERE nspname IN
   ('forum_fixture','forum_persistence','forum_admission','forum_canonical_bridge'))
 AND NOT EXISTS(SELECT FROM pg_roles WHERE rolname='physcratic_forums_owner')
 AS install_ready \gset
\if :install_ready
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums approval window, checksum, ledger or namespace differs'; END $$;
\endif

\ir 0035_forums_persistence.up.sql
SET LOCAL ROLE physcratic_forums_owner;
DO $$ BEGIN
 IF forum_persistence.verify_forum_visibility() IS NOT TRUE THEN
  RAISE EXCEPTION 'Forums installed visibility differs';
 END IF;
END $$;
RESET ROLE;
REVOKE physcratic_forums_owner FROM neondb_owner GRANTED BY neondb_owner;
\set applied true
\ir check-predecessor.sql
\ir check-owner.sql
\ir catalogue.sql
SELECT :'actual_schema_sha'=:'schema_sha' AND :'schema_fact_count'::integer=:'schema_facts'::integer
 AND clock_timestamp()<:'window_ends'::timestamptz AS installed_verified \gset
\if :installed_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums catalogue digest differs or the approved window closed'; END $$;
\endif
\ir check-exposure-off.sql
\ir fence.sql

INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,applied_at,result)
 VALUES('0035_forums_persistence',:'migration_sha',:'source_commit',current_user,clock_timestamp(),'verified');
\ir check-receipt.sql
COMMIT;
\echo FORUMS_0035_SCHEMA_ONLY_COMMITTED
