\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

SELECT current_database() = 'neondb'
   AND current_setting('server_version_num') = '180007'
   AND current_user = session_user AND current_user = :'expected_login'
   AND current_user IN ('neondb_owner', 'physcratic_runtime_app')
   AND to_regclass('public.physcratic_production_migrations') IS NOT NULL
   AND to_regclass('public.physcratic_integration_migrations') IS NULL AS target_ok,
   current_user = 'neondb_owner' AS owner_login \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected Production target, PostgreSQL version or LOGIN'; END $$;
\endif

SELECT current_database(), current_user, current_setting('server_version_num') AS version,
       current_setting('transaction_read_only') AS read_only,
       ssl AS backend_ssl, s.version AS backend_tls
FROM (SELECT pg_backend_pid() AS pid) p LEFT JOIN pg_stat_ssl s USING (pid);

\if :owner_login
SELECT id, sha256, source_commit, result
FROM public.physcratic_production_migrations ORDER BY id;
\endif

WITH names(name) AS (VALUES ('user'), ('account'), ('session'), ('verification'), ('rateLimit'),
  ('community_profile'), ('community_profile_write_limit'), ('community_restriction'),
  ('community_staff'), ('community_moderation_audit')),
relations AS (SELECT name, to_regclass(format('public.%I', name)) AS relation FROM names)
SELECT name, relation IS NOT NULL AS present,
       (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = relation) AS table_owner,
       has_table_privilege('physcratic_runtime_app', relation, 'SELECT') AS can_select,
       has_table_privilege('physcratic_runtime_app', relation, 'INSERT') AS can_insert,
       has_table_privilege('physcratic_runtime_app', relation, 'UPDATE') AS can_update,
       has_table_privilege('physcratic_runtime_app', relation, 'DELETE') AS can_delete,
       has_table_privilege('physcratic_runtime_app', relation, 'TRUNCATE') AS can_truncate
FROM relations ORDER BY name;

SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod) AS type
FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
WHERE c.relnamespace='public'::regnamespace AND NOT a.attisdropped AND a.attnum > 0
  AND c.relname IN ('user', 'account', 'session', 'verification', 'rateLimit', 'community_profile', 'community_restriction')
ORDER BY c.relname, a.attnum;

SELECT c.relname, i.indisunique, i.indisvalid, pg_get_indexdef(i.indexrelid) AS index_definition
FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid
WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('user', 'account', 'rateLimit', 'community_profile', 'community_restriction')
ORDER BY c.relname, i.indexrelid;

SELECT c.relname, t.tgname, t.tgenabled, p.proname, p.prosecdef, p.proconfig
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid
WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal AND
  (c.relname IN ('user','session','authored_problem','community_profile') AND
    (t.tgname LIKE 'community_%' OR p.proname LIKE 'community_%'))
ORDER BY c.relname, t.tgname;

SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
       has_schema_privilege(oid, 'public', 'CREATE') AS can_create_public,
       has_database_privilege(oid, current_database(), 'CREATE') AS can_create_schema,
       EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner=r.oid) AS owns_public_relations
FROM pg_roles r WHERE rolname='physcratic_runtime_app';

SELECT parent.rolname AS member_of, m.inherit_option, m.set_option
FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member JOIN pg_roles parent ON parent.oid=m.roleid
WHERE r.rolname='physcratic_runtime_app'
ORDER BY parent.rolname;

SELECT p.oid::regprocedure AS definer
FROM pg_proc p
WHERE p.pronamespace='public'::regnamespace AND p.prosecdef
  AND has_function_privilege('physcratic_runtime_app', p.oid, 'EXECUTE')
ORDER BY p.oid::regprocedure::text;
ROLLBACK;
