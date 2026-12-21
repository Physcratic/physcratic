-- PostgreSQL layer evidence only. Bind the direct TLS endpoint independently.
-- control runs from a different database in the same approved cluster.
-- pinned runs on the already-connected operator backend after the hard fence.
\set ON_ERROR_STOP on
\ir ../phase-6b/idle.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';
SET LOCAL idle_in_transaction_session_timeout='10s';
SET LOCAL transaction_timeout='20s';

SELECT current_database()=:'inspection_db' AND session_user=:'inspection_login'
 AND current_user=session_user AND current_setting('server_version_num')=:'version'
 AND inet_server_addr() IS NOT NULL AND NOT pg_is_in_recovery()
 AND CASE :'mode'
     WHEN 'control' THEN current_database()<>:'target_db'
     WHEN 'pinned' THEN current_database()=:'target_db' AND session_user=:'target_owner'
     ELSE false END
 AND EXISTS (
   SELECT FROM pg_database d
   WHERE d.datname=:'target_db' AND d.oid::text=:'target_oid'
     AND pg_get_userbyid(d.datdba)=:'target_owner'
 ) AS identity_ok \gset
\if :identity_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums fence inspection target differs'; END $$;
\endif

WITH target AS (
 SELECT oid,datname,datallowconn,datdba FROM pg_database WHERE datname=:'target_db'
), state AS (
 SELECT d.datallowconn AS permits_new_connections,
  (SELECT count(*) FROM pg_stat_activity a WHERE a.datid=d.oid AND a.pid<>pg_backend_pid()) AS other_backends,
  (SELECT count(*) FROM pg_prepared_xacts p WHERE p.database=d.datname) AS prepared_transactions,
  (SELECT count(*) FROM pg_roles r WHERE r.rolcanlogin AND NOT r.rolsuper AND r.oid<>d.datdba
    AND has_database_privilege(r.oid,d.oid,'CONNECT')) AS outside_owner_connect_logins,
  (SELECT count(*) FROM pg_roles r WHERE r.rolcanlogin AND r.rolsuper) AS superuser_logins
 FROM target d
)
SELECT to_jsonb(state)::text AS evidence,
 (NOT permits_new_connections AND other_backends=0 AND prepared_transactions=0
  AND (:'mode'='pinned' OR outside_owner_connect_logins=0)) AS fence_ok
FROM state \gset
\echo :evidence
\if :fence_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums database fence or restore CONNECT policy is incomplete'; END $$;
\endif
ROLLBACK;
\echo FORUMS_6C_DATABASE_FENCE_VERIFIED
